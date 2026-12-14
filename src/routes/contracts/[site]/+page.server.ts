import { error, fail, redirect } from '@sveltejs/kit';
import { getContract, runContractAction, type ContractAction } from '$lib/server/contracts';
import { diffLines, isDraft, type Signatures } from '$lib/contractShared';
import type { Actions, PageServerLoad } from './$types';

// לדפדפן יוצאים רק שם ותאריך של כל חתימה — לא האימייל
const pub = (s: Signatures) => ({
	platform: s.platform ? { name: s.platform.name, at: s.platform.at } : null,
	site: s.site ? { name: s.site.name, at: s.site.at } : null
});

/** דף ההסכם של אתר אחד — לשני הצדדים שלו בלבד (contracts.ts). */
export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const session = await locals.auth();
	if (!session?.user) throw redirect(302, `/login?redirect=${encodeURIComponent(url.pathname)}`);

	let acc;
	try {
		acc = await getContract(session.user.email ?? '', params.site);
	} catch (e) {
		console.error('[contracts] load failed:', e);
		throw error(503, 'אחסון ההסכמים אינו זמין כרגע — נסו שוב בעוד כמה דקות');
	}
	if (!acc) throw error(
		403,
		`ההסכם פתוח רק לשני הצדדים שלו. אתם מחוברים כ-${session.user.email}. קיבלתם קישור לחתימה? בקשו מבעל הרשת להזמין את האימייל הזה להסכם, או התחברו עם האימייל שהוזמן.`
	);

	const { state, party, site } = acc;
	const p = state.proposal;
	return {
		party,
		// רק לבעל הרשת: למי ההסכם פתוח מצד האתר
		signer:
			party === 'platform'
				? { email: site.adminEmail, name: site.adminName, invited: !!state.signer }
				: null,
		site: { id: site.id, name: site.name, adminName: site.adminName, hasAdminEmail: !!site.adminEmail },
		// טיוטה: מנהל האתר עוד לא חתם על כלום, ולכן תיקון של מנהל הפלטפורמה נשמר מיד
		draft: party === 'platform' && isDraft(state),
		current: { n: state.current.n, text: state.current.text, signed: pub(state.current.signed) },
		proposal: p
			? { by: p.by, at: p.at, note: p.note, text: p.text, signed: pub(p.signed), diff: diffLines(state.current.text, p.text) }
			: null,
		history: state.history.map((h) => ({ n: h.n, text: h.text, replacedAt: h.replacedAt }))
	};
};

const act =
	(action: ContractAction): Actions[string] =>
	async ({ locals, request, params }) => {
		const session = await locals.auth();
		if (!session?.user?.email) return fail(401, { error: 'יש להתחבר' });
		const form = await request.formData();
		// בכישלון של הצעה — מחזירים את הטיוטה כדי שלא תלך לאיבוד
		const draft =
			action === 'propose'
				? { text: String(form.get('text') ?? ''), note: String(form.get('note') ?? '') }
				: undefined;
		try {
			const res = await runContractAction(
				{ email: session.user.email, name: session.user.name ?? '' },
				params.site ?? '',
				action,
				form
			);
			if (!res.ok) return fail(res.status, { error: res.message, draft });
		} catch (e) {
			console.error(`[contracts/${action}]`, e);
			return fail(500, { error: 'שגיאת שרת - נסו שוב בעוד רגע', draft });
		}
		return { done: action };
	};

export const actions: Actions = {
	sign: act('sign'),
	propose: act('propose'),
	approve: act('approve'),
	drop: act('drop'),
	signer: act('signer')
};
