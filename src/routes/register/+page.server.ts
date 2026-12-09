import { redirect, fail } from '@sveltejs/kit';
import { StrapiHttpError, strapiRegister, saveOAuthProfile } from '$lib/server/strapiAuth';
import { logAuthFailure, strapiMessage } from '$lib/server/authLog';
import type { PageServerLoad, Actions } from './$types';
import { oauthEnabled } from '../../auth';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_MAX = 60;

export const load: PageServerLoad = async ({ locals, url }) => {
	const session = await locals.auth();
	const redirectTo = url.searchParams.get('redirect') ?? '/';
	if (session?.user) throw redirect(302, redirectTo);
	// כפתור Google/Facebook מוצג רק אם הספק באמת מוגדר (מפתחות ב-env)
	return { redirectTo, oauth: oauthEnabled };
};

export const actions: Actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim().slice(0, NAME_MAX);
		const email = String(form.get('email') ?? '').trim().toLowerCase();
		const password = String(form.get('password') ?? '');

		// השם והאימייל חוזרים לטופס בכל כישלון — לא מבקשים להקליד מחדש (הסיסמה נשארת בדפדפן)
		const keep = { name, email };
		if (!email || !password) return fail(400, { kind: 'missing', error: 'יש למלא אימייל וסיסמה.', ...keep });
		if (!EMAIL_RE.test(email)) {
			return fail(400, {
				kind: 'email',
				error: 'כתובת האימייל לא נראית תקינה. בדקו שהקלדתם אותה נכון, למשל name@gmail.com.',
				...keep
			});
		}
		if (password.length < 6) {
			return fail(400, { kind: 'password', error: 'הסיסמה צריכה להכיל לפחות 6 תווים.', ...keep });
		}

		// ה-username ב-Strapi חייב להיות ייחודי: שם מלא נפוץ ("דני כהן") או חלק מקומי של אימייל ("info")
		// כבר תפוסים, וזה נראה כמו "האימייל כבר קיים" — למרות שהאימייל חדש. במקרה כזה מנסים שוב
		// עם האימייל עצמו כ-username (ייחודי מעצם הגדרתו; friendlyName מציג ממנו שם יפה).
		const base = name || email.split('@')[0];
		const usernames = base === email ? [email] : [base, email];
		let lastErr: unknown = null;
		let usedUsername = '';
		let created: Awaited<ReturnType<typeof strapiRegister>> | null = null;
		for (const username of usernames) {
			try {
				created = await strapiRegister(username, email, password);
				usedUsername = username;
				break;
			} catch (err) {
				lastErr = err;
				const body = err instanceof StrapiHttpError ? err.body : '';
				const usernameProblem =
					err instanceof StrapiHttpError && err.status === 400 && (/taken/i.test(body) || /username/i.test(body));
				if (!usernameProblem) break;
			}
		}

		if (created) {
			if (usedUsername === email && name) {
				// השם שהוקלד לא נכנס כ-username — שומרים אותו על הרשומה (best-effort), שיוצג במקום חלק האימייל
				console.warn('[auth] register: username taken, registered with email as username');
				await saveOAuthProfile(created.jwt, null, name);
			}
			// הצלחה — הלקוח יבצע signIn('credentials') עם אותם פרטים
			return { success: true };
		}

		const status = lastErr instanceof StrapiHttpError ? lastErr.status : 0;
		const body = lastErr instanceof StrapiHttpError ? lastErr.body : '';
		logAuthFailure('register failed', {
			status,
			reason: lastErr instanceof StrapiHttpError ? strapiMessage(body) : String((lastErr as Error)?.name ?? lastErr),
			nameLen: name.length,
			emailLen: email.length,
			passwordLen: password.length
		});

		if (status === 400 && /taken/i.test(body)) {
			return fail(409, {
				kind: 'exists',
				error: 'האימייל הזה כבר רשום אצלנו. היכנסו עם הסיסמה שלכם, ואם שכחתם אפשר לבחור סיסמה חדשה.',
				...keep
			});
		}
		if (status === 400 && /password/i.test(body)) {
			return fail(400, {
				kind: 'password',
				error: 'הסיסמה לא התקבלה (קצרה או ארוכה מדי). נסו סיסמה אחרת של 6 עד 60 תווים.',
				...keep
			});
		}
		if (status === 400 && /email/i.test(body)) {
			return fail(400, {
				kind: 'email',
				error: 'כתובת האימייל לא התקבלה. בדקו שהקלדתם אותה נכון, למשל name@gmail.com.',
				...keep
			});
		}
		// רשת / 5xx / 429 / שגיאה לא מוכרת — תקלה אצלנו. הנתונים נשמרים בטופס, אפשר ללחוץ שוב.
		return fail(503, {
			kind: 'server',
			error: 'ההרשמה לא הושלמה בגלל תקלה זמנית אצלנו, לא בגללכם. מה שמילאתם נשמר — לחצו שוב על "הרשמה" בעוד רגע.',
			...keep
		});
	}
};
