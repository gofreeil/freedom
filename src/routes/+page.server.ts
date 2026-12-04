import type { PageServerLoad } from './$types';
import { getFreedomTvLiveStream } from '$lib/server/tvLive';

export const load: PageServerLoad = async () => {
	const liveStream = await getFreedomTvLiveStream();
	return { liveStream };
};
