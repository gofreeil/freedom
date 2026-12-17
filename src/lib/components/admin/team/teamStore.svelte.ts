// ============================================================
// המצב של לוח הצוות בדפדפן: הנתונים, תור הפעולות מול השרת, רענון ומעקב "חדש".
//
// כל פעולה מוחלת מיד על הלוח המקומי (applyOp — אותו קוד שהשרת מריץ), ונשלחת
// לשרת בתור לפי הסדר. כשהתור מתרוקן — הלוח מתחלף בגרסת השרת (שכוללת גם שינויים
// של אחרים). כשל = הודעה + טעינה מחדש, כך שהמסך לעולם לא נשאר עם שינוי שלא נשמר.
// ============================================================
import {
	applyOp,
	emptyBoard,
	normalizeBoard,
	BoardError,
	type Actor,
	type BoardData,
	type BoardOp,
	type BoardTask,
	type Member,
	type TaskPatch
} from '$lib/teamBoard';
import { isNetworkError } from '$lib/forms';

const POLL_MS = 30_000;
const MAX_UNDO = 15;

interface UndoEntry {
	label: string;
	undoOp: BoardOp;
}

function buildUndoEntry(board: BoardData, op: BoardOp): UndoEntry | null {
	switch (op.type) {
		case 'task.move': {
			const t = board.tasks.find((x) => x.id === op.id);
			if (!t) return null;
			const sameCol = board.tasks.filter((x) => x.status === t.status);
			const idx = sameCol.findIndex((x) => x.id === t.id);
			const prevBeforeId = idx >= 0 && idx + 1 < sameCol.length ? sameCol[idx + 1].id : null;
			if (t.status === op.status && prevBeforeId === op.beforeId) return null;
			return { label: 'העברת משימה', undoOp: { type: 'task.move', id: t.id, status: t.status, beforeId: prevBeforeId } };
		}
		case 'task.create':
			return { label: 'יצירת משימה', undoOp: { type: 'task.delete', id: op.id } };
		case 'task.update': {
			const t = board.tasks.find((x) => x.id === op.id);
			if (!t) return null;
			const patch: TaskPatch = {};
			if (op.patch.title !== undefined) patch.title = t.title;
			if (op.patch.description !== undefined) patch.description = t.description;
			if (op.patch.status !== undefined) patch.status = t.status;
			if (op.patch.priority !== undefined) patch.priority = t.priority;
			if (op.patch.assignees !== undefined) patch.assignees = [...t.assignees];
			if (op.patch.siteId !== undefined) patch.siteId = t.siteId;
			if (op.patch.due !== undefined) patch.due = t.due;
			return { label: 'עדכון משימה', undoOp: { type: 'task.update', id: t.id, patch } };
		}
		case 'check.add':
			return { label: 'הוספת סעיף', undoOp: { type: 'check.remove', taskId: op.taskId, id: op.id } };
		case 'check.toggle':
			return { label: 'סימון סעיף', undoOp: { type: 'check.toggle', taskId: op.taskId, id: op.id } };
		case 'check.remove': {
			const t = board.tasks.find((x) => x.id === op.taskId);
			const item = t?.checklist.find((c) => c.id === op.id);
			if (!item) return null;
			return { label: 'מחיקת סעיף', undoOp: { type: 'check.add', taskId: op.taskId, id: op.id, text: item.text } };
		}
		case 'comment.add':
			return { label: 'הוספת תגובה', undoOp: { type: 'comment.remove', taskId: op.taskId, id: op.id } };
		case 'report.add':
			return { label: 'הוספת דיווח', undoOp: { type: 'report.remove', id: op.id } };
		case 'report.react':
			return { label: 'תגובה לדיווח', undoOp: { type: 'report.react', id: op.id, emoji: op.emoji } };
		case 'report.reply':
			return { label: 'תגובה לדיווח', undoOp: { type: 'report.replyRemove', reportId: op.reportId, id: op.id } };
		case 'sheet.cell.set': {
			const row = board.sheet?.rows.find((r) => r.id === op.rowId);
			const prev = row?.cells[op.colId] ?? '';
			if (prev === op.value) return null;
			return { label: 'עריכת תא', undoOp: { type: 'sheet.cell.set', rowId: op.rowId, colId: op.colId, value: prev } };
		}
		case 'sheet.row.add':
			return { label: 'הוספת שורה', undoOp: { type: 'sheet.row.remove', id: op.id } };
		default:
			return null;
	}
}

interface Seen {
	/** הביקור הראשון — כל מה שקדם לו לא מסומן כחדש */
	base: string;
	/** משימה → מתי נפתחה לאחרונה */
	t: Record<string, string>;
	/** מתי נפתחה לשונית הדיווחים לאחרונה */
	r: string;
}

export class TeamStore {
	board = $state<BoardData>(emptyBoard());
	me = $state<Actor | null>(null);
	team = $state<Member[]>([]);
	loaded = $state(false);
	loadError = $state('');
	toast = $state<{ type: 'ok' | 'err'; msg: string; canUndo?: boolean } | null>(null);
	undoStack = $state<UndoEntry[]>([]);
	saving = $state(false);
	/** משימה שנמסרה הרגע למישהו אחר — מפעילה את אנימציית המסירה */
	delivery = $state<{ key: number; title: string; to: Member } | null>(null);
	seen = $state<Seen>({ base: '', t: {}, r: '' });
	/** סינון לוח המשימות — כאן ולא ברכיב, כדי שגם סקירת הצוות תוכל לכוון אליו */
	filter = $state({
		scope: 'all' as 'all' | 'mine' | 'created' | 'overdue',
		assignee: '',
		site: '',
		q: ''
	});

	#pending = 0;
	#chain: Promise<void> = Promise.resolve();
	#toastTimer: ReturnType<typeof setTimeout> | undefined;
	#poll: ReturnType<typeof setInterval> | undefined;

	/** חבר צוות לפי מזהה, כולל מי שכבר לא ברשימת הרכזים */
	member(id: string): Member {
		const m = this.team.find((x) => x.id === id);
		if (m) return m;
		const p = this.board.people[id];
		const siteMatch = /^site:/.test(id);
		return {
			id,
			email: siteMatch ? '' : id,
			name: p?.name || (siteMatch ? 'רכז/ת' : id.split('@')[0]),
			role: '',
			phone: '',
			avatar: p?.image ?? '',
			siteIds: [],
			isSuper: false
		};
	}

	async load(silent = false): Promise<void> {
		try {
			const res = await fetch('/api/team-board', { cache: 'no-store' });
			const json = (await res.json().catch(() => ({}))) as {
				error?: string;
				me?: Actor;
				team?: Member[];
				board?: unknown;
			};
			if (!res.ok) throw new Error(json.error || 'שגיאה בטעינת הלוח');
			// פעולה שנשלחה בינתיים — גרסת השרת כאן כבר לא עדכנית; התשובה שלה תביא את הנכונה
			if (this.#pending > 0) return;
			this.me = json.me ?? null;
			this.team = json.team ?? [];
			this.board = normalizeBoard(json.board);
			this.loadError = '';
			if (!this.me?.isSuper) {
				this.filter.assignee = '';
				this.filter.site = '';
			}
			if (!this.loaded) this.#initSeen();
			this.loaded = true;
		} catch (e) {
			if (!silent || !this.loaded)
				this.loadError = isNetworkError(e)
					? 'אין חיבור לשרת — לא הצלחנו לטעון את הלוח. בדקו את האינטרנט ורענו.'
					: e instanceof Error
						? e.message
						: 'שגיאה בטעינת הלוח';
		}
	}

	/** רענון תקופתי כשהלשונית גלויה — כך רואים שינויים של שאר הצוות בלי לרענן */
	startPolling(): () => void {
		const tick = () => {
			if (document.visibilityState === 'visible' && this.#pending === 0) this.load(true);
		};
		this.#poll = setInterval(tick, POLL_MS);
		document.addEventListener('visibilitychange', tick);
		return () => {
			clearInterval(this.#poll);
			document.removeEventListener('visibilitychange', tick);
		};
	}

	/**
	 * מחיל פעולה מיד ושולח לשרת. מחזיר false אם הפעולה נדחתה מקומית.
	 * onFail: נקרא כשהשמירה בשרת נכשלה (והלוח חזר לגרסת השרת) — כאן מחזירים לטופס את מה
	 * שהמשתמש הקליד, כדי שתקלת רשת לא תמחק לו דיווח או משימה שכתב.
	 */
	run(op: BoardOp, okMsg = '', recordUndo = true, onFail?: () => void): boolean {
		if (!this.me) return false;
		const undoEntry = recordUndo ? buildUndoEntry(this.board, op) : null;
		const assigneesBefore =
			op.type === 'task.update' ? [...(this.board.tasks.find((t) => t.id === op.id)?.assignees ?? [])] : [];
		try {
			applyOp(this.board, op, this.me, new Date().toISOString());
		} catch (e) {
			this.flash('err', e instanceof BoardError ? e.message : 'הפעולה נכשלה');
			// פעולה שנכשלה באמצע יכלה להשאיר שינוי חלקי על המסך — מסנכרנים מהשרת
			if (this.#pending === 0) this.load(true);
			return false;
		}
		if (undoEntry) {
			this.undoStack = [...this.undoStack.slice(-(MAX_UNDO - 1)), undoEntry];
			this.flash('ok', okMsg || undoEntry.label, true);
		}
		// ביטול (recordUndo=false) לא נחשב מסירה
		if (recordUndo && (op.type === 'task.create' || op.type === 'task.update')) {
			const task = this.board.tasks.find((t) => t.id === op.id);
			const to = task?.assignees.find((a) => a !== this.me?.id && !assigneesBefore.includes(a));
			if (task && to) this.delivery = { key: Date.now(), title: task.title, to: this.member(to) };
		}
		this.#pending++;
		this.saving = true;
		this.#chain = this.#chain.then(async () => {
			let fresh: BoardData | null = null;
			let failed = false;
			try {
				const res = await fetch('/api/team-board', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ op })
				});
				const json = (await res.json().catch(() => ({}))) as { error?: string; board?: unknown };
				if (!res.ok) throw new Error(json.error || 'השמירה נכשלה — נסו שוב');
				fresh = normalizeBoard(json.board);
			} catch (e) {
				failed = true;
				this.delivery = null; // לא נשמר — לא ממשיכים להראות "נמסר"
				const why = isNetworkError(e)
					? 'אין חיבור לשרת — השינוי לא נשמר. נסו שוב בעוד רגע.'
					: e instanceof Error && e.message
						? e.message
						: 'השמירה נכשלה — נסו שוב';
				this.flash('err', onFail ? `${why}${/[.!?]$/.test(why) ? '' : '.'} מה שכתבתם הוחזר לטופס.` : why);
			}
			this.#pending--;
			if (this.#pending === 0) {
				this.saving = false;
				if (failed) await this.load(true);
				else if (fresh) this.board = fresh;
			}
			if (failed) onFail?.();
			if (!failed && okMsg && !undoEntry) this.flash('ok', okMsg);
		});
		return true;
	}

	undo(): boolean {
		const entry = this.undoStack[this.undoStack.length - 1];
		if (!entry) return false;
		this.undoStack = this.undoStack.slice(0, -1);
		const ok = this.run(entry.undoOp, `בוטל: ${entry.label}`, false);
		if (ok) this.flash('ok', `בוטל: ${entry.label}`, this.undoStack.length > 0);
		return ok;
	}

	flash(type: 'ok' | 'err', msg: string, canUndo = false) {
		clearTimeout(this.#toastTimer);
		this.toast = { type, msg, canUndo };
		this.#toastTimer = setTimeout(() => (this.toast = null), canUndo ? 5000 : type === 'ok' ? 3000 : 5000);
	}

	async sendSmsReminder(
		taskId: string,
		customPhone?: string
	): Promise<{ ok: boolean; phone?: string; error?: string; needPhone?: boolean }> {
		try {
			const savedPhone =
				customPhone ||
				(typeof localStorage !== 'undefined'
					? localStorage.getItem('teamboard:admin_phone') ?? ''
					: '');
			const res = await fetch('/api/team-board/reminder', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ taskId, phone: savedPhone })
			});
			const json = (await res.json().catch(() => ({}))) as {
				ok?: boolean;
				phone?: string;
				error?: string;
				needPhone?: boolean;
			};
			if (res.ok && json.ok) {
				if (json.phone && typeof localStorage !== 'undefined') {
					localStorage.setItem('teamboard:admin_phone', json.phone);
				}
				this.flash('ok', `💬 סמס תזכורת נשלח בהצלחה ל-${json.phone}!`);
				return { ok: true, phone: json.phone };
			}
			if (json.needPhone) {
				return {
					ok: false,
					needPhone: true,
					error: json.error || 'נא להזין מספר טלפון לקבלת הסמס'
				};
			}
			this.flash('err', json.error || 'שליחת הסמס נכשלה');
			return { ok: false, error: json.error || 'שליחת הסמס נכשלה' };
		} catch (e) {
			const msg = isNetworkError(e)
				? 'אין חיבור לשרת — הסמס לא נשלח. נסו שוב בעוד רגע.'
				: e instanceof Error
					? e.message
					: 'שגיאת תקשורת בשליחת הסמס';
			this.flash('err', msg);
			return { ok: false, error: msg };
		}
	}

	// ── מעקב "חדש בשבילך" (בדפדפן הזה בלבד) ──

	#seenKey() {
		return `teamboard:seen:${this.me?.id ?? ''}`;
	}

	#initSeen() {
		const now = new Date().toISOString();
		try {
			const raw = JSON.parse(localStorage.getItem(this.#seenKey()) ?? 'null');
			if (raw && typeof raw.base === 'string') {
				this.seen = { base: raw.base, t: raw.t ?? {}, r: raw.r ?? raw.base };
				return;
			}
		} catch {}
		this.seen = { base: now, t: {}, r: now };
		this.#saveSeen();
	}

	#saveSeen() {
		try {
			// רק משימות שעדיין קיימות — שהרשומה לא תגדל לנצח
			const ids = new Set(this.board.tasks.map((t) => t.id));
			const t = Object.fromEntries(Object.entries(this.seen.t).filter(([id]) => ids.has(id)));
			localStorage.setItem(this.#seenKey(), JSON.stringify({ ...this.seen, t }));
		} catch {}
	}

	markTaskSeen(id: string) {
		this.seen.t[id] = new Date().toISOString();
		this.#saveSeen();
	}

	markReportsSeen() {
		this.seen.r = new Date().toISOString();
		this.#saveSeen();
	}

	/** מתי מישהו אחר נגע לאחרונה במשימה (יצירה, תגובה, שינוי) */
	lastOthersActivity(task: BoardTask): string {
		const me = this.me?.id;
		let last = task.createdBy !== me ? task.createdAt : '';
		for (const e of task.entries) if (e.by !== me && e.at > last) last = e.at;
		return last;
	}

	isTaskUnread(task: BoardTask): boolean {
		const last = this.lastOthersActivity(task);
		return !!last && last > (this.seen.t[task.id] ?? this.seen.base);
	}

	taskUnreadCount(task: BoardTask): number {
		const me = this.me?.id;
		const seenAt = this.seen.t[task.id] ?? this.seen.base;
		let count = 0;
		for (const e of task.entries) {
			if (e.by !== me && e.at > seenAt) count++;
		}
		if (count === 0 && task.createdBy !== me && task.createdAt > seenAt) return 1;
		return count;
	}
}
