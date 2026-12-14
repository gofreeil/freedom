// ============================================================
// teamRoom.ts — "צ'אט ההנהלה": חדר סגור באתר הטלוויזיה (tv.gofreeil.com), לשיח מקצועי של ההנהלה.
//
// אין בטלוויזיה רשימת חברים: כאן, אחרי שבדקנו שהצופה סופר-אדמין או אדמין באתר ברשת, חותמים טוקן
// קצר-מועד (Ed25519) עם האימייל, והטלוויזיה (YotzimLeherut / YlTeamRoom.php) בודקת רק את החתימה.
// אין מפתח להגדיר: הזרע נגזר מ-AUTH_SECRET, והטלוויזיה מושכת את המפתח הציבורי מ-/api/tv-team-room-key.
// ============================================================

import { createHmac, createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { env } from '$env/dynamic/private';

const TV_ROOM_URL = 'https://tv.gofreeil.com/plugin/YotzimLeherut/room.php';
const AUDIENCE = 'tv-team';
const SIGN_PREFIX = 'tv-team-room-v1\n';
const TOKEN_TTL_SECONDS = 600;
// עטיפת PKCS8 קבועה של מפתח Ed25519 גולמי (32 בתים)
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

function privateKey(): KeyObject | null {
	const secret = env.AUTH_SECRET ?? '';
	if (!secret) return null;
	const seed = createHmac('sha256', secret).update('tv-team-room-key-v1').digest();
	return createPrivateKey({ key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]), format: 'der', type: 'pkcs8' });
}

/** המפתח הציבורי (base64 של 32 בתים), או null כשאין AUTH_SECRET */
export function teamRoomPublicKey(): string | null {
	const key = privateKey();
	if (!key) return null;
	return createPublicKey(key.export({ format: 'pem', type: 'pkcs8' })).export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
}

/** כתובת החדר עם טוקן טרי, או null כשאין AUTH_SECRET / אין אימייל */
export function teamRoomUrl(email: string, nowMs = Date.now()): string | null {
	const key = privateKey();
	const mail = email.trim();
	if (!key || !mail) return null;

	const iat = Math.floor(nowMs / 1000);
	const head = b64url(JSON.stringify({ aud: AUDIENCE, email: mail, iat, exp: iat + TOKEN_TTL_SECONDS }));
	const sig = sign(null, Buffer.from(SIGN_PREFIX + head), key);

	return `${TV_ROOM_URL}?${new URLSearchParams({
		city: 'ארצי',
		neighborhood: 'הנהלת יוצאים לחירות',
		lang: 'he',
		token: `${head}.${b64url(sig)}`
	})}`;
}
