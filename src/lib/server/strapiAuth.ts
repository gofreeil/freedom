import { createHash } from 'crypto';

// ה-Strapi המשותף של יוצאים לחירות — רשימת המשתמשים המאוחדת לכל האתרים.
export const STRAPI_URL = 'https://api.gofreeil.com';

export interface StrapiUser {
	id: number;
	username: string;
	email: string;
	// שדות שם אפשריים — רק אם ה-Strapi המשותף שומר שם אמיתי (לא מובטחים)
	name?: string;
	displayName?: string;
	firstname?: string;
	lastname?: string;
	/** הכינוי: השם שמוצג לאחרים בכל אתרי הרשת (נערך בפרופיל) */
	nickname?: string | null;
	/** תמונת הפרופיל: קישור (Google/Facebook) או data:image שהועלה ידנית בקהילה */
	avatar_url?: string | null;
}

/**
 * האם המחרוזת היא מזהה־מכונה של ספק OAuth (google_1164…, facebook_123…) ולא שם אמיתי.
 * ה-Strapi המשותף יוצר למשתמשי OAuth username בצורת "<provider>_<id>" — אסור להציג אותו.
 */
export function isMachineUsername(name: string): boolean {
	return /^[a-z][a-z0-9]*[_-]\d{5,}$/i.test(name.trim());
}

/** בוחר את השם האמיתי הטוב ביותר שקיים על רשומת ה-Strapi (username כברירת מחדל) */
export function bestStrapiName(u: Partial<StrapiUser>): string {
	const full = [u.firstname, u.lastname].filter(Boolean).join(' ').trim();
	return (u.name || u.displayName || full || u.username || '').trim();
}

/**
 * שם תצוגה ידידותי: שם אמיתי אם קיים; אחרת נגזר מהאימייל (החלק שלפני ה-@).
 * לעולם לא מחזיר מזהה־מכונה כמו google_1164… .
 */
export function friendlyName(rawName: string | null | undefined, email: string | null | undefined): string {
	const name = (rawName ?? '').trim();
	if (name && !name.includes('@') && !isMachineUsername(name)) return name;
	const local = (email ?? '').split('@')[0] ?? '';
	if (!local) return '';
	return local
		.split(/[._-]+/)
		.filter(Boolean)
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(' ');
}

/** מפענח מקומית (בלי רשת) את שדה ה-exp מ-JWT של Strapi. null אם לא ניתן לפענוח. */
export function jwtExpSeconds(jwt: unknown): number | null {
	if (typeof jwt !== 'string') return null;
	try {
		const part = jwt.split('.')[1];
		if (!part) return null;
		const json = Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
		const payload = JSON.parse(json);
		return typeof payload?.exp === 'number' ? payload.exp : null;
	} catch {
		return null;
	}
}

/** קריאת ערך עוגייה מתוך כותרת Cookie גולמית */
export function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
	if (!cookieHeader) return null;
	for (const part of cookieHeader.split(';')) {
		const idx = part.indexOf('=');
		if (idx === -1) continue;
		if (part.slice(0, idx).trim() === name) {
			return decodeURIComponent(part.slice(idx + 1).trim());
		}
	}
	return null;
}

/**
 * כשל HTTP מול ה-Strapi המשותף, עם הסטטוס — כדי להבדיל "פרטים שגויים" (4xx) מ"השרת
 * לא עונה" (5xx / רשת), ולא להציג למשתמש "אימייל או סיסמה שגויים" כשהתקלה אצלנו.
 */
export class StrapiHttpError extends Error {
	constructor(
		message: string,
		public status: number,
		/** גוף התשובה (חתוך) — ליומן בלבד, לא למשתמש */
		public body = ''
	) {
		super(message);
	}
}

/** לוגין מול ה-Strapi המשותף */
export async function strapiLogin(identifier: string, password: string): Promise<{ jwt: string; user: StrapiUser }> {
	const res = await fetch(STRAPI_URL + '/api/auth/local', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ identifier, password }),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new StrapiHttpError('login failed', res.status, (await res.text().catch(() => '')).slice(0, 300));
	return res.json();
}

/** הרשמה ל-Strapi המשותף */
export async function strapiRegister(username: string, email: string, password: string): Promise<{ jwt: string; user: StrapiUser }> {
	const res = await fetch(STRAPI_URL + '/api/auth/local/register', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ username, email, password }),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) {
		const text = (await res.text().catch(() => '')).slice(0, 300);
		throw new StrapiHttpError('register failed: ' + text, res.status, text);
	}
	return res.json();
}

/**
 * "/users/me" עם הסטטוס: user=null ו-status 401/403 = ה-Strapi דחה את הטוקן; 0 = רשת/timeout;
 * 5xx = תקלה זמנית אצלו. ככה המתקשר יודע אם לרפא את הטוקן (healStrapiJwt) או לנסות שוב.
 */
export async function getStrapiMeResult(jwt: string): Promise<{ user: StrapiUser | null; status: number }> {
	if (!jwt) return { user: null, status: 0 };
	try {
		const res = await fetch(STRAPI_URL + '/api/users/me', {
			headers: { Authorization: `Bearer ${jwt}` },
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return { user: null, status: res.status };
		return { user: (await res.json()) as StrapiUser, status: res.status };
	} catch {
		return { user: null, status: 0 };
	}
}

/** אימות JWT מול ה-Strapi המשותף (משמש את כניסת ה-SSO) */
export async function getStrapiMe(jwt: string): Promise<StrapiUser | null> {
	return (await getStrapiMeResult(jwt)).user;
}

// ============================================================
// ריפוי טוקן: הסשן יכול להחזיק JWT שה-exp שלו עדיין בתוקף אבל ה-Strapi דוחה אותו (401/403), או
// סשן בלי JWT בכלל. ה-jwt callback (auth.ts) מרענן רק לפי exp, ולכן בלי זה המשתמש נתקע: "לא
// הצלחנו לקרוא את החשבון" בפרופיל, "חסר אישור" בלוח הצוות, וכן הלאה — עד שיתנתק ויתחבר.
// כאן: מסמנים טוקן שנדחה, מנפיקים טוקן חדש מהבאקאנד (לפי האימייל המאומת שבסשן), וה-jwt callback
// מחליף אותו בסשן ובעוגייה המשותפת בבקשה הבאה. בזיכרון השרת בלבד, לעולם לא ליומן.
// ============================================================
const JWT_REJECT_TTL_MS = 6 * 60 * 60 * 1000;
const HEALED_TTL_MS = 10 * 60 * 1000;
const HEAL_RETRY_MS = 60 * 1000;
const rejectedJwts = new Map<string, number>();
const healedJwts = new Map<string, { jwt: string; at: number }>();
const healFailedAt = new Map<string, number>();

/** מפתח קצר לטוקן (סוף החתימה) — לא שומרים את הטוקן עצמו ברשימת הנדחים */
const jwtKey = (jwt: string) => jwt.slice(-40);
const emailKey = (email: string) => email.trim().toLowerCase();

function capped<K, V>(m: Map<K, V>) {
	if (m.size > 500) m.delete(m.keys().next().value as K);
}

/** ה-Strapi דחה את הטוקן (401/403) — לא להשתמש בו שוב */
export function markStrapiJwtRejected(jwt: string | null | undefined): void {
	if (!jwt) return;
	rejectedJwts.set(jwtKey(jwt), Date.now());
	capped(rejectedJwts);
}

export function isStrapiJwtRejected(jwt: unknown): boolean {
	if (typeof jwt !== 'string' || !jwt) return false;
	const at = rejectedJwts.get(jwtKey(jwt));
	if (!at) return false;
	if (Date.now() - at > JWT_REJECT_TTL_MS) {
		rejectedJwts.delete(jwtKey(jwt));
		return false;
	}
	return true;
}

/** טוקן שהונפק כאן הרגע במקום טוקן שנדחה / חסר (ל-jwt callback, כדי שיחליף אותו בסשן) */
export function healedStrapiJwtFor(email: unknown): string | null {
	if (typeof email !== 'string' || !email) return null;
	const h = healedJwts.get(emailKey(email));
	if (!h || Date.now() - h.at > HEALED_TTL_MS || isStrapiJwtRejected(h.jwt)) return null;
	return h.jwt;
}

/**
 * טוקן חדש למשתמש שהטוקן שלו חסר או נדחה. badJwt (אם יש) מסומן כנדחה. null = לא הונפק (אין
 * STRAPI_TOKEN / הבאקאנד לא ענה) — ואז לא מנסים שוב לפני דקה.
 */
export async function healStrapiJwt(email: string | null | undefined, badJwt?: string | null): Promise<string | null> {
	if (badJwt) markStrapiJwtRejected(badJwt);
	if (!email) return null;
	const key = emailKey(email);
	const ready = healedStrapiJwtFor(key);
	if (ready && ready !== badJwt) return ready;
	if (Date.now() - (healFailedAt.get(key) ?? 0) < HEAL_RETRY_MS) return null;
	const fresh = await issueSsoJwtViaBackend(key);
	if (!fresh) {
		healFailedAt.set(key, Date.now());
		capped(healFailedAt);
		console.warn('[strapi-jwt] heal failed: backend did not issue a token');
		return null;
	}
	healFailedAt.delete(key);
	healedJwts.set(key, { jwt: fresh, at: Date.now() });
	capped(healedJwts);
	console.info('[strapi-jwt] healed session token', badJwt ? '(was rejected)' : '(was missing)');
	return fresh;
}

// טוקן שרת מול ה-Strapi המשותף (Full Access). סוד — נקרא מ-env בלבד, לעולם לא
// נכתב בקוד/גיט ולעולם לא מגיע לדפדפן. בלעדיו מסלול ההנפקה מהבאקאנד כבוי בשקט.
const STRAPI_TOKEN = process.env.STRAPI_TOKEN ?? '';

/**
 * הנפקת JWT ישירות מהבאקאנד (POST /api/sso/issue-jwt, מאומת ב-STRAPI_TOKEN) —
 * עבור משתמש קיים שאין לו סיסמה דטרמיניסטית תואמת (OAuth/מיזוג/חשבון ישן).
 * זו הדרך היחידה שעובדת למשתמשים כאלה: איפוס-סיסמה דרך REST ב-Strapi 5 מחזיר
 * 200 אך login עוקב נכשל 400. מחזיר null אם אין STRAPI_TOKEN / הנתיב לא פרוס / כשל.
 */
let warnedNoStrapiToken = false;

export async function issueSsoJwtViaBackend(email: string): Promise<string | null> {
	if (!STRAPI_TOKEN) {
		// אזהרה חד-פעמית ולא שקט: בלי הטוקן, רענון JWT למשתמשים קיימים (OAuth/מיזוג)
		// ייכשל תמיד — והעוגייה המשותפת תישאר בלי טוקן חי.
		if (!warnedNoStrapiToken) {
			warnedNoStrapiToken = true;
			console.warn('[strapiAuth] STRAPI_TOKEN לא מוגדר בסביבה — הנפקת JWT מהבאקאנד כבויה, רענון טוקנים למשתמשים קיימים ייכשל');
		}
		return null;
	}
	try {
		const res = await fetch(STRAPI_URL + '/api/sso/issue-jwt', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${STRAPI_TOKEN}`
			},
			body: JSON.stringify({ email }),
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return null;
		const data = (await res.json()) as { jwt?: string };
		return data?.jwt ?? null;
	} catch {
		return null;
	}
}

/**
 * בסוף הרשמה/כניסה עם Google או Facebook: שומר את התמונה והשם על רשומת המשתמש המשותפת,
 * כדי שיוצגו בכל אתרי הרשת (וגם בחירות TV) במקום האות הראשונה של השם.
 * הבאקאנד ממלא רק שדות ריקים; כשל לא מעכב את הכניסה.
 */
export async function saveOAuthProfile(jwt: string, avatarUrl?: string | null, name?: string | null): Promise<void> {
	if (!jwt || (!avatarUrl && !name)) return;
	try {
		await fetch(STRAPI_URL + '/api/external-sso/my-profile', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
			body: JSON.stringify({ avatarUrl: avatarUrl ?? '', name: name ?? '' }),
			signal: AbortSignal.timeout(4_000)
		});
	} catch {
		/* ננסה שוב בכניסה הבאה */
	}
}

/**
 * מחזיר JWT של ה-Strapi המשותף למשתמש ברשימה המאוחדת, בלי סיסמה שהמשתמש מקליד.
 * שלושה מסלולים, מהזול ליקר (אותו דפוס כמו באתר הקהילה):
 *   1. login עם seed דטרמיניסטי — עובד אם החשבון נוצר תחת אותו stableId.
 *   2. register — עובד אם האימייל עדיין לא קיים ב-Strapi.
 *   3. הנפקה ישירה מהבאקאנד — משתמש קיים בלי סיסמה תואמת (דורש STRAPI_TOKEN).
 */
export async function getOrCreateStrapiJwt(email: string | null | undefined, stableId: string, secret: string): Promise<string | null> {
	if (!email) return null;
	const password = createHash('sha256').update(stableId + secret).digest('hex').slice(0, 32);
	const username = (email.split('@')[0] || stableId).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 24) + '_' + stableId.slice(-4);
	try {
		const { jwt } = await strapiLogin(email, password);
		return jwt;
	} catch {
		try {
			const { jwt } = await strapiRegister(username, email, password);
			return jwt;
		} catch {
			return issueSsoJwtViaBackend(email);
		}
	}
}

export type NicknameResult =
	| { ok: true; nickname: string; truncated: boolean }
	| { ok: false; status: number; reason: string };

/** שמירת הכינוי של המשתמש המחובר בשרת המשותף (רק השדה הזה). 5xx מקבל ניסיון חוזר אחד. */
export async function saveNickname(jwt: string, nickname: string): Promise<NicknameResult> {
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const res = await fetch(STRAPI_URL + '/api/external-sso/my-nickname', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt}` },
				body: JSON.stringify({ nickname }),
				signal: AbortSignal.timeout(10_000)
			});
			const body = (await res.json().catch(() => ({}))) as { nickname?: string; truncated?: boolean; reason?: string };
			if (res.ok) return { ok: true, nickname: body.nickname ?? '', truncated: !!body.truncated };
			console.warn('[nickname] save failed', res.status, body.reason ?? '', 'sent length:', nickname.length);
			if (res.status < 500 || attempt === 1) return { ok: false, status: res.status, reason: body.reason ?? '' };
		} catch (e) {
			console.warn('[nickname] save error', e instanceof Error ? e.message : e, 'sent length:', nickname.length);
			if (attempt === 1) return { ok: false, status: 0, reason: 'network' };
		}
		await new Promise((r) => setTimeout(r, 1500));
	}
	return { ok: false, status: 0, reason: 'network' };
}
