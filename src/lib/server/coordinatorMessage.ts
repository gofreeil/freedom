// ============================================================
// coordinatorMessage.ts — "השאירו הודעה" לרכז של אתר ברשת (מרשימת צוות הרכזים).
//
// ההודעה נכתבת לתיבה האישית של הרכז בקהילה בשכונה — item מסוג message ב-Strapi
// המשותף, עם user_id = ה-external_id של הרכז (בדיוק כמו כל הודעה בקהילה) —
// ומיד אחריה יוצא SMS לנייד שלו עם קישור ישיר לתיבה.
//
// SMS: ה-lifecycle של items בבאקאנד כבר שולח SMS לנמען שהוא מנהל/רכז שכונה
// (utils/adminSms.ts). כדי שהרכז לא יקבל שני SMS על אותה הודעה, שולחים כאן
// רק כשהבאקאנד לא ישלח — אותה בדיקת תפקיד והעדפות, בשכפול מינימלי.
//
// בלי קישור בגוף ההודעה: ה-SMS של הבאקאנד לוקח את הקישור האחרון שבטקסט, ובלעדיו
// הוא מפנה לתיבה (/messages) — בדיוק היעד הרצוי.
//
// הכל בטוקן השרת (STRAPI_TOKEN) — לעולם לא מגיע לדפדפן.
// ============================================================
import { STRAPI_URL } from '$lib/server/strapiAuth';
import { getPublicSiteAdmins } from '$lib/server/siteAdmins';
import { getSite } from '$lib/sitesData';
import { clip } from '$lib/forms';

const STRAPI_TOKEN = process.env.STRAPI_TOKEN ?? '';
const COMMUNITY_URL = 'https://community.gofreeil.com';
export const INBOX_LINK = `${COMMUNITY_URL}/messages`;

export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;

export class ContactError extends Error {
	constructor(
		message: string,
		public status = 400
	) {
		super(message);
	}
}

export interface StrapiUserRow {
	id: number;
	email?: string | null;
	phone?: string | null;
	external_id?: string | null;
	app_role?: string | null;
	blocked?: boolean | null;
	coordinator_of?: unknown;
	sms_prefs?: unknown;
}

export function headers() {
	return { 'Content-Type': 'application/json', Authorization: `Bearer ${STRAPI_TOKEN}` };
}

/**
 * כתיבת item לתיבה. כשל רשת / timeout / 5xx של המאגר → ניסיון חוזר אחד אחרי 1.5 שניות
 * (4xx = הבעיה בנתונים עצמם, ניסיון חוזר לא יעזור). כל כשל נרשם ליומן עם סיכום מה נשלח
 * (אורכי שדות ומזהה אתר — בלי תוכן אישי) ועם תשובת המאגר, כדי שאפשר יהיה לראות מה נשבר:
 * שדה string ארוך מ-255 הוא 500 גנרי, ובלי הסיכום אי אפשר לדעת איזה.
 * מחזיר true אם ה-item נכתב.
 */
export async function postItem(tag: string, data: Record<string, unknown>): Promise<boolean> {
	const summary = {
		siteId: (data.extra_fields as { site_id?: string } | undefined)?.site_id,
		labelLen: String(data.label ?? '').length,
		descriptionLen: String(data.description ?? '').length,
		contactLen: String(data.contact ?? '').length
	};
	for (let attempt = 1; attempt <= 2; attempt++) {
		let status = 0;
		let detail = '';
		try {
			const res = await fetch(`${STRAPI_URL}/api/items`, {
				method: 'POST',
				headers: headers(),
				body: JSON.stringify({ data }),
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) return true;
			status = res.status;
			detail = (await res.text().catch(() => '')).slice(0, 300);
		} catch (e) {
			detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
		}
		console.error(`[${tag}] item create failed`, JSON.stringify({ attempt, status, ...summary, detail }));
		if (status >= 400 && status < 500) return false;
		if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
	}
	return false;
}

/** משתמש ה-Strapi של הרכז לפי האימייל שלו */
export async function findUserByEmail(email: string): Promise<StrapiUserRow | null> {
	const q = new URLSearchParams({ 'filters[email][$eqi]': email, 'pagination[limit]': '1' });
	const res = await fetch(`${STRAPI_URL}/api/users?${q}`, {
		headers: headers(),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new Error(`users lookup ${res.status}`);
	const rows = (await res.json()) as StrapiUserRow[];
	return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

/**
 * האם ה-lifecycle של items בבאקאנד ישלח לנמען הזה SMS בעצמו.
 * משקף את notifyAdminBySms: super_admin או כל תפקיד *_admin (אדמין של כל אתר
 * ברשת) או רכז שכונה, לא חסום, והעדפות ה-SMS לא מכבות את קבוצת "other"
 * (שאליה נופל הסוג שלנו, network_contact — שנחשב שם "חשוב" לשני התפקידים).
 */
export function backendWillSms(u: StrapiUserRow): boolean {
	if (u.blocked) return false;
	const role = String(u.app_role ?? '');
	const privileged =
		role === 'super_admin' ||
		/^[a-z0-9]+(?:_[a-z0-9]+)*_admin$/.test(role) ||
		(Array.isArray(u.coordinator_of) && u.coordinator_of.length > 0);
	if (!privileged) return false;
	const p = u.sms_prefs as { enabled?: unknown; groups?: unknown } | null;
	if (!p || typeof p !== 'object') return true;
	if (p.enabled === false) return false;
	return !Array.isArray(p.groups) || p.groups.map(String).includes('other');
}

export async function sendSms(phone: string, message: string, jwt?: string, inbox = true): Promise<void> {
	const token = STRAPI_TOKEN || jwt || '';
	const res = await fetch(`${STRAPI_URL}/api/admin/sms/send`, {
		method: 'POST',
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json'
		},
		// inbox: שתי ההודעות שנשלחות מכאן כבר נכתבו לתיבה, ומי שיש לו אפליקציה מקבל משם התראה במקום SMS
		body: JSON.stringify({ message, recipients: [{ phone }], inbox }),
		signal: AbortSignal.timeout(20_000)
	});
	if (!res.ok) throw new Error(`sms send ${res.status}`);
	const json = (await res.json()) as { results?: { ok: boolean; error?: string }[] };
	const r = json.results?.[0];
	if (!r?.ok) throw new Error(`sms failed: ${r?.error ?? 'unknown'}`);
}

// ריסון נגד הצפה (זיכרון-תהליך; רשת ביטחון, לא חשבונאות): עד 5 הודעות לשולח בשעה
const HOUR_MS = 60 * 60_000;
const PER_SENDER_PER_HOUR = 5;
const sentBySender = new Map<string, number[]>();

function reserve(senderKey: string): boolean {
	const now = Date.now();
	const mine = (sentBySender.get(senderKey) ?? []).filter((t) => now - t < HOUR_MS);
	if (mine.length >= PER_SENDER_PER_HOUR) return false;
	mine.push(now);
	sentBySender.set(senderKey, mine);
	return true;
}

/**
 * שליחת הודעה לרכז של אתר. זורק ContactError עם הודעה ידידותית כשאי אפשר.
 */
export async function sendCoordinatorMessage(input: {
	siteId: string;
	text: string;
	from: { name: string; email: string };
}): Promise<void> {
	if (!STRAPI_TOKEN) throw new ContactError('שליחת הודעות אינה זמינה כרגע', 503);

	const site = getSite(input.siteId);
	if (!site) throw new ContactError('אתר לא מוכר');
	const text = input.text.trim();
	if (text.length < MESSAGE_MIN) throw new ContactError('ההודעה קצרה מדי');
	if (text.length > MESSAGE_MAX) throw new ContactError('ההודעה ארוכה מדי');

	const admin = (await getPublicSiteAdmins()).admins[input.siteId];
	const adminEmail = admin?.adminEmail?.trim().toLowerCase() ?? '';
	if (!admin || !adminEmail)
		throw new ContactError('לרכז של האתר הזה עוד אין תיבת הודעות בקהילה בשכונה — אפשר לפנות במייל');

	const user = await findUserByEmail(adminEmail);
	if (!user?.external_id)
		throw new ContactError('לרכז של האתר הזה עוד אין תיבת הודעות בקהילה בשכונה — אפשר לפנות במייל');

	if (!reserve(input.from.email.toLowerCase()))
		throw new ContactError('שלחת כמה הודעות ברצף — נסו שוב בעוד שעה', 429);

	// שם השולח נכנס לתווית (string, עד 255) — שם פרופיל ארוך לא מפיל את ההודעה, פשוט נחתך
	const fromName = clip(input.from.name || input.from.email, 60);
	const ok = await postItem('coordinator-message', {
		label: `✉️ פנייה מ${fromName} — ${site.name}`,
		category: 'message',
		description:
			`${text}\n\n— נשלח מרשימת צוות הרכזים באתר יוצאים לחירות\n` +
			`להשיב: ${input.from.email}`,
		contact: clip(input.from.email),
		icon: '✉️',
		color: 'purple',
		user_id: user.external_id,
		status1: 'active',
		publishedAt: new Date().toISOString(),
		extra_fields: {
			type: 'network_contact',
			site_id: site.id,
			sender_name: fromName,
			sender_email: input.from.email,
			item_label: site.name,
			read: false
		}
	});
	if (!ok) throw new ContactError('שליחת ההודעה נכשלה — נסו שוב', 502);

	// SMS עם קישור ישיר לתיבה — רק אם הבאקאנד לא שולח בעצמו. best-effort: ההודעה כבר בתיבה.
	if (backendWillSms(user)) return;
	const phone = admin.phone || user.phone || '';
	if (!phone) return;
	try {
		await sendSms(
			phone,
			`שלום ${admin.adminName || ''}, יש לך הודעה חדשה מ${fromName} (${site.name}) בתיבה האישית בקהילה בשכונה:\n${INBOX_LINK}`
		);
	} catch (e) {
		console.warn('[coordinator-message] sms failed:', e instanceof Error ? e.message : e);
	}
}
