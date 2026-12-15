import { fail, redirect } from '@sveltejs/kit';
import { healStrapiJwt, saveNickname } from '$lib/server/strapiAuth';
import { sessionReadJwt, sessionStrapiMe } from '$lib/server/viewAsToken';
import { actions as adminActions } from '../admin/+page.server';
import { isSuperAdmin } from '$lib/server/superAdmin';
import { isNetworkAdmin, getSiteAdmins, type SiteAdminsMap, buildManagedSiteRows } from '$lib/server/siteAdmins';
import { canVoteBudget } from '$lib/server/budgetAccess';
import { CLUB_BUSINESS_TRACK, CLUB_INTRO, CLUB_MOTTO, CLUB_PRICE, CLUB_SECTIONS, CLUB_TOTAL_SAVING } from '$lib/server/clubBenefits';
import { hasContracts } from '$lib/server/contracts';
import type { Actions, PageServerLoad } from './$types';

function siteRows(admins: SiteAdminsMap) {
	return buildManagedSiteRows(admins);
}

export const load: PageServerLoad = async ({ locals }) => {
	const session = await locals.auth();
	if (!session?.user) throw redirect(302, '/login?redirect=/profile');

	const email = session.user.email ?? '';
	const isSuper = isSuperAdmin(email);
	const canManage = isSuper || (await isNetworkAdmin(email));
	// הכינוי מהחשבון המשותף; null = לא הצלחנו לקרוא (השדה מוצג עם הסבר)
	const me = await sessionStrapiMe(session);

	let panel: Promise<{ order: string[]; sites: ReturnType<typeof siteRows>; error: string }> | null = null;
	if (isSuper) {
		const jwt = await sessionReadJwt(session);
		if (jwt) {
			panel = getSiteAdmins(jwt).then(
				({ admins, order }) => ({
					order,
					sites: siteRows(admins),
					error: ''
				}),
				(e) => {
					console.error('site-admins load failed:', e);
					return {
						order: [] as string[],
						sites: siteRows({}),
						error: 'שגיאה בטעינת נתוני האדמינים מהשרת המשותף — נסו לרענן'
					};
				}
			);
		}
	}

	return {
		user: {
			name: session.user.name ?? '',
			email,
			image: session.user.image ?? '',
			isSuperAdmin: isSuper,
			canManage,
			nickname: me ? (me.nickname ?? '') : null
		},
		club: {
			price: CLUB_PRICE,
			intro: CLUB_INTRO,
			motto: CLUB_MOTTO,
			sections: CLUB_SECTIONS,
			businessTrack: CLUB_BUSINESS_TRACK,
			totalSaving: CLUB_TOTAL_SAVING
		},
		canVote: isSuper || (await canVoteBudget(email)),
		// 📜 הסכמי אתרי הרשת (/contracts) — לצדדים להסכם בלבד
		hasContracts: canManage && (await hasContracts(email)),
		tvGuest: !canManage,
		panel
	};
};

const NICK_REASONS: Record<string, string> = {
	email: 'הכינוי מוצג לכולם, ולכן אי אפשר לכתוב בו כתובת אימייל. כתבו שם או כינוי.',
	phone: 'הכינוי מוצג לכולם, ולכן אי אפשר לכתוב בו מספר טלפון. כתבו שם או כינוי.'
};

export const actions: Actions = {
	...adminActions,
	/** הכינוי: השם שמוצג לאחרים בכל אתרי הרשת. נשמר בחשבון המשותף. */
	nickname: async ({ request, locals }) => {
		const session = await locals.auth();
		const value = String((await request.formData()).get('nickname') ?? '');
		// טוקן חסר / שה-Strapi כבר דחה מתרפא כאן (sessionReadJwt), ו-401/403 בשמירה מקבל טוקן חדש
		// וניסיון נוסף — כדי שאף אחד לא יצטרך להתנתק ולהתחבר רק כדי לשמור כינוי
		const jwt = session?.user ? await sessionReadJwt(session) : '';
		if (!session?.user || !jwt) {
			console.warn('[nickname] no shared-account token for session', session?.user ? '(signed in)' : '(signed out)');
			return fail(401, { nickError: 'פג תוקף ההתחברות. התנתקו והתחברו שוב, ואז שמרו את הכינוי.', nickValue: value });
		}
		let r = await saveNickname(jwt, value);
		if (!r.ok && (r.status === 401 || r.status === 403)) {
			const fresh = await healStrapiJwt(session.user.email, jwt);
			if (fresh) r = await saveNickname(fresh, value);
		}
		if (r.ok) return { nickSaved: r.nickname, nickTruncated: r.truncated };
		const msg =
			NICK_REASONS[r.reason] ??
			(r.status === 401 || r.status === 403
				? 'פג תוקף ההתחברות. התנתקו והתחברו שוב, ואז שמרו את הכינוי.'
				: 'השרת לא הצליח לשמור כרגע (תקלה זמנית). נסו שוב בעוד רגע.');
		return fail(r.status === 400 ? 400 : 502, { nickError: msg, nickValue: value });
	}
};
