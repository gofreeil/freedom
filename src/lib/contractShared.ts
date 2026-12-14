// ============================================================
// contractShared.ts — הלוגיקה הטהורה של דפי ההסכמים (/contracts)
//
// הסכם בין בעל הרשת למנהל של אתר, עם עריכה הדדית: כל צד יכול להציע נוסח חדש, והנוסח נכנס לתוקף
// (מחליף את הנוסח המוצג) רק אחרי ששני הצדדים חתמו עליו. המציע חותם בעצם ההצעה.
// הקובץ נטען גם בדפדפן — בלי מודולי server ובלי נוסח ההסכם עצמו.
// ============================================================

export type Party = 'platform' | 'site';
export const PARTIES: readonly Party[] = ['platform', 'site'];

export const PARTY_TITLE: Record<Party, string> = { platform: 'מנהל הפלטפורמה', site: 'מנהל האתר' };
export const PLATFORM_NAME = 'יהב אנטר';

export const otherParty = (p: Party): Party => (p === 'platform' ? 'site' : 'platform');

export interface Signature {
	/** האימייל של החשבון שחתם */
	email: string;
	/** שם החשבון שחתם */
	name: string;
	at: string;
}
export type Signatures = Partial<Record<Party, Signature>>;

export interface ContractVersion {
	n: number;
	text: string;
	signed: Signatures;
}

export interface Proposal {
	text: string;
	by: Party;
	at: string;
	/** הסבר קצר של המציע — מה השתנה ולמה */
	note: string;
	signed: Signatures;
}

export interface ContractState {
	/** מי שהוזמן לחתום מצד האתר לפני שמונה לאדמין. גובר על אימייל המינוי. */
	signer?: { email: string; name: string };
	current: ContractVersion;
	proposal: Proposal | null;
	/** נוסחים קודמים, החדש ראשון */
	history: (ContractVersion & { replacedAt: string })[];
}

export const CONTRACT_LIMITS = { text: 60_000, note: 300, history: 5 } as const;

export type Transition = { ok: true; state: ContractState } | { ok: false; message: string };
const bad = (message: string): Transition => ({ ok: false, message });

export const bothSigned = (s: Signatures): boolean => !!s.platform && !!s.site;

/** נוסח אחיד לשמירה ולהשוואה: סופי שורה, רווחים בסוף שורה, עד שורה ריקה אחת ברצף */
export function normalizeContractText(raw: unknown): string {
	return String(raw ?? '')
		.replace(/\r\n?/g, '\n')
		.split('\n')
		.map((l) => l.replace(/[ \t ]+$/g, ''))
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

export function initialState(text: string): ContractState {
	return { current: { n: 1, text: normalizeContractText(text), signed: {} }, proposal: null, history: [] };
}

/** מנהל האתר עוד לא חתם על שום נוסח — ההסכם עדיין טיוטה של מנהל הפלטפורמה */
export const isDraft = (state: ContractState): boolean =>
	!state.current.signed.site && state.history.length === 0 && !state.proposal;

/** חתימה על הנוסח הנוכחי */
export function signCurrent(state: ContractState, party: Party, sig: Signature): Transition {
	if (state.current.signed[party]) return bad('כבר חתמת על הנוסח הזה');
	return {
		ok: true,
		state: {
			...state,
			current: { ...state.current, signed: { ...state.current.signed, [party]: sig } },
		},
	};
}

/** הזמנת החותם מצד האתר לפי אימייל, בלי למנות אותו לאדמין. אימייל ריק = חזרה לאדמין המינוי. */
export function setSigner(state: ContractState, rawEmail: unknown, rawName: unknown): Transition {
	const typed = String(rawEmail ?? '').trim();
	// מתוך טקסט מודבק ("שם <a@b.com>") נלקחת הכתובת עצמה
	const email = typed.match(/[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:.]+/)?.[0]?.toLowerCase() ?? '';
	if (typed && !email) return bad('לא זיהינו כתובת אימייל. כתבו כתובת כמו name@gmail.com');
	const signed = state.current.signed.site;
	if (signed && signed.email !== email) {
		return bad('מנהל האתר כבר חתם על הנוסח, ולכן אי אפשר להחליף את החותם');
	}
	const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
	const { signer: _old, ...rest } = state;
	return { ok: true, state: email ? { ...rest, signer: { email, name } } : rest };
}

/** הצעת נוסח חדש. המציע חותם עליו בעצם ההצעה; הוא יופיע רק אחרי חתימת הצד השני. */
export function propose(state: ContractState, party: Party, rawText: unknown, rawNote: unknown, sig: Signature): Transition {
	if (state.proposal) return bad('כבר יש שינוי שממתין לחתימה — קודם מאשרים או מבטלים אותו');
	if (String(rawText ?? '').length > CONTRACT_LIMITS.text) return bad('הנוסח ארוך מדי');
	const text = normalizeContractText(rawText);
	if (!text) return bad('הנוסח ריק');
	if (text === state.current.text) return bad('לא בוצע שום שינוי בנוסח');
	const note = String(rawNote ?? '').replace(/\s+/g, ' ').trim().slice(0, CONTRACT_LIMITS.note);
	// טיוטה: כל עוד מנהל האתר לא חתם על כלום, מנהל הפלטפורמה מתקן את הנוסח ישירות
	if (party === 'platform' && isDraft(state)) {
		return { ok: true, state: { ...state, current: { n: state.current.n, text, signed: { platform: sig } } } };
	}
	return {
		ok: true,
		state: {
			...state,
			proposal: { text, by: party, at: sig.at, note, signed: { [party]: sig } },
		},
	};
}

/** חתימה על השינוי המוצע. כששני הצדדים חתומים — הוא הופך לנוסח התקף, והקודם עובר להיסטוריה. */
export function signProposal(state: ContractState, party: Party, sig: Signature): Transition {
	const p = state.proposal;
	if (!p) return bad('אין שינוי שממתין לחתימה');
	if (p.signed[party]) return bad('כבר חתמת על השינוי הזה');
	const signed = { ...p.signed, [party]: sig };
	if (!bothSigned(signed)) return { ok: true, state: { ...state, proposal: { ...p, signed } } };
	return {
		ok: true,
		state: {
			...state,
			proposal: null,
			current: { n: state.current.n + 1, text: p.text, signed },
			history: [{ ...state.current, replacedAt: sig.at }, ...state.history].slice(0, CONTRACT_LIMITS.history),
		},
	};
}

/** דחייה (הצד השני) או משיכה (המציע) — השינוי נמחק והנוסח התקף נשאר כמו שהוא */
export function dropProposal(state: ContractState): Transition {
	if (!state.proposal) return bad('אין שינוי שממתין לחתימה');
	return { ok: true, state: { ...state, proposal: null } };
}

// ---- השוואת נוסחים (לפי שורות) ----

export interface DiffLine { type: 'same' | 'add' | 'del'; text: string }

const lines = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);

/** מה נוסף ומה נמחק בין שני נוסחים, שורה-שורה (LCS). שורות ריקות לא נספרות. */
export function diffLines(before: string, after: string): DiffLine[] {
	const a = lines(before);
	const b = lines(after);
	const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
		}
	}
	const out: DiffLine[] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		if (a[i] === b[j]) { out.push({ type: 'same', text: a[i] }); i++; j++; }
		else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ type: 'del', text: a[i++] });
		else out.push({ type: 'add', text: b[j++] });
	}
	while (i < a.length) out.push({ type: 'del', text: a[i++] });
	while (j < b.length) out.push({ type: 'add', text: b[j++] });
	return out;
}

// ---- תצוגה ----

export interface ContractBlock { kind: 'title' | 'heading' | 'clause' | 'text'; num: string; text: string }

/** פירוק הנוסח לבלוקים: כותרת (השורה הראשונה), כותרת סעיף ("5. ..."), תת-סעיף ("5.1. ...") וטקסט */
export function contractBlocks(text: string): ContractBlock[] {
	return lines(text).map((l, idx): ContractBlock => {
		if (idx === 0) return { kind: 'title', num: '', text: l };
		const clause = l.match(/^(\d+\.\d+\.?)\s+(.*)$/);
		if (clause) return { kind: 'clause', num: clause[1], text: clause[2] };
		const heading = l.match(/^(\d+\.)\s+(.*)$/);
		if (heading) return { kind: 'heading', num: heading[1], text: heading[2] };
		const letter = l.match(/^([א-ת]['׳]?\.)\s+(.*)$/);
		if (letter) return { kind: 'clause', num: letter[1], text: letter[2] };
		return { kind: 'text', num: '', text: l };
	});
}
