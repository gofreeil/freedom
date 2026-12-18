<script lang="ts">
	// ============================================================
	// מרכז העבודה של צוות הרשת (/admin): משימות, דיווחי פעילות, סקירת צוות,
	// ובלשונית האחרונה — טבלת הרכזים (מועברת כ-children מהדף).
	// הלשונית והמשימה הפתוחה נשמרות בכתובת (?tab= / ?task=) — כך קישור למשימה
	// שנשלח בוואטסאפ פותח אותה ישירות.
	// ============================================================
	import { onMount, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { isOverdue, todayStr } from '$lib/teamBoard';
	import { pwa } from '$lib/pwa.svelte';
	import { TeamStore } from './teamStore.svelte';
	import TaskBoard from './TaskBoard.svelte';
	import TaskDrawer from './TaskDrawer.svelte';
	import GenieDelivery from './GenieDelivery.svelte';
	import ReportsFeed from './ReportsFeed.svelte';
	import TeamOverview from './TeamOverview.svelte';
	import GoogleCalendarPanel from './GoogleCalendarPanel.svelte';

	let { children }: { children?: Snippet } = $props();

	const store = new TeamStore();

	const TABS = [
		{ id: 'tasks', label: 'משימות', icon: '📋' },
		{ id: 'reports', label: 'דיווחי פעילות', icon: '📣' },
		{ id: 'overview', label: 'סקירת צוות', icon: '📊' },
		{ id: 'coordinators', label: 'מינוי רכזים', icon: '🛡️' }
	] as const;
	type Tab = (typeof TABS)[number]['id'];

	const isSuper = $derived(Boolean(page.data.user?.isSuperAdmin && store.me?.isSuper !== false));
	const visibleTabs = $derived(
		TABS.filter((t) => {
			if (t.id === 'tasks' || t.id === 'reports') return true;
			if (t.id === 'coordinators') return Boolean(children) && isSuper;
			return isSuper;
		})
	);

	const initialTab = page.url.searchParams.get('tab');
	let tab = $state<Tab>(
		TABS.some(
			(t) =>
				t.id === initialTab &&
				(t.id === 'tasks' || t.id === 'reports' || Boolean(page.data.user?.isSuperAdmin))
		)
			? (initialTab as Tab)
			: 'tasks'
	);
	let openTaskId = $state(page.url.searchParams.get('task') ?? '');
	let presetReportTask = $state('');

	// לחיצה על ההתראה בכותרת כשכבר ב-/admin: פותחת את המשימה
	$effect(() => {
		const t = page.url.searchParams.get('task');
		const tb = page.url.searchParams.get('tab');
		untrack(() => {
			if (t && t !== openTaskId) {
				openTaskId = t;
				tab = 'tasks';
			} else if (tb === 'reports' && tab !== 'reports') {
				tab = 'reports';
			}
		});
	});

	$effect(() => {
		if (!isSuper && (tab === 'coordinators' || tab === 'overview')) {
			tab = 'tasks';
		}
	});

	onMount(() => {
		store.load();
		return store.startPolling();
	});

	function syncUrl() {
		const url = new URL(page.url);
		if (tab === 'tasks') url.searchParams.delete('tab');
		else url.searchParams.set('tab', tab);
		if (openTaskId) url.searchParams.set('task', openTaskId);
		else url.searchParams.delete('task');
		if (url.search !== page.url.search) replaceState(url, page.state);
	}

	function setTab(t: Tab) {
		tab = t;
		syncUrl();
	}

	function openTask(id: string) {
		openTaskId = openTaskId === id && tab === 'tasks' ? '' : id;
		syncUrl();
	}

	function closeTask() {
		openTaskId = '';
		syncUrl();
	}

	function reportOn(taskId: string) {
		presetReportTask = taskId;
		openTaskId = '';
		setTab('reports');
	}

	function filterByAssignee(id: string) {
		Object.assign(store.filter, { scope: 'all', assignee: id, site: '', q: '' });
		setTab('tasks');
	}

	// ── תגיות "חדש" על הלשוניות ──
	const unreadTasks = $derived(store.loaded ? store.board.tasks.filter((t) => store.isTaskUnread(t)).length : 0);
	const newReports = $derived(
		store.loaded && tab !== 'reports'
			? store.board.reports.filter((r) => r.by !== store.me?.id && r.at > (store.seen.r || store.seen.base)).length
			: 0
	);
	const badge = (id: Tab) => (id === 'tasks' ? unreadTasks : id === 'reports' ? newReports : 0);

	// הפריט החדש ביותר: ההתראה בכותרת תיקח ישר אליו
	const unreadUrl = $derived.by(() => {
		if (!store.loaded) return '/admin';
		const latest = store.board.tasks
			.filter((t) => store.isTaskUnread(t))
			.sort((a, b) => store.lastOthersActivity(b).localeCompare(store.lastOthersActivity(a)))[0];
		if (latest) return `/admin?task=${encodeURIComponent(latest.id)}`;
		return newReports ? '/admin?tab=reports' : '/admin';
	});

	$effect(() => {
		if (store.loaded) {
			pwa.syncUnreadCount(unreadTasks + newReports, unreadUrl);
		}
	});

	const today = todayStr();
	const myOpen = $derived(
		store.board.tasks.filter((t) => t.status !== 'done' && t.assignees.includes(store.me?.id ?? ''))
	);
	const myOverdue = $derived(myOpen.filter((t) => isOverdue(t, today)).length);
	const myName = $derived(store.me ? store.member(store.me.id).name.split(' ')[0] : '');

	function onKeyDown(e: KeyboardEvent) {
		if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
			const el = e.target as HTMLElement | null;
			if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
			if (store.undoStack.length) {
				e.preventDefault();
				store.undo();
			}
		}
	}
</script>

<svelte:window onkeydown={onKeyDown} />

{#if store.loaded && store.me}
	<div class="-mt-3 mb-4 flex flex-wrap items-center justify-between gap-2 text-[14px] text-gray-400">
		<p>
			שלום {myName} 👋
			{#if myOpen.length}
				· יש לך
				<button type="button" onclick={() => filterByAssignee(store.me!.id)} class="font-bold text-sky-300 hover:underline">
					{myOpen.length} משימות פתוחות
				</button>
				{#if myOverdue}<span class="font-bold text-red-300">({myOverdue} באיחור)</span>{/if}
			{:else}
				· אין לך משימות פתוחות כרגע
			{/if}
		</p>
		{#if pwa.notifPermission !== 'unsupported'}
			<button
				type="button"
				onclick={() => void pwa.toggleAdminNotifications()}
				class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors {pwa.notifPermission === 'granted' && pwa.notifEnabled
					? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
					: pwa.notifPermission === 'denied'
						? 'border-rose-500/35 bg-rose-500/15 text-rose-200'
						: 'border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'}"
				title={pwa.notifPermission === 'denied' ? 'יש לאשר התראות בהגדרות הדפדפן' : 'קבלת התראות על משימות ודיווחים'}
			>
				<span aria-hidden="true">🔔</span>
				<span>
					{pwa.notifPermission === 'granted' && pwa.notifEnabled
						? 'התראות אפליקציה פעילות ✓'
						: pwa.notifPermission === 'denied'
							? 'התראות חסומות בדפדפן'
							: 'הפעל התראות באפליקציה'}
				</span>
			</button>
		{/if}
	</div>
{/if}

<!-- ── לשוניות ── -->
<div class="-mx-3 mb-4 overflow-x-auto px-3 sm:-mx-4 sm:px-4 [scrollbar-width:none]">
	<div class="flex min-w-max gap-1 border-b border-white/10" role="tablist" aria-label="אזורי ניהול">
		{#each visibleTabs as t (t.id)}
			<button
				type="button"
				role="tab"
				id="tab-{t.id}"
				aria-selected={tab === t.id}
				aria-controls="panel-{t.id}"
				onclick={() => setTab(t.id)}
				class="relative -mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[14px] font-bold whitespace-nowrap transition sm:px-4 sm:text-[15px] {tab === t.id
					? 'border-amber-400 text-white'
					: 'border-transparent text-gray-400 hover:text-gray-200'}"
			>
				<span aria-hidden="true">{t.icon}</span>
				{t.label}
				{#if badge(t.id)}
					<span class="rounded-full bg-sky-500 px-1.5 text-[11px] leading-5 font-black text-white" title="חדש בשבילך">{badge(t.id)}</span>
				{/if}
			</button>
		{/each}
	</div>
</div>

<div role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}" class="min-w-0 max-w-full overflow-x-hidden">
	{#if tab === 'coordinators' && isSuper && children}
		{@render children()}
	{:else if store.loadError && !store.loaded}
		<div class="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200">
			<p>{store.loadError}</p>
			<button type="button" onclick={() => store.load()} class="mt-2 rounded-lg border border-red-400/30 px-3 py-1 font-bold hover:bg-red-500/10">נסו שוב</button>
		</div>
	{:else if !store.loaded}
		<!-- שלד טעינה -->
		<div class="grid gap-3 lg:grid-cols-3" aria-hidden="true">
			{#each Array.from({ length: 3 }) as _, i (i)}
				<div class="space-y-2 rounded-2xl border border-white/10 bg-[#141c2f] p-3">
					<div class="h-5 w-24 animate-pulse rounded bg-white/10"></div>
					<div class="h-20 animate-pulse rounded-xl bg-[#1b2335]"></div>
					<div class="h-16 animate-pulse rounded-xl bg-[#1b2335]"></div>
				</div>
			{/each}
		</div>
		<p class="sr-only">טוען את לוח הצוות…</p>
	{:else if tab === 'tasks'}
		<TaskBoard {store} onopen={openTask} selectedTaskId={openTaskId} onclose={closeTask} onreport={reportOn} />
	{:else if tab === 'reports'}
		<ReportsFeed {store} presetTaskId={presetReportTask} onpresetused={() => (presetReportTask = '')} onopentask={openTask} />
	{:else if tab === 'overview' && isSuper}
		<TeamOverview {store} onfilter={filterByAssignee} />
	{/if}

	{#if store.loaded && (tab === 'tasks' || tab === 'reports')}
		<div class="mt-8 border-t border-white/10 pt-6">
			<GoogleCalendarPanel {store} onopentask={openTask} />
		</div>
	{/if}
</div>

{#if openTaskId && store.loaded && tab !== 'tasks'}
	<TaskDrawer {store} taskId={openTaskId} onclose={closeTask} onreport={reportOn} />
{/if}

{#if store.delivery}
	{#key store.delivery.key}
		<GenieDelivery title={store.delivery.title} to={store.delivery.to} ondone={() => (store.delivery = null)} />
	{/key}
{/if}

<!-- ── הודעות קצרות ── -->
<div class="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex justify-center px-4" aria-live="polite">
	{#if store.toast}
		<div
			class="pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-2 text-sm font-semibold shadow-2xl {store.toast.type === 'ok'
				? 'border-emerald-500/30 bg-emerald-950/95 text-emerald-100'
				: 'border-red-500/30 bg-red-950/95 text-red-100'}"
		>
			<span>{store.toast.msg}</span>
			{#if store.toast.canUndo && store.undoStack.length}
				<button
					type="button"
					onclick={() => store.undo()}
					class="rounded-lg border border-white/20 bg-white/10 px-2.5 py-0.5 text-xs font-bold text-white transition hover:bg-white/20"
				>
					↩ צעד חזור
				</button>
			{/if}
		</div>
	{/if}
</div>
