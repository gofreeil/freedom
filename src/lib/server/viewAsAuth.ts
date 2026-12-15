// ============================================================
// viewAsAuth.ts — מי רשאי/ת "צפה כ…", והסשן של "גולש מחובר" (ראו viewAs.ts).
//
// בכל בקשה בודקים מחדש מול Strapi, לפי הסשן האמיתי (העוגייה לבדה לא נותנת כלום):
// סופר-אדמין (superAdmin.ts) ואדמיני אתרי הרשת. שני המצבים רק מורידים הרשאות.
// אין צפייה בשם אדם מסוים: "גולש מחובר" הוא תמיד החשבון המשותף "גולש לדוגמה".
// ============================================================

import type { Session } from '@auth/sveltekit';
import { isSuperAdmin } from './superAdmin';
import { appointedInSiteAdminsMap, isSiteAdminRole, normalizePhone } from './siteAdmins';
import { STRAPI_URL, bestStrapiName, friendlyName, type StrapiUser } from './strapiAuth';
import { avatarSrc } from './userAvatar';
import type { ViewAsMode } from './viewAs';

/** החשבון המשותף לכל אתרי הרשת: חבר/ה רגיל/ה, בלי תפקידים ובלי תוכן. אף אחד לא נכנס אליו */
export const VIEW_AS_MEMBER_EMAIL = 'viewas-member@gofreeil.com';
/** השם בפס הצפייה ובהודעת "לקריאה בלבד" */
export const VIEW_AS_LABEL: Record<ViewAsMode, string> = { member: 'גולש מחובר', guest: 'אורח' };

/** רשומת משתמש ב-Strapi המשותף, כפי שטוקן השרת קורא אותה */
export interface NetUser extends StrapiUser {
	phone?: string | null;
	app_role?: string | null;
	blocked?: boolean | null;
}

const STRAPI_TOKEN = process.env.STRAPI_TOKEN ?? '';
const MEMBER_TTL_MS = 10 * 60_000;
let memberCache: { at: number; user: NetUser } | null = null;

/**
 * משתמש לפי אימייל, עם טוקן השרת (לעולם לא מגיע לדפדפן). זורק בתקלה — המתקשר מחליט מה להראות.
 * הנתיב של users-permissions מכבד limit (ולא pagination[limit]).
 */
export async function getNetUserByEmail(email: string, fields?: string[]): Promise<NetUser | null> {
	if (!STRAPI_TOKEN) throw new Error('STRAPI_TOKEN missing');
	const q = new URLSearchParams({ 'filters[email][$eqi]': email, limit: '1' });
	fields?.forEach((f, i) => q.set(`fields[${i}]`, f));
	const res = await fetch(`${STRAPI_URL}/api/users?${q}`, {
		headers: { Authorization: `Bearer ${STRAPI_TOKEN}` },
		signal: AbortSignal.timeout(8_000)
	});
	if (!res.ok) throw new Error(`users query ${res.status}`);
	const rows = (await res.json()) as NetUser[];
	return Array.isArray(rows) ? (rows[0] ?? null) : null;
}

const lc = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** האם מי שמחובר/ת באמת רשאי/ת לצפות (מנהל/ת של האתר; בדיקה טרייה מול Strapi, בלי מטמון) */
export async function mayViewAs(real: Session | null): Promise<boolean> {
	const email = lc(real?.user?.email);
	if (!email) return false;
	const me = await getNetUserByEmail(email, ['email', 'phone', 'app_role', 'blocked']).catch(() => null);
	if (!me || me.blocked) return false;
	if (isSuperAdmin(email) || isSiteAdminRole(me.app_role)) return true;
	const digits = normalizePhone(me.phone || (email.endsWith('@phone.gofreeil.com') ? email.split('@')[0] : ''));
	return appointedInSiteAdminsMap(email, digits).catch(() => false);
}

/** החשבון "גולש לדוגמה" (לפי האימייל, במטמון ~10 דקות) — או null אם לא נמצא / נחסם / תקלה */
export async function memberAccount(): Promise<NetUser | null> {
	if (memberCache && Date.now() - memberCache.at < MEMBER_TTL_MS) return memberCache.user;
	const user = await getNetUserByEmail(VIEW_AS_MEMBER_EMAIL).catch(() => null);
	if (!user?.id || user.blocked || lc(user.email) !== VIEW_AS_MEMBER_EMAIL) {
		memberCache = null;
		return null;
	}
	memberCache = { at: Date.now(), user };
	return user;
}

/**
 * הסשן כפי ש-auth.ts היה בונה אותו אילו החשבון עצמו התחבר באימייל וסיסמה (אותם שדות: מזהה ה-Strapi,
 * אימייל, השם מ-bestStrapiName דרך friendlyName, התמונה מ-avatar_url). ה-JWT האישי שלו ל-Strapi לא
 * נכנס לסשן: קריאות בשמו עוברות דרך sessionReadJwt (viewAsToken.ts), בשרת בלבד.
 */
export function sessionFor(member: NetUser, expires: string): Session {
	return {
		expires,
		user: {
			id: String(member.id),
			email: member.email,
			name: friendlyName(bestStrapiName(member), member.email),
			image: avatarSrc(member.avatar_url) || null,
			provider: 'credentials'
		}
	} as Session;
}
