<script lang="ts">
	// ============================================================
	// טבלת הרכזים הניתנת לעריכה — מוצגת לסופר-אדמין בדף /admin ("ניהול הרשת").
	// מאפשרת ניהול בשני כיוונים:
	// 1. לפי תפקידים ואתרים: בחירת משתמש מ-Strapi לכל תפקיד/אתר.
	// 2. לפי משתמשי הרשת: חיפוש בכל משתמשי ה-Strapi והכתרתם לתפקיד קיים/חדש.
	// ============================================================
	import { onMount, type ComponentProps } from 'svelte';
	import { deserialize } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import SiteAdminRow from '$lib/components/admin/SiteAdminRow.svelte';
	import NetworkUsersTab from '$lib/components/admin/NetworkUsersTab.svelte';
	import UserCrownModal from '$lib/components/admin/UserCrownModal.svelte';
	import NewFullRoleModal, { type CreatedFullRole } from '$lib/components/admin/NewFullRoleModal.svelte';
	import AdminPermissionsModal, { type InspectAdminTarget } from '$lib/components/admin/AdminPermissionsModal.svelte';
	import { SITE_ROWS_GRID_COLS } from '$lib/components/admin/sitesGrid';

	type Panel = {
		order: string[];
		sites: ComponentProps<typeof SiteAdminRow>['site'][];
		error: string;
	};

	let { panelData }: { panelData: Promise<Panel> } = $props();

	// מבט: 'sites' (לפי תפקידים ואתרים) או 'users' (כל משתמשי Strapi)
	let activeSubTab = $state<'sites' | 'users'>('sites');

	// מצב עריכה לטבלת האתרים
	let editMode = $state(false);

	// מודאל הכתרה, מודאל יצירת תפקיד שלם ומודאל צפייה בהרשאות
	let crownTargetSite = $state<any | null>(null);
	let inspectTarget = $state<InspectAdminTarget | null>(null);
	let showNewRoleModal = $state(false);
	let showNewFullRoleModal = $state(false);

	function aboutSiteNamesFor(email: string, name: string) {
		const em = email.trim().toLowerCase();
		const nm = name.trim();
		return sites
			.filter((s) => s.admin && ((em && s.admin.adminEmail?.trim().toLowerCase() === em) || (!em && nm && s.admin.adminName?.trim() === nm)))
			.map((s) => s.name);
	}

	function inspectSiteAdmin(site: any) {
		if (!site?.admin) return;
		const em = site.admin.adminEmail ?? '';
		const nm = site.admin.adminName ?? '';
		inspectTarget = {
			name: nm,
			email: em,
			phone: site.admin.phone ?? '',
			avatar: site.admin.avatar ?? '',
			aboutSiteNames: aboutSiteNamesFor(em, nm)
		};
	}

	function inspectNetworkUser(u: any) {
		const nm = u.nickname || u.username || u.email;
		inspectTarget = {
			name: nm,
			email: u.email ?? '',
			phone: u.phone ?? '',
			avatar: u.avatarUrl ?? '',
			appRole: u.appRole ?? 'user',
			aboutSiteNames: aboutSiteNamesFor(u.email ?? '', nm)
		};
	}

	// סדר האתרים
	const ORDER_KEY = 'admin:sitesOrder';
	let order = $state<string[]>([]);
	let orderError = $state('');

	// ── נתוני הטבלה מגיעים בזרימה ──────────────────────────────────────────
	let panel = $state<Panel | null>(null);
	let migrated = false;
	let seq = 0;
	$effect(() => {
		const mine = ++seq;
		panelData.then((p) => {
			if (mine !== seq) return;
			panel = p;
			if (p.order.length) order = p.order;
			migrateLegacyOrder(p.order);
		});
	});

	const sites = $derived.by(() => {
		const list = panel?.sites ?? [];
		if (!order.length) return list;
		const pos = new Map(order.map((id, i) => [id, i]));
		return [...list].sort((a, b) => (pos.get(a.id) ?? Infinity) - (pos.get(b.id) ?? Infinity));
	});

	function migrateLegacyOrder(serverOrder: string[]) {
		if (migrated || serverOrder.length) return;
		migrated = true;
		try {
			const saved = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]');
			const ids = Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
			if (!ids.length) return;
			order = ids;
			saveOrder(ids);
		} catch {}
	}

	// ── היסטוריית שינויים (אחורה / קדימה) — תמונה, מלל, תפקיד או סדר ──
	type HistoryEntry = {
		kind: 'site' | 'order';
		siteId?: string;
		label?: string;
		before: any;
		after: any;
	};
	const HISTORY_KEY = 'admin:networkHistory';
	let undoStack = $state<HistoryEntry[]>([]);
	let redoStack = $state<HistoryEntry[]>([]);
	let historyBusy = $state(false);
	let historyNotice = $state<{ ok: boolean; text: string } | null>(null);
	let noticeTimer: ReturnType<typeof setTimeout> | undefined;

	function flashHistory(ok: boolean, text: string) {
		historyNotice = { ok, text };
		clearTimeout(noticeTimer);
		if (ok) noticeTimer = setTimeout(() => (historyNotice = null), 3000);
	}

	onMount(() => {
		try {
			const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}');
			if (Array.isArray(saved.undo)) undoStack = saved.undo.slice(-15);
			if (Array.isArray(saved.redo)) redoStack = saved.redo.slice(-15);
		} catch {}
	});

	function saveHistory() {
		let u = undoStack.slice(-15);
		let r = redoStack.slice(-15);
		// אם יש תמונות כבדות ו-localStorage מתמלא, מקצצים צעדים ישנים עד שנכנס
		while (u.length || r.length) {
			try {
				localStorage.setItem(HISTORY_KEY, JSON.stringify({ undo: u, redo: r }));
				return;
			} catch {
				if (u.length >= r.length && u.length) u = u.slice(1);
				else if (r.length) r = r.slice(1);
				else return;
			}
		}
		try {
			localStorage.setItem(HISTORY_KEY, JSON.stringify({ undo: [], redo: [] }));
		} catch {}
	}

	function pushHistory(entry: HistoryEntry | null | undefined) {
		if (!entry) return;
		undoStack = [...undoStack.slice(-14), entry];
		redoStack = [];
		saveHistory();
	}

	async function stepHistory(dir: 'undo' | 'redo') {
		if (historyBusy) return;
		const src = dir === 'undo' ? undoStack : redoStack;
		const item = src[src.length - 1];
		if (!item) return;

		const snapshot = dir === 'undo' ? item.before : item.after;
		historyBusy = true;
		historyNotice = null;
		try {
			const body = new FormData();
			body.set('payload', JSON.stringify({ kind: item.kind, siteId: item.siteId, snapshot }));
			const res = await fetch('?/restore', {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body
			});
			const result = deserialize(await res.text());
			if (result.type === 'success') {
				if (dir === 'undo') {
					undoStack = undoStack.slice(0, -1);
					redoStack = [...redoStack.slice(-14), item];
				} else {
					redoStack = redoStack.slice(0, -1);
					undoStack = [...undoStack.slice(-14), item];
				}
				saveHistory();
				if (item.kind === 'order' && Array.isArray(snapshot)) {
					order = snapshot;
				}
				flashHistory(true, `${dir === 'undo' ? 'הוחזר' : 'שוחזר'}: ${item.label || item.siteId || 'שינוי'}`);
				await invalidateAll();
			} else {
				const errMsg = result.type === 'failure' && typeof result.data?.error === 'string'
					? result.data.error
					: 'השחזור נכשל — נסו שוב';
				flashHistory(false, errMsg);
			}
		} catch {
			flashHistory(false, 'שגיאת רשת בשחזור — נסו שוב');
		} finally {
			historyBusy = false;
		}
	}

	const nextUndo = $derived(undoStack[undoStack.length - 1]);
	const nextRedo = $derived(redoStack[redoStack.length - 1]);

	async function saveOrder(next: string[]) {
		orderError = '';
		try {
			const body = new FormData();
			body.set('order', JSON.stringify(next));
			const res = await fetch('?/order', {
				method: 'POST',
				headers: { 'x-sveltekit-action': 'true' },
				body
			});
			if (!res.ok) throw new Error(String(res.status));
			const parsed = deserialize(await res.text());
			if (parsed.type === 'success' && parsed.data?.historyEntry) {
				pushHistory(parsed.data.historyEntry as HistoryEntry);
			}
		} catch {
			orderError = 'שמירת הסדר נכשלה — נסו שוב';
		}
	}

	function move(index: number, dir: -1 | 1) {
		const next = sites.map((s) => s.id);
		const to = index + dir;
		if (to < 0 || to >= next.length) return;
		[next[index], next[to]] = [next[to], next[index]];
		order = next;
		saveOrder(next);
	}

	// עדכון מיידי של האתר ברשימה המקומית אחרי הכתרה
	function handleAssigned(result: { siteId: string; adminName: string; adminEmail: string; phone: string; role: string; showInAbout?: boolean; historyEntry?: any }) {
		if (result.showInAbout === false) {
			flashHistory(true, `${result.adminName} מונה כאדמין נוסף (גישת ניהול והצבעה, ללא הופעה באודותינו)`);
			return;
		}
		if (result.historyEntry) pushHistory(result.historyEntry);
		if (!panel) return;
		const target = panel.sites.find((s) => s.id === result.siteId);
		if (target) {
			target.admin = {
				...(target.admin ?? {}),
				adminName: result.adminName,
				adminEmail: result.adminEmail,
				phone: result.phone,
				role: result.role,
				avatar: result.historyEntry?.after?.avatarUrl ?? '',
				updatedAt: new Date().toISOString(),
				updatedBy: 'me'
			};
		}
	}

	function handleFullRoleCreated(res: CreatedFullRole) {
		if (!panel) return;
		const hasAdmin = !!(res.adminName || res.adminEmail || res.phone);
		const newRow = {
			...res.site,
			admin: hasAdmin
				? {
						adminName: res.adminName,
						adminEmail: res.adminEmail,
						phone: res.phone,
						role: res.role,
						communityId: res.communityId ?? '',
						avatar: res.avatar ?? '',
						updatedAt: new Date().toISOString(),
						updatedBy: 'me'
					}
				: null
		};
		panel = {
			...panel,
			sites: [...panel.sites, newRow]
		};
		if (order.length && !order.includes(res.site.id)) {
			const nextOrder = [...order, res.site.id];
			order = nextOrder;
			saveOrder(nextOrder);
		}
	}

	// ── הקפאת ההדר בגלילה (עוקף overflow-x: hidden ב-body ששובר sticky) ──
	let sectionEl = $state<HTMLElement | null>(null);
	let sentinelEl = $state<HTMLDivElement | null>(null);
	let headerEl = $state<HTMLDivElement | null>(null);
	let pinned = $state(false);
	let pinBox = $state({ left: 0, width: 0, height: 0 });

	function updatePin() {
		if (!sentinelEl || !headerEl || !sectionEl) {
			pinned = false;
			return;
		}
		const sRect = sentinelEl.getBoundingClientRect();
		const secRect = sectionEl.getBoundingClientRect();
		const h = headerEl.offsetHeight;
		const shouldPin = sRect.top <= 6 && secRect.bottom > h + 32;
		if (shouldPin) {
			const baseRect = sentinelEl.getBoundingClientRect();
			pinBox = { left: baseRect.left, width: baseRect.width, height: h };
			pinned = true;
		} else {
			pinned = false;
		}
	}

	const GRID_COLS = SITE_ROWS_GRID_COLS;
</script>

<svelte:window
	onscroll={updatePin}
	onresize={updatePin}
	ondragover={(e) => {
		if (e.dataTransfer?.types?.includes('Files')) {
			e.preventDefault();
		}
	}}
	ondrop={(e) => {
		if (e.dataTransfer?.types?.includes('Files')) {
			e.preventDefault();
		}
	}}
/>

<section bind:this={sectionEl} class="space-y-3">
	<!-- שורת כותרת ובורר תצוגה (לא מוקפאת) -->
	<div class="flex flex-wrap items-center justify-between gap-2.5">
		<h2 class="flex items-center gap-2 text-base font-black text-white sm:text-xl">
			<span aria-hidden="true">🛡️</span> צוות הרכזים והאדמינים
		</h2>

		<!-- בורר שתי התצוגות: לפי תפקידים / לפי משתמשי הרשת -->
		<div class="flex items-center rounded-xl border border-white/10 bg-[#161e30] p-1 text-xs">
			<button
				type="button"
				onclick={() => (activeSubTab = 'sites')}
				class="rounded-lg px-3 py-1.5 font-bold transition {activeSubTab === 'sites'
					? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
					: 'text-gray-400 hover:text-white'}"
			>
				🏢 לפי תפקידים ואתרים
			</button>
			<button
				type="button"
				onclick={() => (activeSubTab = 'users')}
				class="rounded-lg px-3 py-1.5 font-bold transition {activeSubTab === 'users'
					? 'bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow'
					: 'text-gray-400 hover:text-white'}"
			>
				👥 כלל משתמשי הרשת (Strapi)
			</button>
		</div>
	</div>

	{#if panel?.error}
		<p class="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-300">
			{panel.error}
		</p>
	{/if}

	{#if activeSubTab === 'sites'}
		<!-- סרגל פיצ'רים של ראש הטבלה — מוקפא בגלילה -->
		<div bind:this={sentinelEl} class="h-0 w-full" aria-hidden="true"></div>
		{#if pinned}
			<div style="height: {pinBox.height}px" aria-hidden="true"></div>
		{/if}
		<div
			bind:this={headerEl}
			style={pinned ? `position: fixed; top: 8px; left: ${pinBox.left}px; width: ${pinBox.width}px; z-index: 40;` : ''}
			class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 backdrop-blur-md transition-shadow {pinned
				? 'border-sky-400/25 bg-[#0e1726]/95 shadow-2xl shadow-black/50'
				: 'border-white/10 bg-[#141c2f]/95 shadow-sm'}"
		>
			<div class="flex flex-wrap items-center gap-2">
				<!-- חיצי אחורה וקדימה -->
				<div class="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0d1424] p-0.5">
					<button
						type="button"
						onclick={() => stepHistory('undo')}
						disabled={historyBusy || !nextUndo}
						title={nextUndo ? `אחורה (${undoStack.length}): ${nextUndo.label || nextUndo.siteId || 'שינוי'}` : 'אין שינוי קודם לביטול'}
						aria-label={nextUndo ? `אחורה: ${nextUndo.label || nextUndo.siteId || 'שינוי'}` : 'אין שינוי קודם לביטול'}
						class="flex h-8 w-8 items-center justify-center rounded-lg text-lg leading-none text-gray-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
					>
						↩
					</button>
					<button
						type="button"
						onclick={() => stepHistory('redo')}
						disabled={historyBusy || !nextRedo}
						title={nextRedo ? `קדימה (${redoStack.length}): ${nextRedo.label || nextRedo.siteId || 'שינוי'}` : 'אין שינוי לשחזור'}
						aria-label={nextRedo ? `קדימה: ${nextRedo.label || nextRedo.siteId || 'שינוי'}` : 'אין שינוי לשחזור'}
						class="flex h-8 w-8 items-center justify-center rounded-lg text-lg leading-none text-gray-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-30"
					>
						↪
					</button>
				</div>

				<div class="hidden h-5 w-px bg-white/10 sm:block" aria-hidden="true"></div>

				<!-- כפתורי פעולה -->
				<button
					type="button"
					onclick={() => (editMode = !editMode)}
					disabled={!panel}
					class="rounded-xl px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-40 {editMode
						? 'bg-gradient-to-r from-amber-500 to-pink-600 text-white shadow hover:opacity-90'
						: 'border border-white/10 bg-[#1b2335] text-gray-200 hover:bg-[#272f3f]'}"
				>
					{editMode ? '✓ סיום עריכה' : '✏️ עריכת פרטי קשר'}
				</button>

				<button
					type="button"
					onclick={() => (showNewRoleModal = true)}
					class="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/15 px-3.5 py-1.5 text-xs font-bold text-purple-200 transition hover:bg-purple-500/25"
				>
					<span>✨</span> מנה אדמין לתפקיד
				</button>

				<button
					type="button"
					onclick={() => (showNewFullRoleModal = true)}
					disabled={!panel}
					class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
				>
					<span>➕</span> הוסף תפקיד
				</button>
			</div>

			{#if historyNotice || orderError}
				<div class="flex items-center gap-2 text-xs font-bold">
					{#if historyNotice}
						<span class={historyNotice.ok ? 'text-emerald-300' : 'text-red-400'}>
							{historyNotice.ok ? '✓ ' : ''}{historyNotice.text}
						</span>
					{/if}
					{#if orderError}
						<span class="text-red-400">{orderError}</span>
					{/if}
				</div>
			{/if}
		</div>

		<!-- ── תצוגה 1: לפי תפקידים ואתרים ── -->
		<div class="overflow-x-auto rounded-2xl border border-white/10 bg-[#141c2f] p-3">
			{#if panel}
				<div class="grid items-center gap-x-2 gap-y-1" style={GRID_COLS}>
					{#each sites as site, i (site.id)}
						<SiteAdminRow
							{site}
							{editMode}
							canUp={i > 0}
							canDown={i < sites.length - 1}
							onmove={(dir) => move(i, dir)}
							oncrown={(s) => (crownTargetSite = s)}
							onhistory={pushHistory}
							oninspect={inspectSiteAdmin}
						/>
					{/each}
				</div>
			{:else}
				<!-- שלד טעינה -->
				<div class="grid items-center gap-x-2 gap-y-1" style={GRID_COLS} aria-hidden="true">
					{#each Array.from({ length: 12 }) as _, i (i)}
						<div class="mx-auto h-[86px] w-[86px] animate-pulse rounded-full bg-[#1b2335]"></div>
						<div class="h-9 animate-pulse rounded-lg bg-[#1b2335]"></div>
						<div class="h-9 animate-pulse rounded-lg bg-[#1b2335]"></div>
						<div class="flex items-center gap-2">
							<div class="h-[80px] w-[80px] animate-pulse rounded-xl bg-[#1b2335]"></div>
							<div class="h-4 w-24 animate-pulse rounded bg-[#1b2335]"></div>
						</div>
						<div class="mx-auto h-7 w-16 animate-pulse rounded-lg bg-[#1b2335]"></div>
						<div></div>
					{/each}
				</div>
				<p class="sr-only">טוען את רשימת האתרים…</p>
			{/if}
		</div>
	{:else}
		<!-- ── תצוגה 2: כלל משתמשי הרשת (Strapi) ── -->
		<NetworkUsersTab onassigned={handleAssigned} oninspect={inspectNetworkUser} />
	{/if}
</section>

{#if inspectTarget}
	<AdminPermissionsModal target={inspectTarget} onclose={() => (inspectTarget = null)} />
{/if}

<!-- מודאל הכתרת אדמין לאתר נבחר -->
{#if crownTargetSite}
	<UserCrownModal
		site={crownTargetSite}
		onclose={() => (crownTargetSite = null)}
		onassigned={(res) => {
			handleAssigned(res);
			crownTargetSite = null;
		}}
	/>
{/if}

<!-- מודאל יצירת תפקיד חדש -->
{#if showNewRoleModal}
	<UserCrownModal
		site={null}
		onclose={() => (showNewRoleModal = false)}
		onassigned={(res) => {
			handleAssigned(res);
			showNewRoleModal = false;
		}}
	/>
{/if}

<!-- מודאל הוספת תפקיד שלם (אתר + תיאור + אדמין) -->
{#if showNewFullRoleModal}
	<NewFullRoleModal
		existingIds={sites.map((s) => s.id)}
		onclose={() => (showNewFullRoleModal = false)}
		oncreated={(res) => {
			handleFullRoleCreated(res);
			showNewFullRoleModal = false;
		}}
	/>
{/if}
