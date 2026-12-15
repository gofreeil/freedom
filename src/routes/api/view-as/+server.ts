import { json } from '@sveltejs/kit';
import { setViewAs, type ViewAsMode } from '$lib/server/viewAs';
import { VIEW_AS_LABEL, mayViewAs, memberAccount } from '$lib/server/viewAsAuth';
import { memberJwt } from '$lib/server/viewAsToken';
import type { RequestHandler } from './$types';

// "צפה כ…" (ViewAsUser.svelte ותפריט החשבון) — ראו viewAs.ts. החוזה המשותף: ~/.claude/patterns/view-as.md
// כאן תמיד לפי הסשן האמיתי (locals.realAuth), גם בזמן צפייה.

const realSession = async (locals: App.Locals) => {
	try {
		return await (locals.realAuth ?? locals.auth)();
	} catch {
		return null;
	}
};

const ADMINS_ONLY = 'הצפייה כגולש מחובר או כאורח פתוחה למנהלי האתר בלבד (סופר-אדמין ואדמיני אתרי הרשת)';

/** המצב: האם מותר לצפות (לפי הסשן האמיתי), ובאיזה מצב צופים עכשיו */
export const GET: RequestHandler = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const real = await realSession(locals);
	const v = locals.viewAs;
	return json({
		success: true,
		admin: real?.user ? await mayViewAs(real) : false,
		viewAs: v ? { mode: v.mode, name: VIEW_AS_LABEL[v.mode] } : null
	});
};

/** { mode: 'member' | 'guest' } — צפייה, למנהלים בלבד (נבדק שוב בכל בקשה ב-hooks.server.ts) · { mode: 'real' } — חזרה */
export const POST: RequestHandler = async ({ locals, request, cookies, url }) => {
	let body: { mode?: unknown } = {};
	try {
		body = await request.json();
	} catch {
		/* גוף ריק */
	}
	const mode = String(body?.mode ?? '');

	if (mode === 'real') {
		setViewAs(cookies, null);
		return json({ success: true });
	}
	if (mode !== 'member' && mode !== 'guest') {
		return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
	}
	const real = await realSession(locals);
	if (!real?.user) {
		return json({ success: false, message: 'צריך להתחבר לחשבון מנהל/ת כדי לצפות כגולש מחובר או כאורח' }, { status: 401 });
	}
	if (!(await mayViewAs(real))) return json({ success: false, message: ADMINS_ONLY }, { status: 403 });

	if (mode === 'member') {
		// בלי החשבון המשותף ובלי טוקן הקריאה שלו — אין צפייה כגולש מחובר (לעולם לא נופלים לחשבון המנהל/ת)
		const member = await memberAccount();
		if (!member) {
			setViewAs(cookies, null);
			return json(
				{
					success: false,
					message: 'החשבון "גולש לדוגמה" (viewas-member@gofreeil.com) לא נמצא בשרת המשותף או שהשרת לא ענה — נסו שוב בעוד רגע. אם זה חוזר, בקשו מהסופר-אדמין לבדוק שהחשבון קיים ולא חסום'
				},
				{ status: 503 }
			);
		}
		if (!(await memberJwt(member))) {
			setViewAs(cookies, null);
			return json(
				{ success: false, message: 'לא הצלחנו לפתוח את החשבון "גולש לדוגמה" מול השרת המשותף — נסו שוב בעוד רגע' },
				{ status: 503 }
			);
		}
	}
	setViewAs(cookies, mode as ViewAsMode, url.protocol === 'https:');
	return json({ success: true });
};
