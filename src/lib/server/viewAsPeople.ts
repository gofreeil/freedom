// ============================================================
// viewAsPeople.ts — את מי אפשר לבחור ב"התחבר כ…" (ViewAsUser.svelte → /api/view-as).
// שלוש רשימות: צוות הרשת (סופר-אדמין ואדמיני אתרים), רכזי השכונות, וחיפוש משתמש/ת
// (בלי חיפוש — מתנדבי חירות TV, מי שהוסיפו שורה לטבלת המתנדבים).
// כאן רק מי קיים; הרשאת הצפייה עצמה נבדקת ב-viewAsAuth.ts (גם ב-/api/view-as וגם בכל בקשה).
// ============================================================

import { SITE_PREDEFINED_ROLES } from '$lib/networkRoles';
import { getSite } from '$lib/sitesData';
import { superAdminEmails } from './superAdmin';
import { getPublicSiteAdmins, isSiteAdminRole, normalizePhone, SITE_META_PREFIX } from './siteAdmins';
import { readBoard } from './teamBoard';
import { LIST_FIELDS, displayName, isSuperUser, queryNetUsers, type NetUser } from './viewAsAuth';

export interface ViewAsPerson {
	id: string;
	name: string;
	/** שורת זיהוי קטנה: תפקיד / עיר / אימייל */
	sub: string;
}

/** אדם ברשימה + הרשומה שלו (לבדיקת ההרשאה בלי שאילתה נוספת) */
export interface Candidate {
	user: NetUser;
	person: ViewAsPerson;
}

const ROLE_TITLE = new Map(Object.values(SITE_PREDEFINED_ROLES).map((r) => [r.appRole, r.roleTitle]));

const lc = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

function params(extra: Record<string, string>, limit = 100): URLSearchParams {
	const q = new URLSearchParams({ limit: String(limit), ...extra });
	LIST_FIELDS.forEach((f, i) => q.set(`fields[${i}]`, f));
	return q;
}

/** משתמשים לפי רשימת אימיילים (שאילתה אחת) */
async function usersByEmails(emails: string[]): Promise<NetUser[]> {
	const list = [...new Set(emails.map(lc).filter(Boolean))].slice(0, 60);
	if (!list.length) return [];
	const extra: Record<string, string> = {};
	list.forEach((e, i) => (extra[`filters[$or][${i}][email][$eqi]`] = e));
	return queryNetUsers(params(extra, list.length));
}

const candidate = (u: NetUser, sub = ''): Candidate => ({
	user: u,
	person: { id: String(u.id), name: displayName(u), sub: sub || u.city || u.email || '' }
});

function uniqueSorted(list: Candidate[]): Candidate[] {
	const seen = new Set<string>();
	return list
		.filter((c) => !seen.has(c.person.id) && !!seen.add(c.person.id))
		.sort((a, b) => a.person.name.localeCompare(b.person.name, 'he'));
}

/** צוות הרשת: סופר-אדמין, מי שמונה לאדמין של אתר בפאנל, ובעלי תפקיד *_admin ב-Strapi */
export async function listAdmins(): Promise<Candidate[]> {
	const { admins } = await getPublicSiteAdmins().catch(() => ({ admins: {} as Record<string, never> }));
	const appointed = new Map<string, string>(); // אימייל → האתר שמונה אליו
	const appointedPhones = new Map<string, string>();
	for (const [siteId, a] of Object.entries(admins) as [string, { adminEmail?: string; phone?: string }][]) {
		if (siteId.startsWith(SITE_META_PREFIX)) continue;
		const site = getSite(siteId)?.name ?? siteId;
		if (a.adminEmail?.trim()) appointed.set(lc(a.adminEmail), site);
		const d = normalizePhone(a.phone);
		if (d) appointedPhones.set(d, site);
	}
	const [byEmail, byRole] = await Promise.all([
		usersByEmails([...superAdminEmails(), ...appointed.keys()]),
		queryNetUsers(params({ 'filters[app_role][$endsWith]': '_admin' }, 200))
	]);
	const people: Candidate[] = [];
	for (const u of [...byEmail, ...byRole]) {
		if (u.blocked) continue;
		const site = appointed.get(lc(u.email)) ?? appointedPhones.get(normalizePhone(u.phone));
		const sub = isSuperUser(u)
			? 'סופר-אדמין'
			: site
				? `אדמין · ${site}`
				: isSiteAdminRole(u.app_role)
					? ROLE_TITLE.get(String(u.app_role)) ?? 'אדמין של אתר ברשת'
					: '';
		if (sub) people.push(candidate(u, sub));
	}
	return uniqueSorted(people);
}

/**
 * רכזי השכונות (app_role = neighborhood_admin, או מי שמוגדר/ת רכז/ת של שכונה) — מצביעים בתקציב.
 * coordinator_of הוא שדה JSON ו-Strapi לא מסנן "מערך לא ריק", ולכן קוראים את כל המשתמשים
 * (שדות מצומצמים, בלי תמונות) ומסננים כאן. רץ רק כשמנהל/ת פותח/ת את הרשימה.
 */
export async function listCoordinators(): Promise<Candidate[]> {
	const rows = await queryNetUsers(params({}, 10000));
	return uniqueSorted(
		rows
			.filter(
				(u) =>
					!u.blocked &&
					(u.app_role === 'neighborhood_admin' || (Array.isArray(u.coordinator_of) && u.coordinator_of.length > 0))
			)
			.map((u) => candidate(u, `רכז/ת שכונה${u.city ? ` · ${u.city}` : ''}`))
	);
}

/**
 * חיפוש משתמש/ת לפי שם, כינוי, אימייל או טלפון. בלי חיפוש — מתנדבי חירות TV (מי שהוסיפו שורה
 * לטבלת המתנדבים, האחרונים קודם): הדרך המהירה לראות את האתר כמו מתנדב/ת רגיל/ה.
 * boardJwt — ה-JWT של המנהל/ת האמיתי/ת, לקריאת הטבלה בלבד.
 */
export async function searchPeople(q: string, boardJwt: string, limit = 20): Promise<Candidate[]> {
	const term = q.trim();
	if (term.length < 2) {
		if (!boardJwt) return [];
		const { board } = await readBoard(boardJwt);
		const recent = [...board.sheet.rows]
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
			.map((r) => lc(r.createdBy))
			.filter((e) => e.includes('@'));
		const emails = [...new Set(recent)].slice(0, limit);
		const users = await usersByEmails(emails);
		const order = new Map(emails.map((e, i) => [e, i]));
		return users
			.filter((u) => !u.blocked)
			.sort((a, b) => (order.get(lc(a.email)) ?? 0) - (order.get(lc(b.email)) ?? 0))
			.map((u) => candidate(u, `📺 מתנדב/ת TV${u.city ? ` · ${u.city}` : ''}`));
	}
	const extra: Record<string, string> = {
		'filters[$or][0][username][$containsi]': term,
		'filters[$or][1][nickname][$containsi]': term,
		'filters[$or][2][email][$containsi]': term
	};
	const digits = normalizePhone(term);
	if (digits.length >= 4 && /^[\d\s+()-]+$/.test(term)) {
		// טלפון נשמר בצורות שונות (05…, 9725…) — מחפשים לפי הספרות בלי ה-0 שבהתחלה
		extra['filters[$or][3][phone][$contains]'] = digits.replace(/^0/, '');
	}
	const rows = await queryNetUsers(params(extra, limit));
	return rows.filter((u) => !u.blocked).map((u) => candidate(u));
}
