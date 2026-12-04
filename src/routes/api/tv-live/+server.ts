import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getFreedomTvLiveStream } from '$lib/server/tvLive';

export const GET: RequestHandler = async () => {
	const live = await getFreedomTvLiveStream();
	return json(
		{ live },
		{
			headers: {
				'Cache-Control': 'no-store'
			}
		}
	);
};
