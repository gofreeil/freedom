// ============================================================
// אחסון מינויי האדמינים לאתרי הרשת — ב-Strapi המשותף (api.gofreeil.com).
//
// למה לא קובץ מקומי: האתר רץ על Vercel שבו מערכת הקבצים לקריאה בלבד —
// כתיבה לקובץ נכשלת (500). הנתונים נשמרים ב-core_store של Strapi דרך
// נקודות הקצה GET/PUT /api/site-admins (סופר-אדמין בלבד, לפי ה-JWT).
//
// המבנה בשרת: { [siteId]: SiteAdmin }
// ============================================================

import { STRAPI_URL } from './strapiAuth';
import { SITES, type FreedomSite, type SiteCategory } from '$lib/sitesData';
import { displayAvatarUrl } from './avatarProxy';
import { SITE_PREDEFINED_ROLES } from '$lib/networkRoles';

export interface CustomSiteMeta {
	/** שם התפקיד/אתר בעברית */
	name: string;
	/** שורת תיאור קצרה */
	description?: string;
	/** כתובת האתר */
	url?: string;
	/** תמונת האתר (נתיב מ-/images/... או data URL / קישור) */
	image?: string;
	/** קטגוריה */
	category?: SiteCategory;
}

export interface SiteAdmin {
	/** אימייל האדמין שמונה לאתר (זהות אחידה מול ה-Strapi המשותף) */
	adminEmail: string;
	/** שם תצוגה */
	adminName: string;
	/** תפקיד / הערה חופשית (למשל "רכז ראשי", "ממלא מקום") */
	role?: string;
	/** טלפון (לכפתור וואטסאפ) */
	phone?: string;
	/** מזהה המשתמש בקהילה בשכונה (id מספרי או external_id) — לכפתור הצ'אט */
	communityId?: string;
	/** קישור לתמונת אווטאר מפורשת או data URL מהקרופר; אם ריק — נגזר מהאימייל (Gravatar) */
	avatarUrl?: string;
	/** מטא-דאטה של תפקיד/אתר שלם שנוצר דינמית מהפאנל (אינו מופיע ב-sitesData הסטטי) */
	siteMeta?: CustomSiteMeta;
	/** מתי מונה (ISO) */
	updatedAt: string;
	/** מי מינה (אימייל הסופר-אדמין) */
	updatedBy: string;
}

export const SITE_META_PREFIX = '__meta__';

export function isValidCustomSiteId(id: string): boolean {
	return /^[a-z0-9][a-z0-9_-]{1,63}$/.test(id.trim());
}

/** חילוץ מטא-דאטה של אתר מותאם אישית (ישירות או ממראת __meta__ הציבורית) */
export function extractCustomSiteMeta(
	admins: Record<string, { adminName?: string; role?: string; avatarUrl?: string; siteMeta?: CustomSiteMeta }>,
	siteId: string,
	directMeta?: CustomSiteMeta
): CustomSiteMeta | undefined {
	if (directMeta?.name?.trim()) return directMeta;
	const mirror = admins[SITE_META_PREFIX + siteId];
	if (!mirror?.adminName?.trim()) return undefined;
	let parsed: { description?: string; url?: string; category?: SiteCategory } = {};
	try {
		if (mirror.role) parsed = JSON.parse(mirror.role);
	} catch {}
	return {
		name: mirror.adminName.trim(),
		description: parsed.description?.trim() || undefined,
		url: parsed.url?.trim() || undefined,
		image: mirror.avatarUrl?.trim() || undefined,
		category: parsed.category || 'קהילה'
	};
}

/** בניית שורות הפאנל: אתרי SITES המנוהלים + תפקידים שלמים שנוצרו דינמית בשרת */
export function buildManagedSiteRows(admins: SiteAdminsMap) {
	const managed = SITES.filter((s) => s.id !== 'freedom_store');
	const knownIds = new Set(SITES.map((s) => s.id));

	const formatAdmin = (siteId: string, a: SiteAdmin | null) => {
		if (!a) return null;
		// תפקיד שנפתח ללא אדמין (רק siteMeta) יוצג כ"דרוש רכז" (admin: null)
		if (!a.adminName?.trim() && !a.adminEmail?.trim() && !a.phone?.trim()) return null;
		let avatar = '';
		if (a.avatarUrl && !a.avatarUrl.includes('googleusercontent')) {
			avatar = displayAvatarUrl(siteId, a.avatarUrl);
		} else if (DEFAULT_SITE_AVATARS[siteId]) {
			avatar = DEFAULT_SITE_AVATARS[siteId];
		} else if (a.avatarUrl) {
			avatar = a.avatarUrl;
		}
		return {
			adminEmail: a.adminEmail ?? '',
			adminName: a.adminName ?? '',
			role: a.role ?? '',
			phone: a.phone ?? '',
			communityId: a.communityId ?? '',
			updatedAt: a.updatedAt ?? '',
			updatedBy: a.updatedBy ?? '',
			avatar
		};
	};

	const baseRows = managed.map((s) => ({
		...s,
		admin: formatAdmin(s.id, admins[s.id] ?? null)
	}));

	const customRows: Array<FreedomSite & { admin: ReturnType<typeof formatAdmin> }> = [];
	for (const [siteId, a] of Object.entries(admins)) {
		if (siteId.startsWith(SITE_META_PREFIX) || knownIds.has(siteId) || !a) continue;
		const meta = extractCustomSiteMeta(admins, siteId, a.siteMeta);
		const rawImg = meta?.image?.trim() || '';
		const image = rawImg ? displayAvatarUrl(SITE_META_PREFIX + siteId, rawImg) : undefined;
		customRows.push({
			id: siteId,
			name: meta?.name?.trim() || a.role?.trim() || siteId,
			description: meta?.description?.trim() || '',
			url: meta?.url?.trim() || '',
			image,
			category: meta?.category || 'קהילה',
			admin: formatAdmin(siteId, a)
		});
	}

	return [...baseRows, ...customRows];
}

export type SiteAdminsMap = Record<string, SiteAdmin>;

function authHeaders(jwt: string): Record<string, string> {
	return { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' };
}

// מטמון קצר גם למפה המלאה (הפאנל): הנתונים זהים לכל סופר-אדמין ומשתנים רק
// בשמירה מהפאנל עצמו — ושם מרוקנים את המטמון. בלעדיו כל פתיחה של הפאנל המתינה
// לסיבוב שלם מול ה-Strapi (חצי שנייה עד שתיים), וזה כל זמן ההמתנה של הדף.
const FULL_CACHE_TTL_MS = 60_000;
let fullCache: { at: number; data: { admins: SiteAdminsMap; order: string[] } } | null = null;

/** מרוקן את שני המטמונים (הפאנל והתצוגה הציבורית) — נקרא אחרי כל כתיבה */
function invalidateCaches(): void {
	fullCache = null;
	cache = null;
}

/** קריאת כל המינויים + סדר ההצגה (זורק בשגיאת שרת/הרשאה) */
export async function getSiteAdmins(
	jwt: string
): Promise<{ admins: SiteAdminsMap; order: string[] }> {
	if (fullCache && Date.now() - fullCache.at < FULL_CACHE_TTL_MS) return fullCache.data;
	const res = await fetch(`${STRAPI_URL}/api/site-admins`, {
		headers: authHeaders(jwt),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new Error(`site-admins GET failed: ${res.status}`);
	const json = (await res.json()) as { data?: SiteAdminsMap; order?: string[] };
	const data = {
		admins: json.data && typeof json.data === 'object' ? json.data : {},
		order: Array.isArray(json.order) ? json.order : []
	};
	fullCache = { at: Date.now(), data };
	return data;
}

/**
 * שמירת סדר הצגת האתרים (מערך של siteId).
 * בשרת ולא בדפדפן — כדי שהסידור יהיה זהה בכל מכשיר ולכל המבקרים.
 */
export async function setSiteAdminsOrder(jwt: string, order: string[]): Promise<void> {
	// הסדר החדש צריך להופיע מיד בפאנל וגם בתצוגה הציבורית (putStore מרוקן את המטמונים)
	await putStore(jwt, { order }, { kind: 'order', count: order.length });
}

/**
 * PUT ל-/api/site-admins. כשל רשת / timeout / 5xx → ניסיון חוזר אחד אחרי 1.5 שניות (הכתיבה
 * אידמפוטנטית: אותו ערך נכתב פעמיים). כל כשל נרשם ליומן עם סיכום מה נשלח — אורכים בלבד,
 * לא התוכן (יש שם תמונות data URL ופרטי קשר) — ועם תשובת השרת, כדי שאפשר יהיה לראות מה נשבר.
 */
async function putStore(
	jwt: string,
	payload: Record<string, unknown>,
	summary: Record<string, unknown>
): Promise<void> {
	const body = JSON.stringify(payload);
	let lastStatus = 0;
	for (let attempt = 1; attempt <= 2; attempt++) {
		let detail = '';
		lastStatus = 0;
		try {
			const res = await fetch(`${STRAPI_URL}/api/site-admins`, {
				method: 'PUT',
				headers: authHeaders(jwt),
				body,
				signal: AbortSignal.timeout(15_000)
			});
			if (res.ok) {
				invalidateCaches();
				return;
			}
			lastStatus = res.status;
			detail = (await res.text().catch(() => '')).slice(0, 200);
		} catch (e) {
			detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
		}
		console.error('[site-admins] write failed', JSON.stringify({ ...summary, bodyLen: body.length, attempt, status: lastStatus, detail }));
		// 4xx = הבעיה בנתונים עצמם — ניסיון חוזר לא יעזור
		if (lastStatus >= 400 && lastStatus < 500) break;
		if (attempt < 2) await new Promise((r) => setTimeout(r, 1500));
	}
	throw new Error(`site-admins PUT failed: ${lastStatus}`);
}

/** עדכון מינוי לאתר בודד (admin=null מוחק) */
async function putSiteAdmin(jwt: string, siteId: string, admin: SiteAdmin | null): Promise<void> {
	await putStore(jwt, { siteId, admin }, {
		siteId,
		remove: !admin,
		nameLen: admin?.adminName?.length ?? 0,
		roleLen: admin?.role?.length ?? 0,
		phoneLen: admin?.phone?.length ?? 0,
		avatarLen: admin?.avatarUrl?.length ?? 0,
		imageLen: admin?.siteMeta?.image?.length ?? 0
	});
}

/** סנכרון מראת מטא-דאטה ציבורית תחת __meta__<siteId> כדי ש-GET /api/site-admins/public יחזיר גם שם/תיאור/תמונה */
export async function syncSiteMetaMirror(jwt: string, siteId: string, meta: CustomSiteMeta): Promise<void> {
	await putSiteAdmin(jwt, SITE_META_PREFIX + siteId, {
		adminEmail: '',
		adminName: meta.name,
		role: JSON.stringify({
			description: meta.description || undefined,
			url: meta.url || undefined,
			category: meta.category || 'קהילה'
		}),
		avatarUrl: meta.image || undefined,
		updatedAt: new Date().toISOString(),
		updatedBy: 'meta-sync'
	});
}

/** מינוי/עדכון אדמין לאתר */
export async function setSiteAdmin(jwt: string, siteId: string, admin: SiteAdmin): Promise<void> {
	await putSiteAdmin(jwt, siteId, admin);
	if (!siteId.startsWith(SITE_META_PREFIX) && admin.siteMeta?.name?.trim()) {
		await syncSiteMetaMirror(jwt, siteId, admin.siteMeta);
	}
}

/** ביטול מינוי אדמין לאתר */
export async function removeSiteAdmin(jwt: string, siteId: string): Promise<void> {
	await putSiteAdmin(jwt, siteId, null);
	if (!siteId.startsWith(SITE_META_PREFIX)) {
		await putSiteAdmin(jwt, SITE_META_PREFIX + siteId, null).catch(() => {});
	}
}

// ============================================================
// תצוגה ציבורית — רשימת צוות הרכזים בדף /about.
// נקודת קצה פתוחה (GET /api/site-admins/public) שמחזירה רק שדות תצוגה
// ויצירת קשר. את המפה המלאה (כולל communityId ונתוני ביקורת) אפשר לקרוא
// רק עם JWT של סופר-אדמין, דרך getSiteAdmins.
// ============================================================

export const DEFAULT_SITE_AVATARS: Record<string, string> = {
	state_auditor: '/images/admins/state_auditor.jpg',
	courts_reconciliation: '/images/admins/courts_reconciliation.jpg',
	national_gemach: '/images/admins/national_gemach.jpg'
};

export interface PublicSiteAdmin {
	adminName: string;
	role?: string;
	adminEmail?: string;
	phone?: string;
	avatarUrl?: string;
	siteMeta?: CustomSiteMeta;
}

export type PublicSiteAdminsMap = Record<string, PublicSiteAdmin>;

interface PublicSiteAdminsPayload {
	admins: PublicSiteAdminsMap;
	/** סדר ההצגה שקבע הסופר-אדמין (מערך siteId); ריק = הסדר של sitesData */
	order: string[];
}

// מטמון קצר בזיכרון השרת: הדף פתוח לכולם והנתונים משתנים לעיתים רחוקות —
// אין טעם לפנות ל-Strapi בכל טעינה. גם משמש כרשת ביטחון אם Strapi נופל רגעית.
const CACHE_TTL_MS = 60_000;
let cache: { at: number; data: PublicSiteAdminsPayload } | null = null;

/** קריאת המינויים לתצוגה ציבורית (ממוטמן ל-60 שניות). זורק רק אם אין גם מטמון. */
export async function getPublicSiteAdmins(): Promise<PublicSiteAdminsPayload> {
	if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.data;
	try {
		const res = await fetch(`${STRAPI_URL}/api/site-admins/public`, {
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) throw new Error(`site-admins public GET failed: ${res.status}`);
		const json = (await res.json()) as { data?: PublicSiteAdminsMap; order?: string[] };
		const admins = json.data && typeof json.data === 'object' ? json.data : {};
		// שמירה על תמונות ברירת מחדל לאתרים עם תמונות קבועות
		for (const [siteId, fallbackUrl] of Object.entries(DEFAULT_SITE_AVATARS)) {
			if (admins[siteId] && !admins[siteId].avatarUrl) {
				admins[siteId].avatarUrl = fallbackUrl;
			}
		}
		const data: PublicSiteAdminsPayload = {
			admins,
			order: Array.isArray(json.order) ? json.order : []
		};
		cache = { at: Date.now(), data };
		return data;
	} catch (e) {
		// מטמון ישן עדיף על רשימה ריקה
		if (cache) return cache.data;
		throw e;
	}
}

/**
 * תפקיד אדמין של אתר ברשת (idx_admin, ch_admin, avd_admin...) — כל *_admin חוץ
 * מ-neighborhood_admin (רכזי שכונות: אוכלוסייה גדולה עם מסלול משלהם, הצבעה
 * בתקציב לפי coordinator_of) ומ-super_admin (נבדק בנפרד). חייב להישאר זהה ל-
 * isSiteAdminUser בבאקאנד (extensions/users-permissions/strapi-server.ts) —
 * שם נאכפת הגישה ללוח הצוות.
 */
export function isSiteAdminRole(role: string | null | undefined): boolean {
	const r = String(role ?? '').trim();
	if (!r || r === 'neighborhood_admin' || r === 'super_admin') return false;
	return /^[a-z0-9]+(?:_[a-z0-9]+)*_admin$/.test(r);
}

// מטמון קצר: הבדיקה רצה בכל טעינת דף של משתמש מחובר, ותפקיד משתנה לעיתים רחוקות
const ROLE_TTL_MS = 5 * 60_000;
const ROLE_MAX_ENTRIES = 500;
const roleCache = new Map<string, { at: number; value: boolean }>();

/** האם משתמש ה-Strapi המשותף של האימייל הוא אדמין של אתר ברשת (לפי app_role). תקלה = לא. */
async function hasSiteAdminRole(email: string): Promise<boolean> {
	const hit = roleCache.get(email);
	if (hit && Date.now() - hit.at < ROLE_TTL_MS) return hit.value;
	try {
		const q = new URLSearchParams({
			'filters[email][$eqi]': email,
			'fields[0]': 'app_role',
			'fields[1]': 'blocked',
			'pagination[limit]': '1'
		});
		const res = await fetch(`${STRAPI_URL}/api/users?${q}`, {
			headers: { Authorization: `Bearer ${process.env.STRAPI_TOKEN ?? ''}` },
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) return false; // תקלה לא נשמרת במטמון
		const rows = (await res.json()) as Array<{ app_role?: string | null; blocked?: boolean | null }>;
		const u = Array.isArray(rows) ? rows[0] : null;
		const value = !!u && !u.blocked && isSiteAdminRole(u.app_role);
		if (roleCache.size >= ROLE_MAX_ENTRIES) roleCache.clear();
		roleCache.set(email, { at: Date.now(), value });
		return value;
	} catch {
		return false;
	}
}

/** app_role של משתמש הרשת לפי אימייל; null = עוד לא נרשם; undefined = לא הצלחנו לבדוק */
async function lookupAppRole(email: string): Promise<string | null | undefined> {
	try {
		const q = new URLSearchParams({
			'filters[email][$eqi]': email,
			'fields[0]': 'app_role',
			'pagination[limit]': '1'
		});
		const res = await fetch(`${STRAPI_URL}/api/users?${q}`, {
			headers: { Authorization: `Bearer ${process.env.STRAPI_TOKEN ?? ''}` },
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) return undefined;
		const rows = (await res.json()) as Array<{ app_role?: string | null }>;
		return Array.isArray(rows) && rows[0] ? String(rows[0].app_role ?? '') : null;
	} catch {
		return undefined;
	}
}

/** קביעת app_role למשתמש רשת לפי אימייל (סופר-אדמין בלבד, נאכף בבאקאנד). תקלה = false. */
async function setAppRole(jwt: string, email: string, appRole: string): Promise<boolean> {
	const ok = await fetch(`${STRAPI_URL}/api/network-users/set-role`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({ email, appRole }),
		signal: AbortSignal.timeout(8_000)
	})
		.then((r) => r.ok)
		.catch(() => false);
	roleCache.delete(email);
	return ok;
}

/**
 * החלפת רכז / ביטול מינוי → הרכז הקודם מאבד את הרשאת הניהול באתר (חוזר ל-user).
 * בלי זה הוא נשאר אדמין באתר וממשיך לקבל את התראות ה-SMS שלו (כך קרה באינדקס).
 * נוגעים רק במי שתפקידו הוא בדיוק תפקיד האתר הזה — לא בתפקיד של אתר אחר ולא בסופר-אדמין.
 * סגן לא עובר כאן: מינוי סגן לא משנה את הרכז הראשי, ולכן אין "קודם".
 * מחזיר: info = הוסר; problem = ההסרה נכשלה; {} = לא היה מה להסיר.
 */
export async function demotePrevAdmin(
	jwt: string,
	siteId: string,
	prevEmail: string | undefined,
	nextEmail: string | undefined
): Promise<{ info?: string; problem?: string }> {
	const role = SITE_PREDEFINED_ROLES[siteId]?.appRole;
	if (!role || role === 'super_admin' || role === 'neighborhood_admin') return {};
	const prev = prevEmail?.trim().toLowerCase() ?? '';
	const next = nextEmail?.trim().toLowerCase() ?? '';
	if (!prev || prev === next || (await lookupAppRole(prev)) !== role) return {};
	if (await setAppRole(jwt, prev, 'user')) return { info: `הרשאת הניהול באתר של ${prev} הוסרה` };
	console.warn('[site-admins] demote failed', siteId);
	return { problem: `${prev} עדיין עם הרשאת ניהול באתר (ההסרה נכשלה) — שמרו שוב` };
}

/**
 * מינוי בפאנל הרשת → הרשאת ניהול גם באתר עצמו (app_role ב-Strapi המשותף, שאותו האתר בודק).
 * לא דורסים תפקיד של אתר אחר. רכז שהוחלף או שמינויו בוטל מאבד את ההרשאה (demotePrevAdmin).
 * info = מה קרה; problem = צריך פעולה.
 */
export async function syncAppRole(
	jwt: string,
	siteId: string,
	prevEmail: string | undefined,
	nextEmail: string | undefined
): Promise<{ info?: string; problem?: string }> {
	const role = SITE_PREDEFINED_ROLES[siteId]?.appRole;
	if (!role || role === 'super_admin' || role === 'neighborhood_admin') return {};
	const next = nextEmail?.trim().toLowerCase() ?? '';
	const prev = prevEmail?.trim().toLowerCase() ?? '';
	const problems: string[] = [];
	let info: string | undefined;

	if (next) {
		const current = await lookupAppRole(next);
		if (current === undefined) {
			problems.push('לא הצלחנו לבדוק את ההרשאה באתר — שמרו שוב בעוד רגע');
		} else if (current === null) {
			problems.push(`${next} עוד לא נרשם ברשת ולכן אין לו ניהול באתר — שיירשם, ואז שמרו שוב`);
		} else if (current === '' || current === 'user' || current === 'authenticated') {
			if (await setAppRole(jwt, next, role)) info = `נשמר ✓ ${next} קיבל גם הרשאת ניהול באתר`;
			else problems.push('הרשאת הניהול באתר לא נשמרה — שמרו שוב');
		} else if (current !== role) {
			problems.push(`ל-${next} כבר יש תפקיד אחר (${current}), ולכן לא ניתנה הרשאת ניהול באתר הזה`);
		}
	}

	const demoted = await demotePrevAdmin(jwt, siteId, prev, next);
	if (demoted.info) info = [info ?? 'נשמר ✓', demoted.info].join(' · ');
	if (demoted.problem) problems.push(demoted.problem);
	if (problems.length) console.warn('[site-admins] role sync', siteId, problems.length);
	return { info, problem: problems.join(' · ') || undefined };
}

/** נירמול טלפון ישראלי להשוואה (למשל 0549081004 או 972549081004 או 054-908-1004) */
export function normalizePhone(p: string | null | undefined): string {
	if (!p) return '';
	const digits = p.replace(/\D/g, '');
	if (digits.startsWith('972') && digits.length >= 11) return '0' + digits.slice(3);
	return digits;
}

/**
 * האם האימייל או הטלפון מונו לאדמין של אתר במפת האדמינים ב-Strapi (דרך המטמון הציבורי).
 * זורק אם המפה לא נטענה. userDigits — טלפון מנורמל (normalizePhone).
 */
export async function appointedInSiteAdminsMap(email: string, userDigits: string): Promise<boolean> {
	const e = email.trim().toLowerCase();
	if (!e && !userDigits) return false;
	const { admins } = await getPublicSiteAdmins();
	return Object.entries(admins).some(([siteId, a]) => {
		if (siteId.startsWith(SITE_META_PREFIX)) return false;
		if (e && a.adminEmail?.trim().toLowerCase() === e) return true;
		const aDigits = normalizePhone(a.phone);
		return !!(userDigits && aDigits && aDigits === userDigits);
	});
}

/**
 * האם האימייל שייך לאדמין של אחד מאתרי הרשת: מונה במפת האדמינים ב-Strapi (דרך
 * המטמון הציבורי, לפי אימייל או טלפון), או שתפקידו ב-Strapi המשותף הוא אדמין של אתר (idx_admin וכו') —
 * מי שאדמין באתר אחד ברשת הוא חבר צוות הרשת גם באתר הראשי, בלי מינוי ידני נוסף.
 * משמש להצגת כפתור "ניהול הרשת", ללוח המשימות ולהצבעה. תקלה = לא אדמין.
 * ("צפה כ…" מחליף את הסשן עצמו ב-hooks.server.ts, ולכן אין כאן שום מסכה.)
 */
export async function isNetworkAdmin(
	email: string | null | undefined,
	phone?: string | null | undefined
): Promise<boolean> {
	const e = email?.trim().toLowerCase() ?? '';
	const userDigits = normalizePhone(
		phone || (e.endsWith('@phone.gofreeil.com') ? e.split('@')[0] : '')
	);
	if (!e && !userDigits) return false;
	try {
		if (await appointedInSiteAdminsMap(e, userDigits)) return true;
	} catch {
		/* בלי המפה ממשיכים לבדיקת התפקיד */
	}
	if (e) return hasSiteAdminRole(e);
	return false;
}
