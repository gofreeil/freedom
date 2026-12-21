// /reporters — "כתבי שטח": אותה רשימה כמו בחירותTV (tv.gofreeil.com/plugin/BasicEdit/field-reporters.php).
// המקור היחיד: הפיד של TV (מנהל ממנה כתב שם, ב-/users ← "כתב"). כאן רק מציגים.
import type { PageServerLoad } from './$types';

export interface FieldReporter {
	id: number;
	name: string;
	title: string;
	phone: string;
	city: string;
	topic: string;
	email: string;
	photo: string;
	channel: string;
	chat: string;
	whatsapp: string;
}

const FEED = 'https://tv.gofreeil.com/plugin/BasicEdit/reporters-feed.php';

export const load: PageServerLoad = async ({ fetch, setHeaders }) => {
	setHeaders({ 'cache-control': 'public, max-age=60' });
	try {
		const res = await fetch(FEED, { signal: AbortSignal.timeout(4000) });
		const data = await res.json();
		if (!res.ok || data?.error) throw new Error(`feed ${res.status}`);
		return { reporters: (data.reporters ?? []) as FieldReporter[], failed: false };
	} catch (e) {
		console.error('[reporters] TV feed failed', e);
		return { reporters: [] as FieldReporter[], failed: true };
	}
};
