import { error, redirect } from '@sveltejs/kit';
import { listContractsFor } from '$lib/server/contracts';
import { isSuperAdmin } from '$lib/server/superAdmin';
import type { PageServerLoad } from './$types';

/**
 * מרכז ההסכמים: סופר-אדמין רואה את ההסכמים של כל אתרי הרשת; מנהל אתר — את שלו
 * (ואם יש לו הסכם אחד, נכנס אליו ישר).
 */
export const load: PageServerLoad = async ({ locals, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const session = await locals.auth();
	if (!session?.user) throw redirect(302, '/login?redirect=/contracts');
	const email = session.user.email ?? '';

	let rows;
	try {
		rows = await listContractsFor(email);
	} catch (e) {
		console.error('[contracts] list failed:', e);
		throw error(503, 'אחסון ההסכמים אינו זמין כרגע — נסו שוב בעוד כמה דקות');
	}
	if (!rows.length) throw error(403, 'הדף הזה פתוח לצדדים להסכמים בלבד');
	if (rows.length === 1 && !isSuperAdmin(email)) throw redirect(302, `/contracts/${rows[0].site.id}`);

	return {
		rows: rows.map((r) => ({
			id: r.site.id,
			name: r.site.name,
			adminName: r.site.adminName,
			status: r.status,
			version: r.version
		}))
	};
};
