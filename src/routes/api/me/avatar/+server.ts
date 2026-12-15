import type { RequestHandler } from './$types';
import { myAvatarResponse } from '$lib/server/userAvatar';
import { sessionStrapiMe } from '$lib/server/viewAsToken';

/**
 * GET /api/me/avatar — תמונת פרופיל שהועלתה ידנית של המשתמש המחובר (ראה userAvatar.ts).
 * "צפה כגולש מחובר" (viewAs.ts) — התמונה של החשבון "גולש לדוגמה", לא של המנהל/ת.
 */
export const GET: RequestHandler = async ({ locals }) => {
	const me = await sessionStrapiMe(await locals.auth());
	return myAvatarResponse(me?.avatar_url);
};
