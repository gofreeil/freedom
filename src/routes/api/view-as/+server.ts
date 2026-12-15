import { json } from '@sveltejs/kit';
import { setViewAs } from '$lib/server/viewAs';
import { displayName, getNetUserById, mayViewAs, viewAsRoleOf, whyNot } from '$lib/server/viewAsAuth';
import { listAdmins, listCoordinators, searchPeople, type Candidate } from '$lib/server/viewAsPeople';
import type { RequestHandler } from './$types';

// "התחבר כ…" (ViewAsUser.svelte) — ראו viewAs.ts. החוזה המשותף: ~/.claude/patterns/view-as.md
// כאן תמיד לפי הסשן האמיתי (locals.realAuth), גם כשכבר צופים בשם מישהו אחר.

const realSession = async (locals: App.Locals) => {
	try {
		return await (locals.realAuth ?? locals.auth)();
	} catch {
		return null;
	}
};

const LISTS = [
	{ key: 'admins', icon: '🛡️', label: 'התחבר כמנהל/ת', tip: 'צוות הרשת: סופר-אדמין ואדמיני אתרי הרשת' },
	{ key: 'coordinators', icon: '🏘️', label: 'התחבר כרכז/ת שכונה', tip: 'רכזי השכונות — רואים את התקציב ומצביעים בו' },
	{
		key: 'users',
		icon: '👤',
		label: 'התחבר כמשתמש/ת',
		tip: 'בלי חיפוש: מתנדבי חירות TV האחרונים. אפשר לחפש לפי שם, כינוי, אימייל או טלפון',
		search: true
	}
];

const ADMINS_ONLY = 'הצפייה בשם אחרים פתוחה למנהלי הרשת בלבד (סופר-אדמין ואדמיני אתרים)';

/**
 * בלי list — המצב: מה מותר לפי הסשן האמיתי, ובשם מי צופים עכשיו.
 * ?list=admins | coordinators | users (&q=) — את מי אפשר לבחור. למנהלים בלבד.
 */
export const GET: RequestHandler = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const real = await realSession(locals);
	const role = await viewAsRoleOf(real);
	if (!url.searchParams.has('list')) {
		return json({
			success: true,
			admin: !!role,
			superAdmin: role === 'super_admin',
			// "הכנס כאורח" רק מוריד הרשאות — לכל מנהל/ת
			guestOk: !!role,
			viewAs: locals.viewAs ? { guest: locals.viewAs.guest, name: locals.viewAs.name } : null,
			lists: role ? LISTS : []
		});
	}
	if (!real?.user || !role) {
		return json({ success: false, people: [], message: ADMINS_ONLY }, { status: 403 });
	}
	const list = url.searchParams.get('list');
	const q = (url.searchParams.get('q') ?? '').slice(0, 80);
	let found: Candidate[] = [];
	try {
		found =
			list === 'admins'
				? await listAdmins()
				: list === 'coordinators'
					? await listCoordinators()
					: await searchPeople(q, real.user.strapiJwt ?? '');
	} catch (e) {
		console.warn('[view-as] list failed:', list, e instanceof Error ? e.message : e);
		return json({ success: false, people: [], message: 'הרשימה לא נטענה מהשרת המשותף — נסו שוב בעוד רגע' }, { status: 503 });
	}
	// רק מי שמותר לצפות בשמו (לא את עצמי; אדמין רשת — לא סופר-אדמין; לא חשבון חסום)
	const out = found.filter((c) => mayViewAs(role, real, c.user)).map((c) => c.person);
	const message =
		!out.length && list === 'users' && q.trim().length < 2 ? 'עוד אין מתנדבי TV ברשימה — הקלידו שם, אימייל או טלפון' : undefined;
	return json({ success: true, people: out, ...(message ? { message } : {}) });
};

/**
 * { mode: 'real' } — חזרה לחשבון שלי · { mode: 'guest' } — אורח (רק מוריד הרשאות, מותר לכל אחד)
 * { mode: 'as', userId } — צפייה בשם אדם, למנהלים בלבד (נבדק שוב בכל בקשה ב-hooks.server.ts)
 */
export const POST: RequestHandler = async ({ locals, request, cookies, url }) => {
	let body: { mode?: unknown; userId?: unknown } = {};
	try {
		body = await request.json();
	} catch {
		/* גוף ריק */
	}
	const mode = String(body?.mode ?? '');
	const secure = url.protocol === 'https:';

	if (mode === 'real') {
		setViewAs(cookies, null);
		return json({ success: true });
	}
	if (mode === 'guest') {
		setViewAs(cookies, { guest: true }, secure);
		return json({ success: true });
	}
	if (mode === 'as') {
		const real = await realSession(locals);
		if (!real?.user) return json({ success: false, message: 'צריך להתחבר כדי לצפות בשם מישהו אחר' }, { status: 401 });
		const role = await viewAsRoleOf(real);
		if (!role) return json({ success: false, message: ADMINS_ONLY }, { status: 403 });
		const id = String(body?.userId ?? '').trim();
		const u = await getNetUserById(id).catch(() => undefined);
		if (u === undefined) {
			return json({ success: false, message: 'השרת המשותף לא ענה — נסו שוב בעוד רגע' }, { status: 503 });
		}
		if (!u) {
			return json({ success: false, message: 'המשתמש/ת לא נמצא/ה — אולי החשבון נמחק. פתחו את הרשימה מחדש' }, { status: 404 });
		}
		if (!mayViewAs(role, real, u)) return json({ success: false, message: whyNot(role, real, u) }, { status: 403 });
		setViewAs(cookies, { guest: false, id: String(u.id) }, secure);
		return json({ success: true, name: displayName(u) });
	}
	return json({ success: false, message: 'בחירה לא מוכרת — רעננו את הדף ונסו שוב' }, { status: 400 });
};
