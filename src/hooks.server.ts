import { handle as authHandle } from './auth';
import { jwtExpSeconds } from '$lib/server/strapiAuth';
import { ssoAutoAdopt } from '$lib/server/ssoAdopt';
import { sequence } from '@sveltejs/kit/hooks';
import { json, type Handle } from '@sveltejs/kit';
import {
	LEGACY_VIEW_COOKIES,
	READ_METHODS,
	VIEW_AS_COOKIE,
	VIEW_AS_ON_COOKIE,
	installViewAsWriteGuard,
	parseViewAs,
	setViewAs,
	type ViewAsMode
} from '$lib/server/viewAs';
import { VIEW_AS_LABEL, mayViewAs, memberAccount, sessionFor } from '$lib/server/viewAsAuth';
import { memberJwt } from '$lib/server/viewAsToken';

// "צפה כ…" (viewAs.ts): בזמן צפייה כגולש מחובר שום בקשת כתיבה לא יוצאת מהשרת
installViewAsWriteGuard();

// נתיבי סריקה של בוטים — לאתר SvelteKit אין אף קובץ כזה (מפעילים כאן רק אחרי בדיקת melecshop,
// כי לדומיין הישן היו כתובות .php אמיתיות שגוגל זוכר, והן צריכות לקבל 301 ולא 404).
const JUNK_PATH =
	/\.(?:php\d*|aspx?|jsp|cgi)$|^\/(?:wp-[^/]*|wordpress|phpmyadmin|cgi-bin|\.env[^/]*|\.git|\.aws|\.ssh)(?:\/|$)/i;

// עוגיית הסשן של Auth.js (גם בגרסה המאובטחת __Secure-, וגם כשהיא מפוצלת ל-.0/.1)
const SESSION_COOKIE = /(?:^|;\s*)[^=;\s]*session-token[^=;]*=/;

/**
 * מבקר בלי עוגיית סשן הוא אנונימי בהכרח, ו-Auth.js היה מחזיר לו null בכל מקרה — אבל רק אחרי
 * שבנה את כל ההגדרות מחדש. הקריאה ל-auth() רצה כאן ב-hook ושוב ב-layout, כלומר פעמיים בכל בקשה,
 * ורוב הבקשות (בוטים וזרים) אנונימיות. מקצרים: בלי עוגייה — null מיד, בלי לגעת ב-Auth.js.
 */
const skipAuthWhenAnonymous: Handle = async ({ event, resolve }) => {
	if (!SESSION_COOKIE.test(event.request.headers.get('cookie') ?? '')) {
		event.locals.auth = async () => null;
	}
	return resolve(event);
};

/**
 * עוטפים את ה-handle של Auth.js ב-try/catch: אם ה-JWT בעוגייה לא תקין
 * (למשל AUTH_SECRET שונה) @auth/sveltekit עלול לזרוק ולהפיל את כל הדפים.
 * הפתרון: אם זרק — ממשיכים כמשתמש אנונימי.
 */
const authWrapped: Handle = async ({ event, resolve }) => {
	// melecshop.com — הדומיין הישן של התנועה, מחובר כדומיין נוסף לפרויקט הזה ב-Vercel.
	// 301 קבוע מעביר לגוגל את הוותק והקישורים שנצברו שם אל gofreeil.com.
	// לדפי החנות הישנים אין מקבילה באתר החדש, ולכן כל נתיב מופנה לדף הבית.
	if (event.url.hostname.endsWith('melecshop.com')) {
		return new Response(null, {
			status: 301,
			headers: { location: 'https://gofreeil.com/' },
		});
	}
	// בוטים סורקים נתיבים של וורדפרס/PHP/קבצי סודות שלא קיימים באתר. בלי זה כל בדיקה
	// כזו מרנדרת את דף ה-404 המלא (כולל ה-layout) ועולה זמן CPU; כאן עונים בשורה אחת,
	// ו-s-maxage נותן ל-CDN של Vercel לזכור את התשובה, כך שחזרה על אותו נתיב לא מגיעה לפונקציה.
	if (event.request.method === 'GET' && JUNK_PATH.test(event.url.pathname)) {
		return new Response('Not found', {
			status: 404,
			headers: {
				'content-type': 'text/plain; charset=utf-8',
				'cache-control': 'public, s-maxage=86400',
			},
		});
	}
	try {
		return await authHandle({ event, resolve });
	} catch (err) {
		console.warn('[hooks] auth handle threw - continuing anonymously:', err);
		if (!event.locals.auth) {
			event.locals.auth = async () => null;
		}
		return await resolve(event);
	}
};

/**
 * העוגייה המשותפת לכל אתרי gofreeil.com: זיהוי מאוחד מול רשימת המשתמשים האחת
 * ב-Strapi המשותף. כל אתר תחת .gofreeil.com קורא אותה ומזהה את המשתמש ישירות —
 * בלי redirect ובלי הקלדת פרטים. עד עכשיו האתר הראשי רק *קרא* אותה (הספק
 * gofreeil-sso) אבל אף פעם לא *כתב* אותה — מי שהתחבר כאן נשאר בלתי-מזוהה בשאר
 * הרשת. אותו hook כמו באתר הקהילה: כל בקשה עם סשן חי מרעננת את העוגייה.
 *
 * רענון ולא רק יצירה: משווים את ערך העוגייה לטוקן שבסשן ומעדכנים בכל אי-התאמה,
 * כך שטוקן שהתרענן בסשן (jwt callback) מוחלף גם בעוגייה ולא נשאר שם מת.
 *
 * בזמן "צפה כ…" (viewAs.ts) העוגייה המשותפת לא מתעדכנת בכלל: היא נשארת של המנהל/ת (שלא
 * מתנתק/ת משאר הרשת), ולעולם לא נכתבת בשם "גולש לדוגמה".
 */
const setSharedSsoCookie: Handle = async ({ event, resolve }) => {
	const isProd = process.env.NODE_ENV === 'production';
	if (parseViewAs(event.cookies.get(VIEW_AS_COOKIE))) return resolve(event);
	try {
		const session = await event.locals.auth();
		const jwt = (session?.user as { strapiJwt?: string } | undefined)?.strapiJwt;
		// שותלים רק טוקן חי: כשהרענון בסשן נכשל (backend מושבת/קירור) הסשן עדיין
		// נושא טוקן פג — כתיבה שלו הייתה דורסת עוגייה טרייה שאתר-אח שתל, ושוברת
		// את הזיהוי בכל הרשת עד הביקור הבא שם. פג/לא-ניתן-לפענוח → מדלגים בשקט.
		const exp = jwtExpSeconds(jwt);
		const alive = exp !== null && exp * 1000 > Date.now();
		if (isProd && jwt && alive && event.cookies.get('gofreeil-auth') !== jwt) {
			event.cookies.set('gofreeil-auth', jwt, {
				httpOnly: true,
				secure: true,
				sameSite: 'lax',
				path: '/',
				domain: '.gofreeil.com',
				maxAge: 60 * 60 * 24 * 365,
			});
		}
	} catch { /* ignore - session unavailable */ }
	return resolve(event);
};

/** בקשות שמותרות גם בזמן צפייה: החלפה/חזרה, התנתקות והתחברות */
const VIEW_AS_OPEN_PATH = /^\/(?:api\/view-as|api\/logout|auth)(?:\/|$)/;
/**
 * נתיבים שתמיד רצים עם הסשן האמיתי: גשר ה-SSO של הרשת (/sso) נותן לאתרים האחרים את הזהות של
 * המנהל/ת עצמו/ה — לעולם לא טוקן בשם "גולש לדוגמה".
 */
const REAL_SESSION_PATH = /^\/(?:sso|sso-adopt)(?:\/|$)/;

/** הסבר בזמן צפייה (בקשת שינוי שנחסמה / צפייה שלא נפתחה), בפורמט שהמסך ששלח את הבקשה יודע להציג */
function viewAsResponse(request: Request, message: string, status: number): Response {
	// form action של SvelteKit (use:enhance / deserialize) — failure, כדי שהטופס יציג את ההודעה
	// (error — רוב הטפסים באתר; nickError — שדה הכינוי בפרופיל)
	if (request.headers.get('x-sveltekit-action') === 'true') {
		return json({
			type: 'failure',
			status,
			data: JSON.stringify([{ error: 1, message: 1, nickError: 1 }, message])
		});
	}
	const accept = request.headers.get('accept') ?? '';
	if (accept.includes('text/html') && !accept.includes('application/json')) {
		const safe = message.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
		return new Response(
			`<!doctype html><meta charset="utf-8"><body dir="rtl" style="font-family:sans-serif;padding:2em"><p>${safe}</p><p><a href="javascript:history.back()">← חזרה</a></p>`,
			{ status, headers: { 'content-type': 'text/html; charset=utf-8' } }
		);
	}
	return json({ success: false, ok: false, error: message, message }, { status });
}

/** תשובה לבקשת שינוי בזמן צפייה: הסבר ברור במקום שבו נלחץ הכפתור */
const readOnlyResponse = (request: Request, mode: ViewAsMode) =>
	viewAsResponse(
		request,
		`👁️ זו צפייה כ${VIEW_AS_LABEL[mode]}, לקריאה בלבד: שום שינוי לא נשמר ושום דבר לא נשלח. כדי לפעול בעצמך — "חזרה" בפס שבפינת המסך.`,
		403
	);

/**
 * "צפה כ…" (viewAs.ts): מחליפים את הסשן עצמו, ולכן כל דף ו-API רואים בדיוק חבר/ה רגיל/ה ("גולש
 * לדוגמה") או מבקר/ת בלי סשן — בלי קוד מיוחד בדפים. לקריאה בלבד: בקשות שינוי נעצרות כאן.
 * העוגייה לבדה לא נותנת כלום: ההרשאה נבדקת בכל בקשה מול הסשן האמיתי (viewAsAuth.ts); בלי הרשאה
 * העוגיות נמחקות ורואים את התצוגה האמיתית.
 * כניסה ל-/login או ל-/auth/* מבטלת את מצב האורח (אחרת "התחברות" הייתה משאירה את המסך מנותק).
 */
const viewAsHandle: Handle = async ({ event, resolve }) => {
	const { cookies } = event;
	for (const old of LEGACY_VIEW_COOKIES) if (cookies.get(old) !== undefined) cookies.delete(old, { path: '/' });
	const mode = parseViewAs(cookies.get(VIEW_AS_COOKIE));
	if (!mode) {
		if (cookies.get(VIEW_AS_COOKIE) !== undefined || cookies.get(VIEW_AS_ON_COOKIE) !== undefined) setViewAs(cookies, null);
		return resolve(event);
	}

	const realAuth = event.locals.auth;
	event.locals.realAuth = realAuth;
	const path = event.url.pathname;
	if (REAL_SESSION_PATH.test(path)) return resolve(event);
	if (mode === 'guest' && (path === '/login' || path.startsWith('/login/') || path.startsWith('/auth/'))) {
		setViewAs(cookies, null);
		return resolve(event);
	}

	let real = null;
	try {
		real = await realAuth();
	} catch {
		/* סשן לא קריא */
	}
	if (!real?.user || !(await mayViewAs(real))) {
		setViewAs(cookies, null);
		return resolve(event);
	}

	const isRead = READ_METHODS.has(event.request.method);
	const member = mode === 'member' ? await memberAccount() : null;
	// בלי החשבון המשותף או בלי טוקן הקריאה שלו — אין צפייה כגולש מחובר. לא נופלים בשקט לחשבון
	// המנהל/ת: מסבירים, והעוגיות נמחקות (בטעינה הבאה — התצוגה האמיתית)
	if (mode === 'member' && (!member || (isRead && !(await memberJwt(member))))) {
		console.warn('[view-as] member view unavailable:', member ? 'read token' : 'account');
		setViewAs(cookies, null);
		// החלפה/חזרה והתנתקות — ממשיכות כרגיל עם הסשן האמיתי
		if (VIEW_AS_OPEN_PATH.test(path)) return resolve(event);
		const res = viewAsResponse(
			event.request,
			'👤 הצפייה כגולש מחובר בוטלה: החשבון "גולש לדוגמה" לא זמין כרגע בשרת המשותף. רעננו את הדף כדי לחזור לחשבון שלך, ונסו שוב בעוד רגע.',
			503
		);
		// תשובה שלא עברה דרך resolve לא מקבלת את שינויי העוגיות — מוחקים כאן במפורש
		for (const name of [VIEW_AS_COOKIE, VIEW_AS_ON_COOKIE]) {
			res.headers.append('set-cookie', cookies.serialize(name, '', { path: '/', maxAge: 0 }));
		}
		return res;
	}

	event.locals.viewAs = { mode, realEmail: real.user.email ?? '' };
	if (!isRead && !VIEW_AS_OPEN_PATH.test(path)) {
		console.info(`[view-as] read-only: blocked ${event.request.method} ${path}`);
		return readOnlyResponse(event.request, mode);
	}
	const session = member ? sessionFor(member, real.expires) : null;
	event.locals.auth = async () => session;
	return resolve(event);
};

export const handle: Handle = sequence(ssoAutoAdopt, authWrapped, skipAuthWhenAnonymous, setSharedSsoCookie, viewAsHandle);
