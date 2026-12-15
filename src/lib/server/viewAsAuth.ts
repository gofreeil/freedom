// ============================================================
// viewAsAuth.ts — מי רשאי/ת "להתחבר כ…" ואת מי, והסשן שנבנה בשם האדם הנבחר (ראו viewAs.ts).
//
// בכל בקשה בודקים מחדש מול Strapi, לפי הסשן האמיתי (העוגייה לבדה לא נותנת כלום):
//   סופר-אדמין (superAdmin.ts) — כל אדם חוץ מעצמו/ה;
//   אדמין רשת (אדמין של אתר ברשת) — כל אדם חוץ מעצמו/ה ומסופר-אדמין.
// משתמש חסום ב-Strapi (אמיתי או נבחר) — אין צפייה.
// ============================================================

import type { Session } from '@auth/sveltekit';
import { isSuperAdmin } from './superAdmin';
import { appointedInSiteAdminsMap, isSiteAdminRole, normalizePhone } from './siteAdmins';
import { STRAPI_URL, bestStrapiName, friendlyName, getStrapiMe, type StrapiUser } from './strapiAuth';
import { avatarSrc } from './userAvatar';
import { isViewingAsOther } from './viewAs';

export type ViewAsRole = 'super_admin' | 'network_admin';

/** רשומת משתמש ב-Strapi המשותף, כפי שטוקן השרת קורא אותה */
export interface NetUser extends StrapiUser {
	phone?: string | null;
	city?: string | null;
	app_role?: string | null;
	blocked?: boolean | null;
	coordinator_of?: unknown;
}

const STRAPI_TOKEN = process.env.STRAPI_TOKEN ?? '';
/** השדות לרשימות ולבדיקות (בלי avatar_url — לפעמים תמונה מוטבעת גדולה) */
export const LIST_FIELDS = ['username', 'email', 'nickname', 'phone', 'city', 'app_role', 'blocked', 'coordinator_of'];

/**
 * GET /api/users עם טוקן השרת (לעולם לא מגיע לדפדפן). זורק בתקלה — המתקשר מחליט מה להראות.
 * הנתיב של users-permissions מכבד limit (ולא pagination[limit]).
 */
export async function queryNetUsers(params: URLSearchParams): Promise<NetUser[]> {
	if (!STRAPI_TOKEN) throw new Error('STRAPI_TOKEN missing');
	const res = await fetch(`${STRAPI_URL}/api/users?${params}`, {
		headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
		signal: AbortSignal.timeout(8_000)
	});
	if (!res.ok) throw new Error(`users query ${res.status}`);
	const rows = (await res.json()) as NetUser[];
	return Array.isArray(rows) ? rows : [];
}

/** משתמש לפי המזהה המספרי ב-Strapi (כולל התמונה). null = לא קיים */
export async function getNetUserById(id: string | number): Promise<NetUser | null> {
	const key = String(id ?? '').trim();
	if (!/^\d{1,12}$/.test(key)) return null;
	const rows = await queryNetUsers(new URLSearchParams({ 'filters[id][$eq]': key, limit: '1' }));
	return rows[0] ?? null;
}

async function getNetUserByEmail(email: string): Promise<NetUser | null> {
	const q = new URLSearchParams({ 'filters[email][$eqi]': email, limit: '1' });
	LIST_FIELDS.forEach((f, i) => q.set(`fields[${i}]`, f));
	return (await queryNetUsers(q))[0] ?? null;
}

const lc = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** האם הרשומה היא של סופר-אדמין (לפי האתר או לפי התפקיד ב-Strapi) */
export const isSuperUser = (u: NetUser) => isSuperAdmin(u.email) || u.app_role === 'super_admin';

/** התפקיד האמיתי של מי שמחובר/ת, אם הוא מתיר "התחבר כ…" (בדיקה טרייה מול Strapi, בלי מטמון) */
export async function viewAsRoleOf(real: Session | null): Promise<ViewAsRole | null> {
	const email = lc(real?.user?.email);
	if (!email) return null;
	const me = await getNetUserByEmail(email).catch(() => null);
	if (!me || me.blocked) return null;
	if (isSuperAdmin(email)) return 'super_admin';
	if (isSiteAdminRole(me.app_role)) return 'network_admin';
	const digits = normalizePhone(me.phone || (email.endsWith('@phone.gofreeil.com') ? email.split('@')[0] : ''));
	const appointed = await appointedInSiteAdminsMap(email, digits).catch(() => false);
	return appointed ? 'network_admin' : null;
}

/** האם המחובר/ת (בתפקיד role) רשאי/ת לצפות בשם target */
export function mayViewAs(role: ViewAsRole, real: Session, target: NetUser): boolean {
	if (target.blocked || !target.email) return false;
	if (lc(target.email) === lc(real.user?.email)) return false;
	return role === 'super_admin' || !isSuperUser(target);
}

/** הסיבה שאי אפשר לצפות בשם target — בעברית, עם מה לעשות */
export function whyNot(role: ViewAsRole, real: Session, target: NetUser): string {
	if (lc(target.email) === lc(real.user?.email)) return 'זה החשבון שלך — כדי לראות אותו לחצו "חזרה"';
	if (target.blocked) return 'החשבון הזה חסום ב-Strapi ואינו יכול להתחבר, ולכן אין מה לראות בשמו';
	if (!target.email) return 'לחשבון הזה אין אימייל, ולכן האתר לא מזהה אותו בהתחברות';
	return role === 'network_admin' ? 'אדמין רשת לא יכול/ה לצפות בשם סופר-אדמין' : 'אי אפשר לצפות בשם החשבון הזה';
}

/** האדם שבשמו צופים בבקשה הזאת, אחרי אימות — או null (ואז העוגייה נמחקת) */
export async function resolveViewAsTarget(real: Session | null, id: string): Promise<NetUser | null> {
	const role = await viewAsRoleOf(real);
	if (!role || !real) return null;
	const target = await getNetUserById(id).catch(() => null);
	return target && mayViewAs(role, real, target) ? target : null;
}

/** שם להצגה בפס הצפייה ובהודעת "לקריאה בלבד" */
export const displayName = (u: NetUser): string =>
	friendlyName(u.nickname || bestStrapiName(u), u.email) || 'משתמש/ת';

/**
 * הסשן כפי ש-auth.ts היה בונה אותו אילו האדם עצמו התחבר (מזהה, אימייל, שם, תמונה) —
 * בלי ה-JWT האישי שלו ל-Strapi ובלי ספק התחברות.
 */
export function sessionFor(target: NetUser, expires: string): Session {
	return {
		expires,
		user: {
			id: String(target.id),
			email: target.email,
			name: displayName(target),
			image: avatarSrc(target.avatar_url) || null
		}
	} as Session;
}

/**
 * רשומת ה-Strapi של מי שבסשן (כמו "/users/me"). בצפייה בשם אדם אחר — לפי המזהה עם טוקן השרת:
 * לא ה-JWT של המנהל/ת (הוא היה מחזיר את המנהל/ת) ולא טוקן בשם האדם.
 */
export async function sessionStrapiMe(session: Session | null): Promise<NetUser | null> {
	if (!session?.user) return null;
	if (isViewingAsOther()) return getNetUserById(session.user.id).catch(() => null);
	const jwt = session.user.strapiJwt;
	return jwt ? ((await getStrapiMe(jwt)) as NetUser | null) : null;
}
