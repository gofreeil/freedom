// ============================================================
// contracts.ts — הסכמי שיתוף הפעולה של אתרי הרשת (/contracts)
//
// הסכם אחד לכל אתר, בין בעל הרשת (מנהל הפלטפורמה) למנהל שמונה לאתר (מנהל האתר).
//
// אחסון: ב-Strapi המשותף, ב-/api/network-contracts — מסמך אחד { [siteId]: state } עם rev.
//   הנתיב שרת-לשרת בלבד (STRAPI_TOKEN): לא ציבורי, ולא נגיש ב-JWT של משתמש. ההסכמים
//   כוללים פרטים מזהים וחתימות, ולכן לא נשמרים באוסף ציבורי (כמו items) ולא בקוד.
//   עד הפעולה הראשונה באתר אין לו רשומה, והדף מציג את התבנית (contractTemplate.ts).
//
// מי רואה הסכם של אתר: שני הצדדים שלו בלבד.
//   מנהל הפלטפורמה = סופר-אדמין (superAdmin.ts) — רואה את כל ההסכמים.
//   מנהל האתר      = מי שהאימייל שלו רשום במינוי של האתר (מפת site-admins).
// כל פעולה: קריאה טרייה ← מעבר טהור (contractShared.ts) ← כתיבה לפי rev, עם ניסיון חוזר ב-409.
// ============================================================

import { STRAPI_URL } from './strapiAuth';
import { isSuperAdmin } from './superAdmin';
import { buildManagedSiteRows, getPublicSiteAdmins, type SiteAdminsMap } from './siteAdmins';
import { contractTemplate } from './contractTemplate';
import {
	PARTIES,
	PLATFORM_NAME,
	dropProposal,
	initialState,
	propose,
	setSigner,
	signCurrent,
	signProposal,
	type ContractState,
	type Party,
	type Signature,
	type Signatures,
	type Transition
} from '$lib/contractShared';

export class ContractStorageError extends Error {}

const norm = (e: unknown) => String(e ?? '').trim().toLowerCase();

function headers(): Record<string, string> {
	const token = process.env.STRAPI_TOKEN ?? '';
	if (!token) throw new ContractStorageError('STRAPI_TOKEN לא מוגדר');
	return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

async function readStore(): Promise<{ data: Record<string, unknown>; rev: number }> {
	const res = await fetch(`${STRAPI_URL}/api/network-contracts`, {
		headers: headers(),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new ContractStorageError(`network-contracts GET failed: ${res.status}`);
	const json = (await res.json()) as { data?: unknown; rev?: number };
	const data = json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : {};
	return { data, rev: Number(json.rev ?? 0) };
}

function parseSigs(raw: unknown): Signatures {
	const out: Signatures = {};
	const o = (raw ?? {}) as Record<string, Record<string, unknown> | undefined>;
	for (const p of PARTIES) {
		const s = o[p];
		if (s && typeof s.at === 'string' && s.at) {
			out[p] = { email: String(s.email ?? ''), name: String(s.name ?? ''), at: s.at };
		}
	}
	return out;
}

/** מצב שמור → ContractState תקין, או null כשאין/פגום (ואז מוצגת התבנית) */
function parseState(raw: unknown): ContractState | null {
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const ef = raw as any;
	const cur = ef?.current;
	if (!cur || typeof cur.text !== 'string' || !cur.text) return null;
	const prop = ef.proposal;
	const signerEmail = norm(ef.signer?.email);
	return {
		...(signerEmail ? { signer: { email: signerEmail, name: String(ef.signer.name ?? '') } } : {}),
		current: { n: Number(cur.n) || 1, text: cur.text, signed: parseSigs(cur.signed) },
		proposal:
			prop && typeof prop.text === 'string' && (prop.by === 'platform' || prop.by === 'site')
				? {
						text: prop.text,
						by: prop.by,
						at: String(prop.at ?? ''),
						note: String(prop.note ?? ''),
						signed: parseSigs(prop.signed)
					}
				: null,
		history: Array.isArray(ef.history)
			? ef.history
					// eslint-disable-next-line @typescript-eslint/no-explicit-any
					.filter((h: any) => h && typeof h.text === 'string')
					// eslint-disable-next-line @typescript-eslint/no-explicit-any
					.map((h: any) => ({
						n: Number(h.n) || 0,
						text: h.text,
						signed: parseSigs(h.signed),
						replacedAt: String(h.replacedAt ?? '')
					}))
			: []
	};
}

export interface ContractSite {
	id: string;
	name: string;
	url: string;
	/** שם מנהל האתר לפי המינוי, או '' כשעוד לא מונה */
	adminName: string;
	adminEmail: string;
}

/** האתרים שיש להם הסכם: כל אתרי הרשת המנוהלים (כולל תפקידים שנוצרו בפאנל), בלי הפורטל עצמו */
async function contractSites(): Promise<ContractSite[]> {
	const { admins } = await getPublicSiteAdmins();
	return buildManagedSiteRows(admins as unknown as SiteAdminsMap)
		.filter((s) => s.id !== 'portal')
		.map((s) => ({
			id: s.id,
			name: s.name,
			url: s.url,
			adminName: s.admin?.adminName?.trim() ?? '',
			adminEmail: norm(s.admin?.adminEmail)
		}));
}

function partyOf(email: string, site: ContractSite): Party | null {
	const e = norm(email);
	if (!e) return null;
	if (isSuperAdmin(e)) return 'platform';
	return site.adminEmail && site.adminEmail === e ? 'site' : null;
}

const stateFor = (site: ContractSite, raw: unknown): ContractState =>
	parseState(raw) ?? initialState(contractTemplate(site.name, site.url, site.adminName));

/** האתר כפי שההסכם רואה אותו: מי שהוזמן לחתום מחליף את אדמין המינוי (שלא יראה את ההסכם) */
const withSigner = (site: ContractSite, raw: unknown): ContractSite => {
	const signer = parseState(raw)?.signer;
	return signer ? { ...site, adminEmail: signer.email, adminName: signer.name } : site;
};

export type ContractStatus = 'no_admin' | 'needs_me' | 'waiting' | 'signed';

function statusOf(state: ContractState, party: Party, site: ContractSite): ContractStatus {
	const p = state.proposal;
	if (p) return p.signed[party] ? 'waiting' : 'needs_me';
	if (state.current.signed.platform && state.current.signed.site) return 'signed';
	if (party === 'platform' && !site.adminEmail) return 'no_admin';
	return state.current.signed[party] ? 'waiting' : 'needs_me';
}

export interface ContractListRow {
	site: ContractSite;
	party: Party;
	status: ContractStatus;
	version: number;
}

/** ההסכמים שהמשתמש צד להם: סופר-אדמין — כולם; מנהל אתר — של האתרים שלו. */
export async function listContractsFor(email: string): Promise<ContractListRow[]> {
	const sites = await contractSites();
	const { data } = await readStore();
	const mine = sites.flatMap((s) => {
		const site = withSigner(s, data[s.id]);
		const party = partyOf(email, site);
		return party ? [{ site, party }] : [];
	});
	return mine.map(({ site, party }) => {
		const state = stateFor(site, data[site.id]);
		return { site, party, status: statusOf(state, party, site), version: state.current.n };
	});
}

/** לכפתור בפרופיל: האם יש למשתמש הסכם כלשהו (מינוי, או הזמנה לחתום) */
export async function hasContracts(email: string): Promise<boolean> {
	if (isSuperAdmin(email)) return true;
	const e = norm(email);
	if (!e) return false;
	try {
		const sites = await contractSites();
		if (sites.some((s) => s.adminEmail === e)) return true;
		const { data } = await readStore();
		return sites.some((s) => withSigner(s, data[s.id]).adminEmail === e);
	} catch {
		return false;
	}
}

export interface ContractAccess {
	site: ContractSite;
	party: Party;
	state: ContractState;
}

/** ההסכם של אתר כפי שהמשתמש רשאי לראות אותו; null = האתר לא קיים או שאינו צד להסכם */
export async function getContract(email: string, siteId: string): Promise<ContractAccess | null> {
	const found = (await contractSites()).find((s) => s.id === siteId);
	if (!found) return null;
	const { data } = await readStore();
	const site = withSigner(found, data[found.id]);
	const party = partyOf(email, site);
	if (!party) return null;
	return { site, party, state: stateFor(site, data[site.id]) };
}

export type ContractAction = 'sign' | 'propose' | 'approve' | 'drop' | 'signer';
type Result = { ok: true } | { ok: false; status: number; message: string };

export async function runContractAction(
	user: { email: string; name: string },
	siteId: string,
	action: ContractAction,
	form: FormData
): Promise<Result> {
	const found = (await contractSites()).find((s) => s.id === siteId);
	if (!found) return { ok: false, status: 403, message: 'אין הרשאה' };
	if (action !== 'drop' && action !== 'signer' && form.get('agree') !== 'on') {
		return { ok: false, status: 400, message: 'יש לסמן את תיבת האישור כדי לחתום' };
	}

	for (let attempt = 0; attempt < 4; attempt++) {
		const { data, rev } = await readStore();
		const site = withSigner(found, data[found.id]);
		const party = partyOf(user.email, site);
		if (!party || (action === 'signer' && party !== 'platform')) {
			return { ok: false, status: 403, message: 'אין הרשאה' };
		}
		const state = stateFor(site, data[site.id]);
		const sig: Signature = {
			email: norm(user.email),
			name: party === 'platform' ? PLATFORM_NAME : user.name.trim() || site.adminName || norm(user.email),
			at: new Date().toISOString()
		};

		let t: Transition;
		if (action === 'signer') t = setSigner(state, form.get('email'), form.get('name'));
		else if (action === 'sign') t = signCurrent(state, party, sig);
		else if (action === 'propose') t = propose(state, party, form.get('text'), form.get('note'), sig);
		else if (action === 'approve') {
			// חותמים על הנוסח שהוצג בפועל — אם הוחלף בינתיים, לא חותמים בעיוורון
			if (state.proposal && String(form.get('at') ?? '') !== state.proposal.at) {
				return { ok: false, status: 409, message: 'השינוי המוצע התעדכן — רעננו את הדף וקראו אותו שוב' };
			}
			t = signProposal(state, party, sig);
		} else t = dropProposal(state);
		if (!t.ok) return { ok: false, status: 400, message: t.message };

		// כתיבה: כשל רשת / 5xx → ניסיון חוזר אחד (ה-PUT מוגן ב-rev, אז בטוח לחזור עליו).
		// כל כשל נרשם עם סיכום מה נשלח (אורכים בלבד — לא נוסח ההסכם עצמו).
		const body = JSON.stringify({ siteId: site.id, state: t.state, rev });
		const summary = {
			action,
			siteId: site.id,
			rev,
			hasSigner: !!t.state.signer,
			textLen: t.state.current.text.length,
			proposalLen: t.state.proposal?.text.length ?? 0,
			bodyLen: body.length
		};
		let res: Response | null = null;
		for (let w = 1; w <= 2; w++) {
			let detail = '';
			try {
				res = await fetch(`${STRAPI_URL}/api/network-contracts`, {
					method: 'PUT',
					headers: headers(),
					body,
					signal: AbortSignal.timeout(15_000)
				});
				if (res.status < 500) break;
				detail = (await res.text().catch(() => '')).slice(0, 200);
			} catch (e) {
				res = null;
				detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
			}
			console.error('[contracts] write failed', JSON.stringify({ ...summary, attempt: w, status: res?.status ?? 0, detail }));
			if (w < 2) await new Promise((r) => setTimeout(r, 1500));
		}
		if (!res) throw new ContractStorageError('network-contracts PUT: אין תשובה מהשרת');
		if (res.status === 409) continue; // חוזה אחר נשמר בדיוק עכשיו — מנסים שוב על הגרסה החדשה
		if (!res.ok) {
			if (res.status < 500) {
				console.error(
					'[contracts] write rejected',
					JSON.stringify({ ...summary, status: res.status, detail: (await res.text().catch(() => '')).slice(0, 200) })
				);
			}
			throw new ContractStorageError(`network-contracts PUT failed: ${res.status}`);
		}
		return { ok: true };
	}
	return { ok: false, status: 503, message: 'השרת עמוס כרגע — נסו שוב בעוד רגע' };
}
