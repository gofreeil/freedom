import type { PageServerLoad } from './$types';
import { getFreedomTvLiveStream } from '$lib/server/tvLive';

export const load: PageServerLoad = async () => {
	// לא מחכים לשרת הטלוויזיה יותר מרגע: הדף (onMount) שואל שוב ומחליף לשידור החי אם יש
	const liveStream = await Promise.race([
		getFreedomTvLiveStream(),
		new Promise<null>((resolve) => setTimeout(resolve, 200, null))
	]);
	return { liveStream };
};
