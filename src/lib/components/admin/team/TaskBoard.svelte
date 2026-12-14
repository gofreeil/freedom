<script lang="ts">
	// ============================================================
	// לשונית המשימות: הוספה מהירה, סינון, ותצוגת לוח (קנבן) או רשימה.
	// בלוח — גוררים כרטיס בין עמודות (במחשב); בנייד משנים סטטוס מתוך הכרטיס.
	// ============================================================
	import { SITES, getSite } from '$lib/sitesData';
	import {
		PRIORITIES,
		STATUSES,
		canEditTask,
		dueLabel,
		isOverdue,
		newId,
		priorityOf,
		statusOf,
		todayStr,
		waLink,
		type BoardTask,
		type TaskStatus
	} from '$lib/teamBoard';
	import type { TeamStore } from './teamStore.svelte';
	import TaskCard from './TaskCard.svelte';
	import TaskDrawer from './TaskDrawer.svelte';
	import MemberAvatar from './MemberAvatar.svelte';

	let {
		store,
		onopen,
		selectedTaskId = '',
		onclose,
		onreport
	}: {
		store: TeamStore;
		onopen: (id: string) => void;
		selectedTaskId?: string;
		onclose: () => void;
		onreport: (taskId: string) => void;
	} = $props();

	const today = todayStr();
	const DONE_RECENT_DAYS = 14;

	// ── תצוגה (נזכרת בדפדפן) ──
	let view = $state<'board' | 'list'>('list');
	let showAllDone = $state(false);
	let collapsedGroups = $state<Record<string, boolean>>({});
	$effect(() => {
		try {
			const v = localStorage.getItem('teamboard:view');
			if (v === 'list' || v === 'board') view = v;
		} catch {}
	});
	function setView(v: 'board' | 'list') {
		view = v;
		try {
			localStorage.setItem('teamboard:view', v);
		} catch {}
	}

	// ── הוספה מהירה ──
	const isSuper = $derived(Boolean(store.me?.isSuper));
	let newTitle = $state('');
	let newAssignee = $state<string | null>(null); // null = ברירת המחדל (לעצמי)
	let sendSmsOnCreate = $state(false);
	const defaultAssignee = $derived(store.me?.id ?? '');
	const assigneeValue = $derived(newAssignee ?? defaultAssignee);

	async function quickAdd(e: SubmitEvent) {
		e.preventDefault();
		const title = newTitle.trim();
		if (!title) {
			// בלי כפתור אפור ושקט: אומרים מה חסר ומחזירים את הסמן לשדה
			store.flash('err', 'כתבו מה צריך לעשות, ואז לחצו "הוספה"');
			document.getElementById('quick-task')?.focus();
			return;
		}
		const taskId = newId();
		const ok = store.run(
			{
				type: 'task.create',
				id: taskId,
				title,
				assignees: assigneeValue ? [assigneeValue] : [],
				siteId: store.filter.site && store.filter.site !== '__network' ? store.filter.site : ''
			},
			sendSmsOnCreate ? 'המשימה נוספה — שולח סמס תזכורת...' : 'המשימה נוספה — לחצו עליה כדי להוסיף פרטים',
			true,
			// השמירה נכשלה — הכותרת חוזרת לשדה (אלא אם כבר התחילו משימה חדשה)
			() => {
				if (!newTitle.trim()) newTitle = title;
			}
		);
		if (ok) {
			newTitle = '';
			if (sendSmsOnCreate) {
				const res = await store.sendSmsReminder(taskId);
				if (res.needPhone) {
					const p = prompt('נא להזין מספר טלפון נייד לקבלת סמס תזכורת:');
					if (p) await store.sendSmsReminder(taskId, p.trim());
				}
			}
		}
	}

	// ── סינון ──
	const f = $derived(store.filter);
	const filtered = $derived.by(() => {
		const me = store.me?.id ?? '';
		const q = f.q.trim().toLowerCase();
		return store.board.tasks.filter((t) => {
			if (f.scope === 'mine' && !t.assignees.includes(me)) return false;
			if (f.scope === 'created' && t.createdBy !== me) return false;
			if (f.scope === 'overdue' && !isOverdue(t, today)) return false;
			if (f.assignee === '__none' ? t.assignees.length > 0 : f.assignee && !t.assignees.includes(f.assignee))
				return false;
			if (f.site === '__network' ? !!t.siteId : f.site && t.siteId !== f.site) return false;
			if (q && !`${t.title}\n${t.description}`.toLowerCase().includes(q)) return false;
			return true;
		});
	});
	const filtering = $derived(f.scope !== 'all' || !!f.assignee || !!f.site || !!f.q.trim());

	const doneCutoff = new Date(Date.now() - DONE_RECENT_DAYS * 86_400_000).toISOString();
	const columns = $derived(
		STATUSES.map((s) => {
			let tasks = filtered.filter((t) => t.status === s.id).sort((a, b) => a.order - b.order);
			let hidden = 0;
			if (s.id === 'done' && !showAllDone) {
				const recent = tasks.filter((t) => (t.completedAt || t.updatedAt) >= doneCutoff);
				hidden = tasks.length - recent.length;
				tasks = recent;
			}
			return { ...s, tasks, hidden };
		})
	);

	const myOpen = $derived(
		store.board.tasks.filter((t) => t.status !== 'done' && t.assignees.includes(store.me?.id ?? '')).length
	);
	const overdueCount = $derived(store.board.tasks.filter((t) => isOverdue(t, today)).length);

	// ── גרירה בין עמודות ──
	let dragId = $state<string | null>(null);
	let dropAt = $state<{ status: TaskStatus; beforeId: string | null } | null>(null);

	function onDragStart(e: DragEvent, task: BoardTask) {
		dragId = task.id;
		if (e.dataTransfer) {
			e.dataTransfer.effectAllowed = 'move';
			e.dataTransfer.setData('text/plain', task.id);
		}
	}

	function onDragEnd() {
		dragId = null;
		dropAt = null;
	}

	function onDragOver(e: DragEvent, status: TaskStatus) {
		if (!dragId) return;
		e.preventDefault();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
		const cards = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-task-id]')];
		let beforeId: string | null = null;
		for (const c of cards) {
			const r = c.getBoundingClientRect();
			if (e.clientY < r.top + r.height / 2) {
				beforeId = c.dataset.taskId ?? null;
				break;
			}
		}
		if (dropAt?.status !== status || dropAt.beforeId !== beforeId) dropAt = { status, beforeId };
	}

	function onDrop(e: DragEvent, status: TaskStatus) {
		e.preventDefault();
		const id = dragId;
		const target = dropAt;
		onDragEnd();
		if (!id || !target || target.beforeId === id) return;
		store.run({ type: 'task.move', id, status, beforeId: target.beforeId });
	}

	// ── רשימה: באיחור קודם, אחר כך לפי תאריך יעד ועדיפות ──
	const PRIO_RANK: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
	const STATUS_RANK: Record<string, number> = { doing: 0, todo: 1, done: 2 };
	const listRows = $derived(
		[...filtered]
			.filter((t) => showAllDone || t.status !== 'done' || (t.completedAt || t.updatedAt) >= doneCutoff)
			.sort(
				(a, b) =>
					STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
					Number(isOverdue(b, today)) - Number(isOverdue(a, today)) ||
					(a.due || '9999').localeCompare(b.due || '9999') ||
					PRIO_RANK[a.priority] - PRIO_RANK[b.priority]
			)
	);
	const TABLE_ORDER: TaskStatus[] = ['doing', 'todo', 'done'];
	const tableGroups = $derived(
		TABLE_ORDER.map((sid) => {
			const meta = statusOf(sid);
			const tasks = listRows.filter((t) => t.status === sid);
			return { ...meta, tasks };
		})
	);

	const SCOPES = $derived(
		isSuper
			? ([
					{ id: 'all' as const, label: 'הכל' },
					{ id: 'mine' as const, label: 'שלי' },
					{ id: 'created' as const, label: 'פתחתי' },
					{ id: 'overdue' as const, label: 'באיחור' }
				] as const)
			: ([
					{ id: 'all' as const, label: 'המשימות שלי' },
					{ id: 'overdue' as const, label: 'באיחור' }
				] as const)
	);

	const CHIP =
		'rounded-full border px-3 py-1 text-[13px] font-semibold transition whitespace-nowrap';
	const SELECT =
		'rounded-lg border border-white/10 bg-[#1b2335] px-2 py-1.5 text-[13px] text-gray-200 focus:border-sky-500 focus:outline-none';
	const openByMember = $derived.by(() => {
		const map = new Map<string, number>();
		for (const t of store.board.tasks) {
			if (t.status === 'done') continue;
			for (const a of t.assignees) map.set(a, (map.get(a) ?? 0) + 1);
		}
		return map;
	});

	function selectMember(id: string) {
		const next = store.filter.assignee === id ? '' : id;
		store.filter.assignee = next;
		store.filter.scope = 'all';
		if (next) newAssignee = next;
	}
</script>

<!-- ── סרגל תקשורת וסינון מהיר עם האדמינים ── -->
{#if store.team.length}
	<div class="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
		<span class="shrink-0 text-[11px] font-bold text-gray-400 pl-1">צוות:</span>
		{#each store.team as m (m.id)}
			{@const active = f.assignee === m.id}
			{@const openCnt = openByMember.get(m.id) ?? 0}
			{@const wa = m.phone ? waLink(m.phone, `היי ${m.name}, `) : ''}
			<div
				class="flex shrink-0 items-center rounded-xl border transition {active
					? 'border-sky-400/60 bg-sky-500/20 text-white'
					: 'border-white/10 bg-[#141c2f] text-gray-300 hover:border-white/20'}"
			>
				<button
					type="button"
					onclick={() => selectMember(m.id)}
					title={active ? 'הסר סינון' : `סנן משימות ושייך משימה ל-${m.name}`}
					class="flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold cursor-pointer"
				>
					<MemberAvatar member={m} cls="h-5 w-5 text-[10px]" />
					<span>{m.name}</span>
					{#if openCnt > 0}
						<span class="rounded-full bg-white/10 px-1.5 text-[10px] font-black text-sky-300">{openCnt}</span>
					{/if}
				</button>
				{#if wa && m.phone}
					<a
						href="tel:{m.phone}"
						title={`חיוג אל ${m.name}`}
						aria-label={`חיוג אל ${m.name}`}
						class="border-r border-white/10 px-1.5 py-1 text-xs text-sky-400 hover:bg-sky-500/15 transition"
					>
						📞
					</a>
					<a
						href={wa}
						target="_blank"
						rel="noopener"
						title={`שלח הודעת וואטסאפ ל-${m.name}`}
						aria-label={`שלח וואטסאפ ל-${m.name}`}
						class="border-r border-white/10 px-2 py-1 text-xs text-emerald-400 hover:bg-emerald-500/15 rounded-l-xl transition"
					>
						💬
					</a>
				{/if}
			</div>
		{/each}
	</div>
{/if}

<!-- ── הוספה מהירה ── -->
<form onsubmit={quickAdd} class="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#161e30] p-2.5">
	<label for="quick-task" class="sr-only">משימה חדשה</label>
	<input
		id="quick-task"
		bind:value={newTitle}
		maxlength="200"
		autocomplete="off"
		placeholder="＋ משימה חדשה — מה צריך לעשות?"
		class="min-w-0 flex-[1_1_16rem] rounded-xl border border-white/10 bg-[#0b1220] px-3 py-2.5 text-[15px] text-white placeholder:text-gray-500 focus:border-sky-500 focus:outline-none"
	/>
	{#if isSuper}
		<label for="quick-assignee" class="sr-only">אחראי/ת</label>
		<select
			id="quick-assignee"
			value={assigneeValue}
			onchange={(e) => (newAssignee = (e.currentTarget as HTMLSelectElement).value)}
			class="{SELECT} flex-[0_1_12rem] py-2.5"
		>
			{#if store.me}
				<option value={store.me.id}>⭐ לעצמי ({store.me.name})</option>
			{/if}
			<option value="">👤 ללא אחראי</option>
			{#each store.team as m (m.id)}
				{#if m.id !== store.me?.id}
					<option value={m.id}>{m.name}</option>
				{/if}
			{/each}
		</select>
	{/if}

	<label class="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-200/90 cursor-pointer select-none rounded-xl bg-amber-500/10 border border-amber-500/25 hover:bg-amber-500/20 transition whitespace-nowrap" title="קבלת סמס תזכורת מיד עם יצירת המשימה">
		<input type="checkbox" bind:checked={sendSmsOnCreate} class="rounded border-amber-400 text-amber-500 focus:ring-amber-400 cursor-pointer" />
		<span>💬 סמס תזכורת</span>
	</label>

	<button
		type="submit"
		class="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-5 py-2.5 text-sm font-black text-white transition hover:opacity-90 cursor-pointer"
	>
		הוספה
	</button>
</form>

<!-- ── סינון ותצוגה ── -->
<div class="mb-4 flex flex-wrap items-center gap-2">
	<div class="flex flex-wrap gap-1.5" role="group" aria-label="סינון מהיר">
		{#each SCOPES as s (s.id)}
			<button
				type="button"
				onclick={() => (store.filter.scope = s.id)}
				aria-pressed={f.scope === s.id}
				class="{CHIP} {f.scope === s.id
					? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
					: 'border-white/10 bg-[#1b2335] text-gray-300 hover:bg-[#272f3f]'}"
			>
				{s.label}
				{#if s.id === 'mine' && myOpen}<span class="ms-1 text-sky-300">{myOpen}</span>{/if}
				{#if s.id === 'overdue' && overdueCount}<span class="ms-1 text-red-300">{overdueCount}</span>{/if}
			</button>
		{/each}
	</div>

	{#if isSuper}
		<label for="f-assignee" class="sr-only">אחראי/ת</label>
		<select id="f-assignee" bind:value={store.filter.assignee} class={SELECT}>
			<option value="">כל האחראים</option>
			<option value="__none">ללא אחראי</option>
			{#each store.team as m (m.id)}
				<option value={m.id}>{m.name}</option>
			{/each}
		</select>

		<label for="f-site" class="sr-only">אתר</label>
		<select id="f-site" bind:value={store.filter.site} class={SELECT}>
			<option value="">כל האתרים</option>
			<option value="__network">כלל הרשת</option>
			{#each SITES as s (s.id)}
				<option value={s.id}>{s.name}</option>
			{/each}
		</select>
	{/if}

	<label for="f-q" class="sr-only">חיפוש</label>
	<input
		id="f-q"
		type="search"
		bind:value={store.filter.q}
		placeholder="🔍 חיפוש"
		class="{SELECT} w-36 placeholder:text-gray-500"
	/>

	{#if filtering}
		<button
			type="button"
			onclick={() => Object.assign(store.filter, { scope: 'all', assignee: '', site: '', q: '' })}
			class="text-[13px] font-semibold text-gray-400 underline-offset-2 hover:text-white hover:underline"
		>
			ניקוי
		</button>
	{/if}

	<div class="ms-auto flex items-center gap-2">
		{#if store.undoStack.length}
			<button
				type="button"
				onclick={() => store.undo()}
				title="ביטול פעולה אחרונה ({store.undoStack[store.undoStack.length - 1].label}) · Ctrl+Z"
				class="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/15 px-2.5 py-1.5 text-[12px] font-bold text-sky-200 transition hover:bg-sky-500/25"
			>
				↩ צעד חזור
			</button>
		{/if}
		<div class="flex overflow-hidden rounded-lg border border-white/10" role="group" aria-label="תצוגה">
		<button
			type="button"
			onclick={() => setView('list')}
			aria-pressed={view === 'list'}
			class="px-3 py-1.5 text-[13px] font-semibold transition cursor-pointer {view === 'list' ? 'bg-white/15 text-white' : 'text-gray-400 hover:bg-[#1b2335]'}"
		>
			☰ טבלה
		</button>
		<button
			type="button"
			onclick={() => setView('board')}
			aria-pressed={view === 'board'}
			class="px-3 py-1.5 text-[13px] font-semibold transition cursor-pointer {view === 'board' ? 'bg-white/15 text-white' : 'text-gray-400 hover:bg-[#1b2335]'}"
		>
			▦ לוח
		</button>
		</div>
	</div>
</div>

{#if !store.board.tasks.length}
	<div class="rounded-2xl border border-dashed border-white/15 bg-[#141c2f] p-8 text-center">
		<p class="text-3xl" aria-hidden="true">🗂️</p>
		<p class="mt-2 font-bold text-white">עוד אין משימות בלוח</p>
		<p class="mt-1 text-sm text-gray-400">
			כתבו משימה בשורה למעלה ובחרו אחראי/ת. אחר כך לחיצה על הכרטיס פותחת פרטים, תאריך יעד, רשימת תיוג ושרשור עדכונים.
		</p>
	</div>
{:else if view === 'board'}
	<!-- ── לוח: 3 עמודות מאוזנות ── -->
	<div class="-mx-4 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto px-4 pb-2 lg:mx-0 lg:grid lg:grid-cols-3 lg:items-start lg:overflow-visible lg:px-0">
		{#each columns as col (col.id)}
			<section
				aria-label={col.label}
				class="flex w-[86%] sm:w-[48%] flex-shrink-0 snap-start flex-col rounded-2xl border bg-[#141c2f] p-3 transition lg:w-auto {dropAt?.status === col.id
					? 'border-sky-500/50 bg-sky-500/[0.04]'
					: 'border-white/10'}"
				ondragover={(e) => onDragOver(e, col.id)}
				ondrop={(e) => onDrop(e, col.id)}
			>
				<header class="mb-2.5 flex items-center gap-2 px-1">
					<span class="text-base" aria-hidden="true">{col.icon}</span>
					<h3 class="text-[15px] font-black text-white">{col.label}</h3>
					<span class="rounded-full bg-white/10 px-2 text-[12px] font-bold text-gray-300">{col.tasks.length}</span>
				</header>

				<div class="flex min-h-[4rem] flex-1 flex-col gap-2">
					{#each col.tasks as task (task.id)}
						{#if dropAt?.status === col.id && dropAt.beforeId === task.id && dragId !== task.id}
							<div class="h-1 rounded-full bg-sky-400" aria-hidden="true"></div>
						{/if}
						<TaskCard
							{task}
							{store}
							{onopen}
							ondragstart={onDragStart}
							ondragend={onDragEnd}
							dragging={dragId === task.id}
							selected={task.id === selectedTaskId}
						/>
						{#if selectedTaskId === task.id}
							<TaskDrawer {store} taskId={task.id} embedded {onclose} {onreport} />
						{/if}
					{/each}
					{#if dropAt?.status === col.id && dropAt.beforeId === null}
						<div class="h-1 rounded-full bg-sky-400" aria-hidden="true"></div>
					{/if}
					{#if !col.tasks.length && dropAt?.status !== col.id}
						<p class="py-3 text-center text-[12px] text-gray-500">
							{filtering ? 'אין משימות תואמות' : col.id === 'todo' ? 'ריק' : 'ריק · גררו משימה לכאן'}
						</p>
					{/if}
				</div>

				{#if col.id === 'done' && (col.hidden || showAllDone)}
					<button
						type="button"
						onclick={() => (showAllDone = !showAllDone)}
						class="mt-2 text-[12px] font-semibold text-gray-400 hover:text-white"
					>
						{showAllDone ? `הצגת ${DONE_RECENT_DAYS} הימים האחרונים בלבד` : `+ עוד ${col.hidden} שהושלמו מזמן`}
					</button>
				{/if}
			</section>
		{/each}
	</div>
	<p class="mt-2 hidden text-[12px] text-gray-500 lg:block">טיפ: גררו כרטיס בין העמודות כדי לעדכן סטטוס.</p>
{:else}
	<!-- ── טבלת משימות מקובצת בסגנון Linear / Monday ── -->
	<div class="space-y-3">
		{#each tableGroups as group (group.id)}
			{@const isCollapsed = collapsedGroups[group.id] ?? (group.id === 'done' && group.tasks.length === 0)}
			{#if group.tasks.length > 0 || group.id === 'done'}
				<section class="overflow-hidden rounded-2xl border border-white/10 bg-[#12192b]">
					<button
						type="button"
						onclick={() => (collapsedGroups[group.id] = !isCollapsed)}
						class="flex w-full items-center gap-2 border-b border-white/10 bg-[#161f36] px-3.5 py-2 text-start transition hover:bg-[#1b2540] cursor-pointer"
					>
						<span class="text-xs text-gray-400 transition-transform {isCollapsed ? '-rotate-90' : ''}" aria-hidden="true">▾</span>
						<span aria-hidden="true">{group.icon}</span>
						<span class="text-[13px] font-black text-white">{group.label}</span>
						<span class="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-gray-300">{group.tasks.length}</span>
						{#if group.id === 'done' && !group.tasks.length}
							<span class="ms-2 text-[11px] text-gray-500">אין משימות שהושלמו לאחרונה</span>
						{/if}
					</button>

					{#if !isCollapsed && group.tasks.length}
						<!-- כותרות עמודות בדסקטופ -->
						<div class="hidden border-b border-white/5 bg-[#0f1627] px-3 py-1.5 text-[11px] font-bold text-gray-400 lg:grid lg:grid-cols-[minmax(0,1fr)_8.5rem_6.5rem_14rem_6.5rem_4.5rem] lg:items-center lg:gap-2">
							<span>משימה</span>
							<span>סטטוס</span>
							<span>עדיפות</span>
							<span>אחראי ותקשורת</span>
							<span>תאריך יעד</span>
							<span class="text-center">הערות</span>
						</div>

						{#each group.tasks as task (task.id)}
							{@const st = statusOf(task.status)}
							{@const prio = priorityOf(task.priority)}
							{@const site = task.siteId ? getSite(task.siteId) : undefined}
							{@const overdue = isOverdue(task, today)}
							{@const editable = !!store.me && canEditTask(task, store.me)}
							{@const commentCount = task.entries.filter((e) => e.kind === 'comment').length}
							{@const unread = store.taskUnreadCount(task)}

							<div
								class="flex flex-col gap-1.5 border-b border-white/5 px-2.5 py-2.5 transition last:border-b-0 hover:bg-[#1a233a] sm:px-3 lg:grid lg:grid-cols-[minmax(0,1fr)_8.5rem_6.5rem_14rem_6.5rem_4.5rem] lg:items-center lg:gap-2 lg:py-2 {task.id === selectedTaskId ? 'bg-[#1a2644]' : ''}"
							>
								<!-- וי + כותרת (+ הערות בנייד) -->
								<div class="flex min-w-0 items-center gap-2">
									{#if editable}
										<button
											type="button"
											onclick={() =>
												store.run({
													type: 'task.update',
													id: task.id,
													patch: { status: task.status === 'done' ? 'todo' : 'done' }
												})}
											aria-label={task.status === 'done' ? 'החזרה ללביצוע' : 'סימון כהושלם'}
											title={task.status === 'done' ? 'החזרה ללביצוע' : 'סימון כהושלם'}
											class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-black transition cursor-pointer {task.status === 'done'
												? 'border-emerald-500 bg-emerald-500 text-white'
												: 'border-white/25 text-transparent hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300'}"
										>
											✓
										</button>
									{/if}
									<button
										type="button"
										onclick={() => onopen(task.id)}
										class="min-w-0 flex-1 truncate text-start text-[14px] font-semibold hover:underline cursor-pointer {task.status === 'done'
											? 'text-gray-400 line-through'
											: 'text-white'}"
										title={task.title}
									>
										{#if unread}
											<span class="me-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] font-black text-white" title="עדכונים חדשים">{unread}</span>
										{/if}
										{task.title}
									</button>
									{#if site}
										<span class="hidden max-w-[7rem] shrink-0 truncate rounded border border-white/10 bg-[#1b2335] px-1.5 py-0.5 text-[10.5px] text-gray-300 sm:inline-block" title={site.name}>{site.name}</span>
									{/if}
									<button
										type="button"
										onclick={() => onopen(task.id)}
										title="הערות ופרטים"
										class="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer lg:hidden {task.id === selectedTaskId
											? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
											: 'border-white/10 bg-[#0b1220] text-gray-300'}"
									>
										💬 {commentCount || ''}
									</button>
								</div>

								<!-- שורת פרטים משניים בנייד / תאי עמודות בדסקטופ -->
								<div class="flex flex-wrap items-center gap-1.5 ps-7 lg:contents">
									<!-- סטטוס -->
									<div class="shrink-0">
										{#if editable}
											<label class="sr-only" for="st-{task.id}">סטטוס</label>
											<select
												id="st-{task.id}"
												value={task.status}
												onchange={(e) =>
													store.run({
														type: 'task.update',
														id: task.id,
														patch: { status: (e.currentTarget as HTMLSelectElement).value as TaskStatus }
													})}
												class="w-full rounded-lg border border-white/10 bg-[#0b1220] px-1.5 py-0.5 text-[11.5px] font-semibold text-gray-200 focus:border-sky-500 focus:outline-none cursor-pointer lg:px-2 lg:py-1 lg:text-[12px]"
											>
												{#each STATUSES as s (s.id)}
													<option value={s.id}>{s.icon} {s.label}</option>
												{/each}
											</select>
										{:else}
											<span class="text-[12px] text-gray-300">{st.icon} {st.label}</span>
										{/if}
									</div>

									<!-- עדיפות -->
									<div class="shrink-0">
										{#if editable}
											<label class="sr-only" for="pr-{task.id}">עדיפות</label>
											<select
												id="pr-{task.id}"
												value={task.priority}
												onchange={(e) =>
													store.run({
														type: 'task.update',
														id: task.id,
														patch: { priority: (e.currentTarget as HTMLSelectElement).value as BoardTask['priority'] }
													})}
												class="w-full rounded-lg border border-white/10 bg-[#0b1220] px-1.5 py-0.5 text-[11.5px] font-semibold text-gray-200 focus:border-sky-500 focus:outline-none cursor-pointer lg:py-1 lg:text-[12px]"
											>
												{#each PRIORITIES as p (p.id)}
													<option value={p.id}>{p.icon} {p.label}</option>
												{/each}
											</select>
										{:else}
											<span class="rounded border px-1.5 py-0.5 text-[11px] font-bold {prio.cls}">{prio.label}</span>
										{/if}
									</div>

									<!-- אחראי ותקשורת ישירה -->
									<div class="flex min-w-0 items-center gap-1.5">
										{#if task.assignees.length}
											{@const first = store.member(task.assignees[0])}
											<MemberAvatar member={first} cls="h-5 w-5 text-[9px] lg:h-6 lg:w-6 lg:text-[10px]" />
											<span class="min-w-0 max-w-[7rem] truncate text-[12px] font-medium text-gray-200 lg:max-w-none lg:text-[12.5px]">
												{first.name}{task.assignees.length > 1 ? ` +${task.assignees.length - 1}` : ''}
											</span>
											{@const contact = task.assignees.map((id) => store.member(id)).find((m) => m.id !== store.me?.id && (m.phone || m.email))}
											{#if contact?.phone}
												<a
													href="tel:{contact.phone}"
													title="חיוג אל {contact.name}"
													class="ms-auto rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[11px] text-sky-300 hover:bg-sky-500/20"
												>📞</a>
												<a
													href={waLink(contact.phone, `היי ${contact.name}, לגבי המשימה: ${task.title}`)}
													target="_blank"
													rel="noopener noreferrer"
													title="וואטסאפ אל {contact.name}"
													class="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
												>📲</a>
											{:else if contact?.email}
												<a
													href="mailto:{contact.email}?subject={encodeURIComponent('משימה: ' + task.title)}"
													title="מייל אל {contact.name}"
													class="ms-auto rounded-md border border-white/10 px-1.5 py-0.5 text-[11px] text-gray-300 hover:bg-[#272f3f]"
												>📧</a>
											{/if}
										{:else}
											<button
												type="button"
												onclick={() => onopen(task.id)}
												class="text-[12px] text-gray-500 hover:text-sky-300 cursor-pointer"
											>
												ללא אחראי
											</button>
										{/if}
									</div>

									<!-- תאריך יעד -->
									<div class="text-[11.5px] font-semibold lg:text-[12px] {overdue ? 'text-red-300' : 'text-gray-400'}">
										{task.due ? `📅 ${dueLabel(task.due, today)}` : '—'}
									</div>

									<!-- הערות / פתיחה בדסקטופ -->
									<div class="hidden justify-center lg:flex">
										<button
											type="button"
											onclick={() => onopen(task.id)}
											title="הערות ופרטים"
											class="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[12px] font-bold transition cursor-pointer {task.id === selectedTaskId
												? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
												: 'border-white/10 bg-[#0b1220] text-gray-300 hover:border-white/25 hover:text-white'}"
										>
											💬 {commentCount || ''}
										</button>
									</div>
								</div>
							</div>

							{#if selectedTaskId === task.id}
								<div class="border-b border-white/10 bg-[#0c1322] px-3 py-2">
									<TaskDrawer {store} taskId={task.id} embedded {onclose} {onreport} />
								</div>
							{/if}
						{/each}
					{/if}
				</section>
			{/if}
		{:else}
			<p class="p-6 text-center text-sm text-gray-400">אין משימות תואמות</p>
		{/each}
	</div>
	{#if !showAllDone}
		<button type="button" onclick={() => (showAllDone = true)} class="mt-2 text-[12px] font-semibold text-gray-400 hover:text-white cursor-pointer">
			הצגת גם משימות שהושלמו לפני יותר מ-{DONE_RECENT_DAYS} ימים
		</button>
	{/if}
{/if}
