import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { markSignedOut } from '$lib/server/signedOut';
import { setViewAs } from '$lib/server/viewAs';

/**
 * ניתוק אמיתי. signOut של Auth.js מוחק רק את עוגיית הסשן המקומית — העוגייה
 * המשותפת gofreeil-auth (httpOnly, על .gofreeil.com) נשארת, ואיתה אתרי-אח
 * ממשיכים לזהות את המשתמש אוטומטית (ובלחיצת SSO אחת הוא חוזר גם כאן) — מסוכן
 * במיוחד במחשב משותף. הקליינט קורא לכאן לפני signOut. אותו דפוס כמו באתר הקהילה.
 */
export const POST: RequestHandler = async ({ cookies, url }) => {
	// העוגייה נכתבת עם domain בפרודקשן — המחיקה חייבת domain זהה.
	// מוחקים גם וריאנט host-only ליתר ביטחון (dev / עוגיות ישנות).
	cookies.delete('gofreeil-auth', { path: '/', domain: '.gofreeil.com' });
	cookies.delete('gofreeil-auth', { path: '/' });
	markSignedOut(cookies, url);
	// "התחבר כ…" נמשך עד ההתנתקות — אחרי כניסה מחדש רואים את התצוגה האמיתית
	setViewAs(cookies, null);
	return json({ ok: true });
};
