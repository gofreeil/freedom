import { json } from '@sveltejs/kit';
import { isSuperAdmin } from '$lib/server/superAdmin';
import { isNetworkAdmin } from '$lib/server/siteAdmins';
import { teamRoomUrl } from '$lib/server/teamRoom';
import { signingEmail } from '$lib/server/viewAs';
import type { RequestHandler } from './$types';

// כתובת צ'אט ההנהלה עם טוקן טרי. אותה הרשאה כמו /admin. נקרא בלחיצה, כדי שהטוקן לא יפוג בדף פתוח.
export const GET: RequestHandler = async ({ locals }) => {
	const headers = { 'cache-control': 'no-store' };
	const deny = (error: string, status: number) => json({ error }, { status, headers });

	const session = await locals.auth();
	const email = session?.user?.email;
	if (!email) return deny('ההתחברות פגה. התחברו מחדש ונסו שוב.', 401);
	if (!isSuperAdmin(email) && !(await isNetworkAdmin(email)))
		return deny('הצ\'אט פתוח להנהלה בלבד (אדמין של אתר ברשת).', 403);

	// בצפייה כגולש מחובר — הטוקן לצ'אט ב-TV נחתם בזהות האמיתית של המנהל/ת, לא בשם "גולש לדוגמה"
	const url = teamRoomUrl(signingEmail(email));
	if (!url) {
		console.error('[tv-team-room] AUTH_SECRET missing');
		return deny('הצ\'אט לא מוגדר בשרת. דווחו למנהל הפלטפורמה.', 503);
	}
	return json({ url }, { headers });
};
