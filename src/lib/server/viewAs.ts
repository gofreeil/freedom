// ============================================================
// viewAs.ts — "התחבר כ…" למנהלים: רואים את האתר *בדיוק* כמו אדם אחר.
// החוזה המשותף לכל אתרי הרשת: ~/.claude/patterns/view-as.md
//
// אין כאן מסכות ואין קוד מיוחד בדפים. hooks.server.ts מחליף את הסשן עצמו:
//   'guest'  — אין סשן בכלל (כמו מבקר שלא התחבר)
//   'u:<id>' — הסשן הוא של האדם הנבחר (לפי מזהה המשתמש ב-Strapi המשותף), כך שכל דף,
//              כל API וכל בדיקת הרשאה רואים אותו ולא את המנהל/ת.
// הצפייה בשם אדם אחר לקריאה בלבד: כל בקשת שינוי נחסמת ב-hook עם הסבר, וכל בקשת כתיבה
// שיוצאת מהשרת באותה בקשה (Strapi, SMS) נעצרת ב-installViewAsWriteGuard (רשת ביטחון).
// האתר הזה הוא גם גשר ה-SSO של הרשת: העוגייה המשותפת gofreeil-auth וכל טוקן לאתר אחר
// נכתבים תמיד בזהות האמיתית של המנהל/ת, לעולם לא בשם האדם שבו צופים.
// הבחירה: ViewAsUser.svelte → /api/view-as; ההרשאה והסשן החדש: viewAsAuth.ts.
// ============================================================

import type { Cookies } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as';
/** עוגייה קריאה בדפדפן (לא httpOnly): צפייה פעילה — 'guest' או 'u'. הרכיב בודק אותה בלי לשאול את השרת */
export const VIEW_AS_ON_COOKIE = 'view_as_on';
/**
 * עוגיות המנגנונים הקודמים — נמחקות כשנראות: מתג "משתמש רגיל" של אדמיני הרשת (view_as_user),
 * תפריט התפקידים של הסופר-אדמין (super_view_role) ודגל "חיבור תפקיד" בדף ההתחברות (role_sim_active)
 */
export const LEGACY_VIEW_COOKIES = ['view_as_user', 'super_view_role', 'role_sim_active'] as const;
export const VIEW_AS_MAX_AGE = 60 * 60 * 12;

export type ViewAsChoice = { guest: true } | { guest: false; id: string };

/** ערך העוגייה → הבחירה (null = התצוגה האמיתית / ערך לא מוכר) */
export function parseViewAs(value: string | undefined | null): ViewAsChoice | null {
	if (value === 'guest') return { guest: true };
	const id = value?.startsWith('u:') ? value.slice(2).trim() : '';
	return /^\d{1,12}$/.test(id) ? { guest: false, id } : null;
}

export function viewAsValue(choice: ViewAsChoice): string {
	return choice.guest ? 'guest' : `u:${choice.id}`;
}

/** קובע/מוחק את שתי העוגיות יחד (null = חזרה לתצוגה האמיתית) */
export function setViewAs(cookies: Cookies, choice: ViewAsChoice | null, secure = true): void {
	if (!choice) {
		cookies.delete(VIEW_AS_COOKIE, { path: '/' });
		cookies.delete(VIEW_AS_ON_COOKIE, { path: '/' });
		return;
	}
	const base = { path: '/', sameSite: 'lax' as const, secure, maxAge: VIEW_AS_MAX_AGE };
	cookies.set(VIEW_AS_COOKIE, viewAsValue(choice), { ...base, httpOnly: true });
	cookies.set(VIEW_AS_ON_COOKIE, choice.guest ? 'guest' : 'u', { ...base, httpOnly: false });
}

/** הצפייה בבקשה הנוכחית, אם יש (מחוץ לבקשה — cron / build — אין) */
function current(): App.Locals['viewAs'] | undefined {
	try {
		return getRequestEvent().locals.viewAs;
	} catch {
		return undefined;
	}
}

/** האם הבקשה הנוכחית בצפייה בשם אדם אחר (לא אורח) — לקריאה בלבד */
export function isViewingAsOther(): boolean {
	const v = current();
	return !!v && !v.guest;
}

/**
 * טוקן כניסה לאתר אחר ברשת (צ'אט ההנהלה ב-TV) נחתם תמיד בזהות האמיתית: בצפייה בשם אדם אחר —
 * של המנהל/ת. הדף נראה כמו אצל האדם, אבל מי שנכנס/ת לאתר האחר הוא/היא המנהל/ת, לא האדם.
 */
export function signingEmail(email: string): string {
	const v = current();
	return v && !v.guest && v.realEmail ? v.realEmail : email;
}

/**
 * בצפייה בשם אדם אחר: ה-JWT של המנהל/ת האמיתי/ת, *לקריאה בלבד* של מסמכים שזהים לכל מי שמורשה
 * (לוח הצוות). השרת מסנן אחר כך לפי האדם שבסשן. לעולם לא לקריאת "/users/me" — שם קוראים לפי
 * מזהה עם טוקן השרת (sessionStrapiMe ב-viewAsAuth.ts). null = לא בצפייה.
 */
export function realStrapiJwt(): string | null {
	const v = current();
	return v && !v.guest ? v.realJwt : null;
}

/** "התחבר כ…" — צפייה בשם אדם אחר לקריאה בלבד: שום כתיבה לא יוצאת מהשרת בשמו/ה */
export class ViewAsReadOnlyError extends Error {
	constructor(method: string, target: string) {
		super(`[view-as] read-only: ${method} ${target} not sent`);
		this.name = 'ViewAsReadOnlyError';
	}
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const GUARD = Symbol.for('freedom.viewAsWriteGuard');

/**
 * רשת ביטחון: בזמן צפייה בשם אדם אחר, כל בקשת כתיבה שיוצאת מהשרת (fetch שאינו GET/HEAD/OPTIONS —
 * Strapi המשותף, SMS) נעצרת כאן, גם אם קוד כלשהו מנסה לכתוב בתוך טעינת דף (GET).
 * ה-hook כבר חוסם כל בקשת שינוי שמגיעה מהדפדפן; זו השכבה השנייה. מותקנת פעם אחת לתהליך.
 */
export function installViewAsWriteGuard(): void {
	const g = globalThis as typeof globalThis & { [GUARD]?: boolean };
	if (g[GUARD]) return;
	g[GUARD] = true;
	const original = globalThis.fetch;
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		if (isViewingAsOther()) {
			const method = String(init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
			if (!READ_METHODS.has(method)) {
				let target = '?';
				try {
					const u = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
					target = `${u.host}${u.pathname}`; // בלי query — לא רושמים פרטים אישיים ליומן
				} catch {
					/* כתובת לא תקינה */
				}
				console.info(`[view-as] read-only: outbound ${method} ${target} not sent`);
				return Promise.reject(new ViewAsReadOnlyError(method, target));
			}
		}
		return original(input, init);
	}) as typeof fetch;
}
