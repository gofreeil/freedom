import { error, fail, redirect } from '@sveltejs/kit';
import { getSite } from '$lib/sitesData';
import type { SiteAdminsMap } from '$lib/server/siteAdmins';
import { isSuperAdmin } from '$lib/server/superAdmin';
import {
	getSiteAdmins,
	setSiteAdmin,
	removeSiteAdmin,
	setSiteAdminsOrder,
	isNetworkAdmin,
	DEFAULT_SITE_AVATARS,
	buildManagedSiteRows,
	isValidCustomSiteId,
	SITE_META_PREFIX,
	syncSiteMetaMirror,
	syncAppRole
} from '$lib/server/siteAdmins';
import { gravatarUrl } from '$lib/server/gravatar';
import { normalizeLink } from '$lib/forms';
import type { PageServerLoad, Actions } from './$types';

// /admin — "ניהול הרשת": פתוח לסופר-אדמין ולאדמיני אתרי הרשת בלבד. לוח המשימות
// והדיווחים של הצוות נטען בצד הלקוח מ-/api/team-board. כאן: טבלת הרכזים —
// סופר-אדמין מקבל אותה ניתנת לעריכה עם הפעולות שלמטה; אדמיני האתרים — לקריאה בלבד.

const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_FIND_RE = /[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+/;
const PHONE_RE = /^[+\d][\d\s-]{5,20}$/;

/** טלפון מודבק מתוך טקסט ("טלפון: (050) 123-4567") → צורה שהמערכת מקבלת, או '' אם אין מספר */
function cleanPhone(raw: string): string {
	const found = raw.match(/\+?\d[\d\s\-().]{4,}\d/)?.[0] ?? '';
	const v = found.replace(/[().]/g, '').replace(/\s+/g, ' ').trim();
	return PHONE_RE.test(v) ? v : '';
}

/** מוודא שהמשתמש מחובר וסופר-אדמין; אחרת מפנה/חוסם. מחזיר גם את ה-JWT מול Strapi. */
async function requireSuperAdmin(locals: App.Locals) {
	const session = await locals.auth();
	if (!session?.user) throw redirect(302, '/login?redirect=/admin');
	if (!isSuperAdmin(session.user.email)) throw error(403, 'אין לך הרשאה לגשת לאזור הניהול');
	const jwt = (session.user as { strapiJwt?: string }).strapiJwt ?? '';
	// האחסון יושב ב-Strapi המשותף — לשמירה נדרש JWT
	if (!jwt) throw error(401, 'פעולת שמירה דורשת חיבור מלא מול השרת המשותף');
	return { user: session.user, jwt };
}

/** שורות הטבלה — פרטי האתר + האדמין שלו, בלי התמונה המוטמעת (ראו avatarProxy) */
function siteRows(admins: SiteAdminsMap) {
	return buildManagedSiteRows(admins);
}

const ORIGINAL_SITE_ROLES: Record<string, { adminName: string; role: string; avatarUrl?: string }> = {
	portal: {
		adminName: 'יהב אנטר',
		role: 'איש חזון, אמונה ומשפחה, מקים ומתפעל את התנועה החברתית "יוצאים לחירות"'
	},
	community_neighborhood: {
		adminName: 'רכזי השכונות',
		role: 'הפלטפורמה מבוזרת בבעלות בעלי המניות - כולם יכולים להצטרף וקחת חלק'
	},
	state_auditor: {
		adminName: 'דניאל בטיטו',
		role: 'איש עשייה מוביל שיירת החירות',
		avatarUrl: '/images/admins/state_auditor.jpg'
	},
	courts_reconciliation: {
		adminName: 'הרב מאיר הלוי',
		role: 'סמוך בסנהדרין ובתי דין – בני נח ונדחי ישראל, CMO בחברת פטנטים',
		avatarUrl: '/images/admins/courts_reconciliation.jpg'
	},
	national_gemach: {
		adminName: 'אהובה ניסן',
		role: 'מקדמת ואהבת לרעך כמוך'
	},
	lost_and_found: {
		adminName: 'ליאת טרר',
		role: 'אשת משפחה, מקדמת תודעת ואהבת לרעך כמוך'
	},
	purchasing_group: {
		adminName: 'זמיר גל',
		role: 'מנהל צוותי שירות ומכירה'
	},
	professionals: {
		adminName: 'יגאל כהן',
		role: 'יזם, בוגר מכללת תל אביב לבניה'
	}
};

export const load: PageServerLoad = async ({ locals, cookies }) => {
	const session = await locals.auth();
	if (!session?.user) throw redirect(302, '/login?redirect=/admin');
	const email = session.user.email?.trim().toLowerCase();
	const isRealSuper = isSuperAdmin(email);
	const viewRole = isRealSuper ? cookies.get('super_view_role') : null;

	if (isRealSuper && viewRole === 'guest') {
		throw redirect(302, '/login?redirect=/admin');
	}
	if (isRealSuper && viewRole === 'user') {
		throw error(403, 'אין לך הרשאה לגשת לאזור הניהול');
	}
	if (isRealSuper && viewRole === 'admin') {
		// תצוגת אדמין רשת — רואה משימות ודוחות, בלי עריכת מינויים
		return { panel: null };
	}

	if (!isRealSuper) {
		// אדמין של אתר ברשת — רואה את הדף, בלי עריכת המינויים
		if (await isNetworkAdmin(session.user.email)) return { panel: null };
		throw error(403, 'אין לך הרשאה לגשת לאזור הניהול');
	}
	const jwt = (session.user as { strapiJwt?: string }).strapiJwt ?? '';
	// אם אין JWT (למשל בחיבור בדיקת תצוגה של סופר-אדמין), מספקים פאנל תצוגה מלא עם האדמינים המקוריים
	if (!jwt) {
		const mockAdmins: SiteAdminsMap = {};
		for (const [siteId, orig] of Object.entries(ORIGINAL_SITE_ROLES)) {
			mockAdmins[siteId] = {
				adminEmail: `${siteId}@gofreeil.com`,
				adminName: orig.adminName,
				role: orig.role,
				avatarUrl: orig.avatarUrl,
				updatedAt: new Date().toISOString(),
				updatedBy: 'yahavanter@gmail.com'
			};
		}
		return {
			panel: Promise.resolve({
				order: siteRows(mockAdmins).map((s) => s.id),
				sites: siteRows(mockAdmins),
				error: ''
			})
		};
	}

	// הנתונים מוחזרים כהבטחה ולא ב-await: SvelteKit מזרים אותם לדף. כך הלחיצה
	// על "ניהול הרשת" פותחת את הדף מיד — השלד על המסך — והטבלה מתמלאת
	// רגע אחרי, במקום שכל הניווט ימתין לסיבוב מול ה-Strapi המשותף.
	const panel = getSiteAdmins(jwt).then(
		async ({ admins, order }) => {
			for (const [siteId, orig] of Object.entries(ORIGINAL_SITE_ROLES)) {
				const cur = admins[siteId];
				if (cur && (cur.role !== orig.role || cur.adminName !== orig.adminName || !cur.avatarUrl || cur.avatarUrl.includes('googleusercontent'))) {
					const hasValidAvatar = cur.avatarUrl && !cur.avatarUrl.includes('googleusercontent');
					const finalAvatar = hasValidAvatar ? cur.avatarUrl : (orig.avatarUrl || undefined);
					await setSiteAdmin(jwt, siteId, {
						...cur,
						adminName: orig.adminName,
						role: orig.role,
						avatarUrl: finalAvatar
					}).catch(() => {});
					cur.adminName = orig.adminName;
					cur.role = orig.role;
					if (finalAvatar) cur.avatarUrl = finalAvatar;
				}
			}
			// סנכרון מראת מטא-דאטה ציבורית עבור תפקידים מותאמים אישית שכבר נוצרו לפני הוספת המראה
			const mirrorJobs: Promise<void>[] = [];
			for (const [sid, a] of Object.entries(admins)) {
				if (!sid.startsWith(SITE_META_PREFIX) && a?.siteMeta?.name && !admins[SITE_META_PREFIX + sid]) {
					mirrorJobs.push(syncSiteMetaMirror(jwt, sid, a.siteMeta).catch(() => {}));
				}
			}
			if (mirrorJobs.length) await Promise.all(mirrorJobs);
			return {
				order,
				sites: siteRows(admins),
				error: ''
			};
		},
		(e) => {
			console.error('site-admins load failed:', e);
			return {
				order: [] as string[],
				sites: siteRows({}),
				error: 'שגיאה בטעינת נתוני האדמינים מהשרת המשותף — נסו לרענן'
			};
		}
	);

	return { panel };
};

export const actions: Actions = {
	// מינוי / עדכון אדמין לאתר
	assign: async ({ request, locals }) => {
		const { user: me, jwt } = await requireSuperAdmin(locals);
		const form = await request.formData();
		const siteId = String(form.get('siteId') ?? '');
		const adminEmail = String(form.get('adminEmail') ?? '').trim().toLowerCase();
		const adminName = String(form.get('adminName') ?? '').trim();
		const role = String(form.get('role') ?? '').trim();
		const avatarUrl = String(form.get('avatarUrl') ?? '').trim();
		const siteImage = String(form.get('siteImage') ?? '').trim();
		const siteNameInput = String(form.get('siteName') ?? '').trim();
		const siteUrlInput = String(form.get('siteUrl') ?? '').trim();
		const phone = String(form.get('phone') ?? '').trim();
		const communityId = String(form.get('communityId') ?? '').trim();

		const isKnownSite = !!getSite(siteId);
		if (!isKnownSite && !isValidCustomSiteId(siteId)) {
			return fail(400, { siteId, error: 'אתר לא מוכר' });
		}
		// רק שם חסר עוצר שמירה. שאר השדות אופציונליים ולא חוסמים: מתאימים מה שאפשר
		// (אימייל/טלפון/מזהה/כתובת מתוך טקסט מודבק), ומה שאי אפשר לא נשמר — הערך הקודם
		// נשאר, וההודעה בשורה אומרת מה (notice). בלי זה שדה אחד פסול מפיל את כל השמירה.
		const notes: string[] = [];
		// תמונה: קישור http/https או העלאה מהמחשב (data URL שנוצר בקרופר)
		let avatarIn = avatarUrl;
		if (
			avatarIn &&
			!/^https?:\/\//i.test(avatarIn) &&
			!/^data:image\/(png|jpe?g|webp);base64,/i.test(avatarIn)
		) {
			avatarIn = '';
			notes.push('התמונה לא נשמרה (סוג קובץ לא נתמך — צריך JPG, PNG או WebP)');
		} else if (avatarIn.length > 700_000) {
			avatarIn = '';
			notes.push('התמונה לא נשמרה (גדולה מדי)');
		}
		let siteImageIn = siteImage;
		if (siteImageIn.length > 700_000) {
			siteImageIn = '';
			notes.push('תמונת האתר לא נשמרה (גדולה מדי)');
		}
		if (!adminName && !siteImageIn) {
			return fail(400, { siteId, error: ['צריך למלא שם אדמין', ...notes].join(' · ') });
		}

		// הדף לא מחזיק יותר את התמונה המוטמעת, ולכן שדה ריק פירושו "התמונה לא
		// שונתה" — לוקחים את הקיימת מהשרת במקום למחוק אותה בכל שמירת שדה.
		let existing: SiteAdminsMap[string] | null = null;
		let existingSiteMeta: SiteAdminsMap[string]['siteMeta'];
		let beforeAdmin: SiteAdminsMap[string] | null = null;
		try {
			existing = (await getSiteAdmins(jwt)).admins[siteId] ?? null;
			beforeAdmin = existing ? structuredClone(existing) : null;
			existingSiteMeta = existing?.siteMeta;
		} catch {
			existing = null;
		}
		let keptAvatar = avatarIn ? '' : (existing?.avatarUrl ?? '');
		if (!avatarIn && !keptAvatar && DEFAULT_SITE_AVATARS[siteId]) {
			keptAvatar = DEFAULT_SITE_AVATARS[siteId];
		}

		// אימייל (מוסתר מחוץ למצב עריכה): "שם <a@b.com>" → a@b.com; אחרת לא נשמר
		let adminEmailOut = adminEmail;
		if (adminEmailOut && !emailRe.test(adminEmailOut)) {
			const found = adminEmailOut.match(EMAIL_FIND_RE)?.[0]?.replace(/[.,;:]+$/, '') ?? '';
			if (emailRe.test(found)) adminEmailOut = found;
			else {
				adminEmailOut = existing?.adminEmail ?? '';
				notes.push('האימייל לא נשמר (כתובת לא תקינה)');
			}
		}
		let phoneOut = phone;
		if (phoneOut && !PHONE_RE.test(phoneOut)) {
			const fixed = cleanPhone(phoneOut);
			if (fixed) phoneOut = fixed;
			else {
				phoneOut = existing?.phone ?? '';
				notes.push('הטלפון לא נשמר (מספר לא תקין)');
			}
		}
		// מזהה בקהילה: מודבק לפעמים כקישור מלא ל-/users/<id>
		let communityOut = communityId;
		const idFromLink = communityOut.match(/\/users\/([^/?#\s]+)/)?.[1];
		if (idFromLink) {
			try {
				communityOut = decodeURIComponent(idFromLink);
			} catch {
				communityOut = idFromLink;
			}
		}
		if (communityOut.length > 100) {
			communityOut = existing?.communityId ?? '';
			notes.push('מזהה הקהילה לא נשמר (ארוך מדי)');
		}
		// כתובת האתר: דומיין חשוף מקבל https://, טקסט מודבק → ה-URL שבתוכו
		let siteUrlOut = siteUrlInput;
		if (siteUrlOut && siteUrlOut !== getSite(siteId)?.url && !siteUrlOut.startsWith('/')) {
			const link = normalizeLink(siteUrlOut, 500);
			if (link) siteUrlOut = link;
			else {
				siteUrlOut = '';
				notes.push('כתובת האתר לא נשמרה (לא נראית כמו קישור)');
			}
		}
		// מה שהשרת שינה — השורה מציגה את הערך שנשמר, לא את מה שהוקלד
		const adapted: Record<string, string> = {};
		if (adminEmailOut !== adminEmail) adapted.adminEmail = adminEmailOut;
		if (phoneOut !== phone) adapted.phone = phoneOut;
		if (communityOut !== communityId) adapted.communityId = communityOut;
		if (siteUrlOut !== siteUrlInput) {
			adapted.siteUrl = siteUrlOut || (existingSiteMeta?.url ?? getSite(siteId)?.url ?? '');
		}
		if (siteImageIn !== siteImage) adapted.siteImage = '';

		const knownSite = getSite(siteId);
		const shouldSaveMeta =
			!!existingSiteMeta ||
			!!siteImageIn ||
			!knownSite ||
			(!!siteNameInput && siteNameInput !== knownSite.name) ||
			(!!siteUrlInput && siteUrlInput !== knownSite.url);

		const updatedMeta = shouldSaveMeta
			? {
					...(existingSiteMeta ?? { name: knownSite?.name ?? siteId }),
					...(siteNameInput ? { name: siteNameInput } : {}),
					...(siteUrlOut ? { url: siteUrlOut } : {}),
					...(siteImageIn ? { image: siteImageIn } : {})
				}
			: undefined;

		const nextAdmin = {
			adminEmail: adminEmailOut,
			adminName,
			role: role || undefined,
			phone: phoneOut || undefined,
			communityId: communityOut || undefined,
			avatarUrl: avatarIn || keptAvatar || undefined,
			siteMeta: updatedMeta,
			updatedAt: new Date().toISOString(),
			updatedBy: me.email ?? ''
		};

		try {
			await setSiteAdmin(jwt, siteId, nextAdmin);
		} catch (e) {
			console.error('[admin] site-admins save failed', siteId, e);
			return fail(502, { siteId, error: 'השמירה בשרת המשותף נכשלה — נסו שוב' });
		}
		// אותו מינוי נותן גם ניהול באתר עצמו
		const sync = await syncAppRole(jwt, siteId, beforeAdmin?.adminEmail, adminEmailOut);
		if (sync.problem) notes.push(sync.problem);
		return {
			siteId,
			saved: true,
			// שדה אופציונלי שלא נשמר / הותאם — השורה אומרת מה, ומציגה את הערך שנשמר
			notice: notes.length ? notes.join(' · ') : undefined,
			info: sync.info,
			adapted,
			historyEntry: {
				kind: 'site',
				siteId,
				label: updatedMeta?.name || knownSite?.name || siteId,
				before: beforeAdmin,
				after: nextAdmin
			}
		};
	},

	// ביטול מינוי אדמין
	remove: async ({ request, locals }) => {
		const { jwt } = await requireSuperAdmin(locals);
		const form = await request.formData();
		const siteId = String(form.get('siteId') ?? '');
		if (!getSite(siteId) && !isValidCustomSiteId(siteId)) return fail(400, { siteId, error: 'אתר לא מוכר' });
		let beforeAdmin: SiteAdminsMap[string] | null = null;
		try {
			const existing = (await getSiteAdmins(jwt)).admins[siteId] ?? null;
			beforeAdmin = existing ? structuredClone(existing) : null;
		} catch {
			beforeAdmin = null;
		}
		try {
			await removeSiteAdmin(jwt, siteId);
		} catch (e) {
			console.error('site-admins remove failed:', e);
			return fail(502, { siteId, error: 'ההסרה בשרת המשותף נכשלה — נסו שוב' });
		}
		const sync = await syncAppRole(jwt, siteId, beforeAdmin?.adminEmail, undefined);
		return {
			siteId,
			removed: true,
			notice: sync.problem,
			historyEntry: {
				kind: 'site',
				siteId,
				label: getSite(siteId)?.name || beforeAdmin?.siteMeta?.name || siteId,
				before: beforeAdmin,
				after: null
			}
		};
	},

	// שמירת סדר הצגת האתרים (חיצי הסידור). הסדר יושב בשרת ולא בדפדפן —
	// כך הוא נשמר בין מכשירים ומופיע גם ברשימת הרכזים הציבורית ב-/about.
	order: async ({ request, locals }) => {
		const { jwt } = await requireSuperAdmin(locals);
		const form = await request.formData();
		let ids: unknown;
		try {
			ids = JSON.parse(String(form.get('order') ?? '[]'));
		} catch {
			return fail(400, { error: 'סדר לא תקין' });
		}
		if (!Array.isArray(ids)) return fail(400, { error: 'סדר לא תקין' });
		const order = ids.filter((id): id is string => typeof id === 'string' && (!!getSite(id) || isValidCustomSiteId(id)));
		let beforeOrder: string[] = [];
		try {
			beforeOrder = (await getSiteAdmins(jwt)).order;
		} catch {
			beforeOrder = [];
		}
		try {
			await setSiteAdminsOrder(jwt, order);
		} catch (e) {
			console.error('site-admins order save failed:', e);
			return fail(502, { error: 'שמירת הסדר נכשלה — נסו שוב' });
		}
		return {
			orderSaved: true,
			historyEntry: {
				kind: 'order',
				label: 'סדר השורות',
				before: beforeOrder,
				after: order
			}
		};
	},

	// שחזור מצב קודם / הבא (אחורה / קדימה) — תמונה, מלל, תפקיד או סדר
	restore: async ({ request, locals }) => {
		const { user: me, jwt } = await requireSuperAdmin(locals);
		const form = await request.formData();
		let payload: any;
		try {
			payload = JSON.parse(String(form.get('payload') ?? '{}'));
		} catch {
			return fail(400, { error: 'נתוני שחזור לא תקינים' });
		}
		if (payload?.kind === 'order') {
			const order = Array.isArray(payload.snapshot)
				? payload.snapshot.filter((id: unknown): id is string => typeof id === 'string' && (!!getSite(id) || isValidCustomSiteId(id)))
				: [];
			try {
				await setSiteAdminsOrder(jwt, order);
			} catch (e) {
				console.error('site-admins restore order failed:', e);
				return fail(502, { error: 'שחזור הסדר נכשל — נסו שוב' });
			}
			return { restored: true, kind: 'order', order };
		}
		const siteId = String(payload?.siteId ?? '');
		if (!getSite(siteId) && !isValidCustomSiteId(siteId)) {
			return fail(400, { error: 'אתר לא מוכר' });
		}
		const snapshot = payload?.snapshot ?? null;
		try {
			if (!snapshot) {
				await removeSiteAdmin(jwt, siteId);
			} else {
				await setSiteAdmin(jwt, siteId, {
					...snapshot,
					updatedAt: new Date().toISOString(),
					updatedBy: me.email ?? ''
				});
			}
		} catch (e) {
			console.error('site-admins restore failed:', e);
			return fail(502, { error: 'השחזור בשרת המשותף נכשל — נסו שוב' });
		}
		return { restored: true, kind: 'site', siteId };
	}
};
