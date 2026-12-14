import { json } from '@sveltejs/kit';
import { teamRoomPublicKey } from '$lib/server/teamRoom';
import type { RequestHandler } from './$types';

// המפתח הציבורי של צ'אט ההנהלה. ציבורי מטבעו; הטלוויזיה מושכת אותו כדי לבדוק חתימות.
export const GET: RequestHandler = () => {
	const publicKey = teamRoomPublicKey();
	return publicKey ? json({ publicKey }) : json({ error: 'not configured' }, { status: 503 });
};
