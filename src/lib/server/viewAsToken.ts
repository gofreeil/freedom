// ============================================================
// viewAsToken.ts — ה-JWT שבו קוראים מ-Strapi בשם מי שבסשן.
//
// בדרך כלל — ה-JWT של המשתמש עצמו (session.user.strapiJwt). בצפייה כגולש מחובר (viewAs.ts) הסשן
// הוחלף לחשבון המשותף "גולש לדוגמה", ואין לו JWT בסשן. לכן מנפיקים לו טוקן קריאה מהבאקאנד
// (POST /api/sso/issue-jwt עם טוקן השרת), וכל קריאה מחזירה בדיוק מה ש-Strapi נותן לחבר/ה רגיל/ה
// ("/users/me", טבלת המתנדבים) — ולא את מה שהמנהל/ת רואה.
//
// כללים:
//   - רק לחשבון "גולש לדוגמה" (לפי האימייל), ומוודאים שה-userId שחזר הוא שלו.
//   - הטוקן נשאר בזיכרון השרת בלבד (~10 דקות). לעולם לא לדפדפן, לא לעוגייה, לא ליומן, ולעולם
//     לא לעוגייה המשותפת gofreeil-auth או לגשר ה-SSO.
//   - בשימוש רק אחרי שה-hook אימת את הצפייה באותה בקשה (locals.viewAs קיים רק אחרי האימות), ורק
//     לבקשות קריאה (GET/HEAD/OPTIONS). בקשות שינוי נחסמות ב-hook וב-write guard ממילא.
// ============================================================

import type { Session } from '@auth/sveltekit';
import { getRequestEvent } from '$app/server';
import { STRAPI_URL, getStrapiMeResult, healStrapiJwt, isStrapiJwtRejected } from './strapiAuth';
import { READ_METHODS, fetchPastGuard } from './viewAs';
import { VIEW_AS_MEMBER_EMAIL, getNetUserByEmail, memberAccount, type NetUser } from './viewAsAuth';

const STRAPI_TOKEN = process.env.STRAPI_TOKEN ?? '';
const TTL_MS = 10 * 60_000;
let minted: { id: string; jwt: string; until: number } | null = null;

/** מזהה ה-Strapi מתוך הטוקן (בלי אימות חתימה — רק כדי לוודא שהוא של החשבון הנכון) */
function jwtUserId(jwt: string): string {
	try {
		return String(JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString('utf8'))?.id ?? '');
	} catch {
		return '';
	}
}

/** טוקן הקריאה של "גולש לדוגמה". null = לא הונפק (אין טוקן שרת / הבאקאנד סירב / תקלה / חשבון אחר) */
export async function memberJwt(member: Pick<NetUser, 'id'>): Promise<string | null> {
	const id = String(member.id ?? '');
	if (!id) return null;
	if (minted && minted.id === id && minted.until > Date.now()) return minted.jwt;
	minted = null;
	if (!STRAPI_TOKEN) return null;
	try {
		const res = await fetchPastGuard(`${STRAPI_URL}/api/sso/issue-jwt`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${STRAPI_TOKEN}` },
			body: JSON.stringify({ email: VIEW_AS_MEMBER_EMAIL }),
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) {
			console.warn('[view-as] member read token not issued:', res.status);
			return null;
		}
		const out = (await res.json()) as { jwt?: string; userId?: number | string };
		const jwt = typeof out?.jwt === 'string' ? out.jwt : '';
		// האימייל חייב להוביל לאותו חשבון שנמצא לפי האימייל — אחרת לא משתמשים בטוקן
		if (!jwt || String(out.userId ?? '') !== id || jwtUserId(jwt) !== id) {
			console.warn('[view-as] member read token rejected: user mismatch');
			return null;
		}
		minted = { id, jwt, until: Date.now() + TTL_MS };
		return jwt;
	} catch (e) {
		console.warn('[view-as] member read token failed:', e instanceof Error ? e.name : 'error');
		return null;
	}
}

type SessionLike = { user?: { strapiJwt?: string; email?: string | null } } | null;

function currentViewAs(): { event: ReturnType<typeof getRequestEvent> | null; v: App.Locals['viewAs'] | undefined } {
	try {
		const event = getRequestEvent();
		return { event, v: event.locals.viewAs };
	} catch {
		return { event: null, v: undefined }; // מחוץ לבקשה
	}
}

/**
 * ה-JWT לקריאה מ-Strapi בשם מי שבסשן. בצפייה כגולש מחובר — טוקן הקריאה של "גולש לדוגמה" (ראו
 * למעלה), ורק בבקשת קריאה; בבקשת שינוי או בצפייה כאורח — '' (שום דבר לא יוצא בשמו). '' = אין טוקן.
 * בסשן אמיתי בלי טוקן, או עם טוקן שה-Strapi כבר דחה — מנפיקים טוקן חדש (healStrapiJwt), כדי שאף
 * אחד לא ייתקע עד שיתנתק ויתחבר.
 */
export async function sessionReadJwt(session: SessionLike): Promise<string> {
	const { event, v } = currentViewAs();
	if (!v) {
		const own = session?.user?.strapiJwt ?? '';
		if (own && !isStrapiJwtRejected(own)) return own;
		return (await healStrapiJwt(session?.user?.email, own)) || own;
	}
	if (v.mode !== 'member' || !READ_METHODS.has(event!.request.method)) return '';
	const member = await memberAccount();
	return (member && (await memberJwt(member))) || '';
}

/**
 * רשומת ה-Strapi של מי שבסשן ("/users/me"). בצפייה כגולש מחובר — עם טוקן הקריאה של "גולש לדוגמה",
 * כך שהתשובה זהה למה שהחשבון עצמו מקבל — לא ה-JWT של המנהל/ת.
 * בסשן אמיתי לא נכשלים בשקט: טוקן שנדחה מתרפא ומנסים שוב; אם גם זה לא עובד — קוראים את הרשומה
 * לפי האימייל המאומת שבסשן עם טוקן השרת. null רק כשה-Strapi באמת לא עונה (ונרשם ביומן).
 */
export async function sessionStrapiMe(session: Session | null): Promise<NetUser | null> {
	if (!session?.user) return null;
	const jwt = await sessionReadJwt(session);
	let first = await getStrapiMeResult(jwt);
	if (first.user) return first.user as NetUser;
	if (currentViewAs().v) return null; // בצפייה: רק בשם "גולש לדוגמה", בלי מסלולים חלופיים
	const email = session.user.email ?? '';
	if (jwt && (first.status === 401 || first.status === 403)) {
		const fresh = await healStrapiJwt(email, jwt);
		if (fresh) first = await getStrapiMeResult(fresh);
		if (first.user) return first.user as NetUser;
	}
	console.warn('[strapi-me] read with session token failed:', jwt ? first.status : 'no token');
	if (!email) return null;
	try {
		return await getNetUserByEmail(email);
	} catch (e) {
		console.warn('[strapi-me] read by email failed:', e instanceof Error ? e.message : 'error');
		return null;
	}
}
