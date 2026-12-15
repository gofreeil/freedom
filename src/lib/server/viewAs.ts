// ============================================================
// viewAs.ts — "צפה כ…" למנהלי האתר: רואים את האתר *בדיוק* כמו חבר/ה רגיל/ה או כמו מבקר/ת.
// החוזה המשותף לכל אתרי הרשת: ~/.claude/patterns/view-as.md
//
// שני מצבים בלבד (אין צפייה בשם אדם מסוים). hooks.server.ts מחליף את הסשן עצמו, בלי מסכות
// ובלי קוד מיוחד בדפים:
//   'member' — הסשן הוא של החשבון המשותף "גולש לדוגמה" (viewas-member@gofreeil.com ב-Strapi
//              המשותף: חבר רגיל, בלי תפקידים ובלי תוכן), כך שכל דף, API ובדיקת הרשאה רואים אותו.
//   'guest'  — אין סשן בכלל (כמו מבקר שלא התחבר).
// הצפייה לקריאה בלבד: כל בקשת שינוי נחסמת ב-hook עם הסבר, וכל בקשת כתיבה שיוצאת מהשרת באותה
// בקשה (Strapi, SMS) בזמן צפייה כגולש מחובר נעצרת ב-installViewAsWriteGuard (רשת ביטחון).
// האתר הזה הוא גם גשר ה-SSO של הרשת: העוגייה המשותפת gofreeil-auth לא מתעדכנת בזמן צפייה, וכל
// טוקן לאתר אחר נחתם בזהות האמיתית של המנהל/ת.
// הבחירה: ViewAsUser.svelte / תפריט החשבון → /api/view-as; ההרשאה והסשן: viewAsAuth.ts.
// ============================================================

import type { Cookies } from '@sveltejs/kit';
import { getRequestEvent } from '$app/server';

export const VIEW_AS_COOKIE = 'view_as';
/** עוגייה קריאה בדפדפן (לא httpOnly), אותו ערך: צפייה פעילה. הרכיב בודק אותה בלי לשאול את השרת */
export const VIEW_AS_ON_COOKIE = 'view_as_on';
/**
 * עוגיות המנגנונים הקודמים — נמחקות כשנראות: מתג "משתמש רגיל" של אדמיני הרשת (view_as_user),
 * view_as_mm של אתרים אחרים, תפריט התפקידים של הסופר-אדמין (super_view_role) ודגל "חיבור תפקיד"
 * בדף ההתחברות (role_sim_active)
 */
export const LEGACY_VIEW_COOKIES = ['view_as_user', 'view_as_mm', 'super_view_role', 'role_sim_active'] as const;
export const VIEW_AS_MAX_AGE = 60 * 60 * 12;

export type ViewAsMode = 'member' | 'guest';

/** ערך העוגייה → המצב. null = התצוגה האמיתית, או ערך לא מוכר (למשל u:<id> הישן — נמחק) */
export function parseViewAs(value: string | undefined | null): ViewAsMode | null {
	return value === 'member' || value === 'guest' ? value : null;
}

/** קובע/מוחק את שתי העוגיות יחד (null = חזרה לתצוגה האמיתית) */
export function setViewAs(cookies: Cookies, mode: ViewAsMode | null, secure = true): void {
	if (!mode) {
		cookies.delete(VIEW_AS_COOKIE, { path: '/' });
		cookies.delete(VIEW_AS_ON_COOKIE, { path: '/' });
		return;
	}
	const base = { path: '/', sameSite: 'lax' as const, secure, maxAge: VIEW_AS_MAX_AGE };
	cookies.set(VIEW_AS_COOKIE, mode, { ...base, httpOnly: true });
	cookies.set(VIEW_AS_ON_COOKIE, mode, { ...base, httpOnly: false });
}

/** הצפייה בבקשה הנוכחית, אם יש (מחוץ לבקשה — cron / build — אין) */
function current(): App.Locals['viewAs'] | undefined {
	try {
		return getRequestEvent().locals.viewAs;
	} catch {
		return undefined;
	}
}

/** האם הבקשה הנוכחית בצפייה כגולש מחובר (הסשן של החשבון המשותף) — לקריאה בלבד */
export function isViewingAsMember(): boolean {
	return current()?.mode === 'member';
}

/**
 * טוקן כניסה לאתר אחר ברשת (צ'אט ההנהלה ב-TV) נחתם תמיד בזהות האמיתית: בצפייה כגולש מחובר —
 * של המנהל/ת. הדף נראה כמו אצל חבר/ה רגיל/ה, אבל מי שנכנס/ת לאתר האחר הוא/היא המנהל/ת.
 */
export function signingEmail(email: string): string {
	const v = current();
	return v?.mode === 'member' && v.realEmail ? v.realEmail : email;
}

/** "צפה כגולש מחובר" — לקריאה בלבד: שום כתיבה לא יוצאת מהשרת בשם החשבון המשותף */
export class ViewAsReadOnlyError extends Error {
	constructor(method: string, target: string) {
		super(`[view-as] read-only: ${method} ${target} not sent`);
		this.name = 'ViewAsReadOnlyError';
	}
}

export const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const GUARD = Symbol.for('freedom.viewAsWriteGuard');
const ORIGINAL_FETCH = Symbol.for('freedom.fetchBeforeViewAsGuard');

/**
 * רשת ביטחון: בזמן צפייה כגולש מחובר, כל בקשת כתיבה שיוצאת מהשרת (fetch שאינו GET/HEAD/OPTIONS —
 * Strapi המשותף, SMS) נעצרת כאן, גם אם קוד כלשהו מנסה לכתוב בתוך טעינת דף (GET).
 * ה-hook כבר חוסם כל בקשת שינוי שמגיעה מהדפדפן; זו השכבה השנייה. מותקנת פעם אחת לתהליך.
 */
export function installViewAsWriteGuard(): void {
	const g = globalThis as typeof globalThis & { [GUARD]?: boolean; [ORIGINAL_FETCH]?: typeof fetch };
	if (g[GUARD]) return;
	g[GUARD] = true;
	const original = globalThis.fetch;
	g[ORIGINAL_FETCH] = original;
	globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
		if (isViewingAsMember()) {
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

/**
 * fetch שעוקף את רשת הביטחון — *רק* להנפקת טוקן הקריאה של "גולש לדוגמה" (viewAsToken.ts), שהיא
 * POST לבאקאנד עם טוקן השרת. שום קוד אחר לא משתמש בזה.
 */
export function fetchPastGuard(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	const g = globalThis as typeof globalThis & { [ORIGINAL_FETCH]?: typeof fetch };
	return (g[ORIGINAL_FETCH] ?? globalThis.fetch)(input, init);
}
