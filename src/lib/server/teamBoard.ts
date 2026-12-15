// ============================================================
// לוח הצוות (/admin) — קריאה וכתיבה מול ה-Strapi המשותף.
//
// האחסון: GET/PUT /api/network-board (הרחבת users-permissions ב-community-backend).
// הבאקאנד רק שומר ומגן (צוות הרשת בלבד, compare-and-swap לפי rev); הלוגיקה —
// מה מותר ולמי — יושבת ב-lib/teamBoard.ts ומוחלת כאן לפני כל שמירה.
// אם מישהו אחר שמר בין הקריאה לכתיבה (409), קוראים שוב ומחילים את הפעולה מחדש.
// ============================================================
import { STRAPI_URL } from './strapiAuth';
import { getPublicSiteAdmins, normalizePhone, SITE_META_PREFIX } from './siteAdmins';
import { superAdminEmails } from './superAdmin';
import { gravatarUrl } from './gravatar';
import { displayAvatarUrl } from './avatarProxy';
import { friendlyName } from './strapiAuth';
import {
	applyOp,
	normalizeBoard,
	DEFAULT_COLUMNS,
	type Actor,
	type BoardData,
	type BoardOp,
	type Member,
	type Sheet
} from '$lib/teamBoard';
import { realStrapiJwt } from './viewAs';

function headers(jwt: string): Record<string, string> {
	return { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' };
}

export class BoardStorageError extends Error {
	constructor(
		message: string,
		public status = 502
	) {
		super(message);
	}
}

/** קריאת הלוח מהשרת המשותף */
export async function readBoard(jwt: string): Promise<{ board: BoardData; rev: number }> {
	const res = await fetch(`${STRAPI_URL}/api/network-board`, {
		headers: headers(jwt),
		signal: AbortSignal.timeout(10_000)
	});
	if (res.status === 401 || res.status === 403)
		throw new BoardStorageError('אין הרשאה ללוח הצוות — נסו להתנתק ולהתחבר מחדש', 403);
	if (!res.ok) throw new BoardStorageError(`שגיאה בטעינת הלוח (${res.status})`);
	const json = (await res.json()) as { data?: unknown; rev?: number };
	return { board: normalizeBoard(json.data), rev: Number(json.rev ?? 0) };
}

/** מה שמי שאינו בצוות רואה בטבלת המתנדבים של חירות TV (/api/tv-guest) */
export interface GuestSheet {
	columns: { id: string; label: string; kind: string; width: number }[];
	mine: { id: string; createdAt: string; mine: boolean; cells: Record<string, string> }[];
	others: number;
}

/** אותו חישוב כמו GET /api/network-board/guest בבאקאנד: העמודות הגלויות וכל השורות, "שלך" לפי האימייל */
function guestSheetOf(sheet: Sheet, email: string): GuestSheet {
	const columns = (sheet.columns.length ? sheet.columns : DEFAULT_COLUMNS).filter((c) => !c.hidden);
	const ids = new Set(columns.map((c) => c.id));
	const me = email.trim().toLowerCase();
	return {
		columns: columns.map((c) => ({ id: c.id, label: c.label, kind: c.kind, width: c.width ?? 0 })),
		mine: sheet.rows.map((r) => ({
			id: r.id,
			createdAt: r.createdAt,
			mine: !!me && r.createdBy.trim().toLowerCase() === me,
			cells: Object.fromEntries(Object.entries(r.cells).filter(([k]) => ids.has(k)))
		})),
		others: 0
	};
}

/**
 * טבלת המתנדבים כפי שהמשתמש/ת שבסשן רואה אותה. בדרך כלל — מהבאקאנד עם ה-JWT שלו/ה.
 * בצפייה "התחבר כ…" (viewAs.ts) אין JWT בשם האדם: קוראים את הלוח עם ה-JWT של המנהל/ת (קריאה בלבד)
 * ומחשבים כאן את מה שהאדם רואה, לפי האימייל שלו/ה — כך "שלך" מסמן את השורות שלו/ה ולא של המנהל/ת.
 */
export async function readGuestSheet(session: { user?: { email?: string | null; strapiJwt?: string } } | null): Promise<GuestSheet> {
	const email = session?.user?.email ?? '';
	const adminJwt = realStrapiJwt();
	if (adminJwt !== null) {
		if (!adminJwt) throw new BoardStorageError('לחשבון שלך חסר אישור מול השרת המשותף — לחצו "חזרה", התנתקו והתחברו מחדש', 401);
		const { board } = await readBoard(adminJwt);
		return guestSheetOf(board.sheet, email);
	}
	const jwt = session?.user?.strapiJwt;
	if (!jwt) throw new BoardStorageError('צריך להתחבר', 401);
	const res = await fetch(`${STRAPI_URL}/api/network-board/guest`, {
		headers: { Authorization: `Bearer ${jwt}` },
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new BoardStorageError(`שגיאה בטעינה (${res.status})`);
	return (await res.json()) as GuestSheet;
}

/**
 * ה-JWT לקריאת לוח הצוות — מסמך אחד שזהה לכל חבר/ת צוות; ה-API מסנן אותו לפי מי שבסשן.
 * בצפייה בשם אדם אחר: של המנהל/ת האמיתי/ת (קריאה בלבד — כל כתיבה נחסמת ב-hook וב-write guard).
 */
export function teamReadJwt(session: { user?: { strapiJwt?: string } } | null): string {
	return realStrapiJwt() ?? session?.user?.strapiJwt ?? '';
}

/** מחיל פעולה ושומר. זורק BoardError (קלט/הרשאה) או BoardStorageError (שרת). */
export async function mutateBoard(
	jwt: string,
	op: BoardOp,
	actor: Actor
): Promise<{ board: BoardData; rev: number }> {
	let serverErrors = 0;
	for (let attempt = 0; attempt < 5; attempt++) {
		const { board, rev } = await readBoard(jwt);
		applyOp(board, op, actor, new Date().toISOString());
		const body = JSON.stringify({ data: board, rev });
		let res: Response;
		try {
			res = await fetch(`${STRAPI_URL}/api/network-board`, {
				method: 'PUT',
				headers: headers(jwt),
				body,
				signal: AbortSignal.timeout(15_000)
			});
		} catch (e) {
			// timeout/רשת: לא מנסים שוב — לא ידוע אם הכתיבה הגיעה, ופעולה כמו תגובת אימוג'י הפיכה בכפל
			console.error(
				'[team-board] save request failed',
				JSON.stringify({ op: op.type, rev, attempt, bodyLen: body.length, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) })
			);
			throw new BoardStorageError('השרת המשותף לא ענה — נסו שוב בעוד רגע', 503);
		}
		if (res.status === 409) continue; // מישהו שמר בדיוק עכשיו — מנסים שוב על הגרסה החדשה
		if (!res.ok) {
			// סיכום מה נשלח (סוג הפעולה וגודל הלוח, לא תוכן) + תשובת השרת — כדי שהיומן יסביר את הכשל
			const detail = (await res.text().catch(() => '')).slice(0, 200);
			console.error(
				'[team-board] save failed',
				JSON.stringify({ op: op.type, status: res.status, rev, attempt, bodyLen: body.length, detail })
			);
			// 5xx של המאגר: ניסיון חוזר אחד על הגרסה העדכנית (קוראים מחדש ומחילים שוב)
			if (res.status >= 500 && serverErrors++ < 1) {
				await new Promise((r) => setTimeout(r, 1500));
				continue;
			}
			throw new BoardStorageError('השמירה בשרת המשותף נכשלה — נסו שוב');
		}
		const json = (await res.json()) as { rev?: number };
		return { board, rev: Number(json.rev ?? rev + 1) };
	}
	throw new BoardStorageError('הלוח עמוס כרגע — נסו שוב בעוד רגע', 503);
}

/**
 * רשימת חברי הצוות: הרכזים שמונו לאתרי הרשת (אדם אחד יכול לרכז כמה אתרים)
 * ובראשם הסופר-אדמינים. רכז בלי אימייל מזוהה כ-site:<siteId>.
 */
export async function teamRoster(board: BoardData): Promise<Member[]> {
	const { admins, order } = await getPublicSiteAdmins().catch(() => ({
		admins: {} as Awaited<ReturnType<typeof getPublicSiteAdmins>>['admins'],
		order: [] as string[]
	}));
	const pos = new Map(order.map((id, i) => [id, i]));
	const siteIds = Object.keys(admins).sort(
		(a, b) => (pos.get(a) ?? Infinity) - (pos.get(b) ?? Infinity)
	);

	const byId = new Map<string, Member>();
	for (const siteId of siteIds) {
		if (siteId.startsWith(SITE_META_PREFIX)) continue;
		const a = admins[siteId];
		if (!a?.adminName && !a?.adminEmail && !a?.phone) continue;
		const email = (a.adminEmail ?? '').trim().toLowerCase();
		const phoneNorm = normalizePhone(a.phone);
		const id = email || (phoneNorm ? `${phoneNorm}@phone.gofreeil.com` : `site:${siteId}`);
		const existing = byId.get(id);
		if (existing) {
			existing.siteIds.push(siteId);
			existing.phone ||= a.phone ?? '';
			continue;
		}
		byId.set(id, {
			id,
			email,
			name: a.adminName || friendlyName(null, email),
			role: a.role ?? '',
			phone: a.phone ?? '',
			avatar: displayAvatarUrl(siteId, a.avatarUrl) || (email ? gravatarUrl(email) : ''),
			siteIds: [siteId],
			isSuper: false
		});
	}

	const supers: Member[] = superAdminEmails().map((email) => {
		const m = byId.get(email);
		byId.delete(email);
		const known = board.people[email];
		return {
			id: email,
			email,
			name: m?.name || known?.name || friendlyName(null, email),
			role: m?.role || 'מנהל הרשת',
			phone: m?.phone ?? '',
			avatar: m?.avatar || known?.image || gravatarUrl(email),
			siteIds: m?.siteIds ?? [],
			isSuper: true
		};
	});

	return [...supers, ...byId.values()];
}
