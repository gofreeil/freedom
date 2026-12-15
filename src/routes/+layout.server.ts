import { isSuperAdmin } from '$lib/server/superAdmin';
import { isNetworkAdmin } from '$lib/server/siteAdmins';
import type { LayoutServerLoad } from './$types';

// חושף את הסשן (אם יש) לכל הדפים — כדי שההאדר יציג מצב מחובר/כפתור התחברות.
// "התחבר כ…" (viewAs.ts) מחליף את הסשן עצמו ב-hooks.server.ts, ולכן כאן רק קוראים אותו.
export const load: LayoutServerLoad = async ({ locals }) => {
	const session = await locals.auth();
	if (!session?.user) return { user: null };

	const email = session.user.email?.trim().toLowerCase();
	const isSuper = isSuperAdmin(email);
	return {
		user: {
			id: session.user.id,
			name: session.user.name ?? '',
			email: session.user.email ?? '',
			// תמונת הפרופיל (Google/Facebook); בלעדיה ההדר מציג את האות הראשונה
			image: session.user.image ?? '',
			isSuperAdmin: isSuper,
			// כפתור "ניהול הרשת" בהדר — לסופר-אדמין ולאדמיני אתרי הרשת בלבד
			canManage: isSuper || (await isNetworkAdmin(email))
		}
	};
};
