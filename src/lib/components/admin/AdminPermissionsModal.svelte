<script lang="ts">
	import { onMount } from 'svelte';
	import { SITES } from '$lib/sitesData';
	import { SITE_PREDEFINED_ROLES, type StrapiUserItem } from '$lib/networkRoles';

	export interface InspectAdminTarget {
		name: string;
		email: string;
		phone?: string;
		avatar?: string;
		appRole?: string;
		/** באילו אתרים בטבלת אודותינו האדמין הזה רשום */
		aboutSiteNames?: string[];
	}

	let {
		target,
		onclose,
		onupdated
	}: {
		target: InspectAdminTarget;
		onclose: () => void;
		onupdated?: (nextRole: string) => void;
	} = $props();

	let loading = $state(false);
	let liveUser = $state<StrapiUserItem | null>(null);
	let savedRole = $state<string | null>(null);
	let selectedRole = $state('');
	let saving = $state(false);
	let fetchErr = $state('');
	let saveMsg = $state<{ ok: boolean; text: string } | null>(null);

	onMount(async () => {
		const q = target.email?.trim() || target.phone?.trim() || target.name?.trim();
		if (!q || target.appRole) return;
		loading = true;
		try {
			const res = await fetch(`/api/network-users?q=${encodeURIComponent(q)}`);
			if (!res.ok) throw new Error();
			const body = (await res.json()) as { data?: StrapiUserItem[] };
			const list = body.data ?? [];
			const em = target.email?.trim().toLowerCase();
			liveUser =
				(em ? list.find((u) => u.email?.trim().toLowerCase() === em) : null) ??
				list[0] ??
				null;
		} catch {
			fetchErr = 'לא הצלחנו לשלוף את התפקיד העדכני מ-Strapi';
		} finally {
			loading = false;
		}
	});

	const appRole = $derived(savedRole ?? liveUser?.appRole ?? target.appRole ?? '');
	const isOwner = $derived(target.email?.trim().toLowerCase() === 'yahavanter@gmail.com');
	const isSuper = $derived(appRole === 'super_admin' || isOwner);
	const isSiteAdmin = $derived(
		!!appRole &&
			appRole !== 'user' &&
			appRole !== 'neighborhood_admin' &&
			appRole !== 'super_admin' &&
			/^[a-z0-9]+(?:_[a-z0-9]+)*_admin$/.test(appRole)
	);
	const canTeamAndVote = $derived(isSuper || isSiteAdmin || (target.aboutSiteNames?.length ?? 0) > 0);

	// תרגום app_role לשם אתר ותפקיד קריא בעברית
	const matchedSite = $derived.by(() => {
		if (!appRole || isSuper) return null;
		for (const [siteId, cfg] of Object.entries(SITE_PREDEFINED_ROLES)) {
			if (cfg.appRole === appRole) {
				const s = SITES.find((x) => x.id === siteId);
				return { siteName: s?.name ?? siteId, roleTitle: cfg.roleTitle };
			}
		}
		if (appRole.endsWith('_admin')) {
			const guessId = appRole.slice(0, -'_admin'.length);
			const s = SITES.find((x) => x.id === guessId);
			return { siteName: s?.name ?? guessId, roleTitle: appRole };
		}
		return null;
	});

	const aboutNames = $derived(target.aboutSiteNames ?? []);

	// רשימת אפשרויות הניהול לשינוי ישיר
	const roleOptions = $derived.by(() => {
		const opts: Array<{ value: string; label: string }> = [
			{ value: 'super_admin', label: '👑 super_admin — סופר-אדמין (כל האתרים)' }
		];
		const seen = new Set(['super_admin', 'user']);
		for (const [siteId, cfg] of Object.entries(SITE_PREDEFINED_ROLES)) {
			if (seen.has(cfg.appRole)) continue;
			seen.add(cfg.appRole);
			const s = SITES.find((x) => x.id === siteId);
			opts.push({ value: cfg.appRole, label: `${s?.name ?? siteId} (${cfg.appRole})` });
		}
		if (appRole && !seen.has(appRole)) {
			opts.push({ value: appRole, label: `${appRole} (תפקיד נוכחי)` });
		}
		opts.push({ value: 'user', label: '👤 user — משתמש רגיל (ללא הרשאות ניהול)' });
		return opts;
	});

	$effect(() => {
		if (!selectedRole && appRole) selectedRole = appRole;
	});

	async function updateRole(nextRole: string) {
		if (!target.email?.trim() || saving || isOwner || !nextRole) return;
		saving = true;
		saveMsg = null;
		try {
			const res = await fetch('/api/network-users', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: target.email, appRole: nextRole })
			});
			const body = await res.json().catch(() => ({}));
			if (!res.ok) throw new Error(body?.error || 'העדכון נכשל');
			savedRole = nextRole;
			selectedRole = nextRole;
			saveMsg = { ok: true, text: `עודכן בהצלחה ל-${nextRole}` };
			onupdated?.(nextRole);
		} catch (e: any) {
			saveMsg = { ok: false, text: e?.message || 'עדכון ההרשאה נכשל' };
		} finally {
			saving = false;
		}
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') onclose();
	}}
/>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
	class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
	role="presentation"
	onclick={(e) => {
		if (e.target === e.currentTarget) onclose();
	}}
>
	<div
		class="w-full max-w-md rounded-2xl border border-white/15 bg-[#12192a] text-white shadow-2xl overflow-hidden"
		dir="rtl"
		role="dialog"
		aria-modal="true"
		aria-label="הרשאות אדמין"
		tabindex="-1"
	>
		<!-- כותרת -->
		<div class="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
			<div class="flex items-center gap-2.5 min-w-0">
				{#if target.avatar}
					<img src={target.avatar} alt="" class="h-9 w-9 rounded-full object-cover border border-white/15 flex-shrink-0" />
				{:else}
					<div class="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-sm flex-shrink-0">🛡️</div>
				{/if}
				<div class="min-w-0">
					<h3 class="truncate text-sm font-black text-amber-300">{target.name || target.email || 'אדמין'}</h3>
					{#if target.email}
						<p class="truncate text-[11px] text-gray-400 font-mono" dir="ltr">{target.email}</p>
					{/if}
				</div>
			</div>
			<button
				type="button"
				onclick={onclose}
				class="rounded-lg p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
				aria-label="סגירה"
			>
				✕
			</button>
		</div>

		<!-- גוף -->
		<div class="space-y-3 p-4 text-xs">
			<!-- תפקיד ב-Strapi -->
			<div class="flex items-center justify-between rounded-xl border border-white/10 bg-[#1b2335] px-3.5 py-2.5">
				<span class="font-bold text-gray-300">תפקיד במערכת (Strapi):</span>
				{#if loading}
					<span class="text-sky-300">טוען…</span>
				{:else if isSuper}
					<span class="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 font-bold text-amber-300">
						👑 super_admin (סופר-אדמין)
					</span>
				{:else if appRole && appRole !== 'user'}
					<span class="rounded-full bg-purple-500/20 border border-purple-400/40 px-2.5 py-0.5 font-bold text-purple-200 font-mono" dir="ltr">
						{appRole}
					</span>
				{:else}
					<span class="rounded-full bg-gray-700/60 px-2.5 py-0.5 text-gray-300">
						{appRole || 'לא משויך (user)'}
					</span>
				{/if}
			</div>

			{#if fetchErr}
				<p class="text-[11px] text-amber-300">{fetchErr}</p>
			{/if}

			<!-- פירוט ההרשאות בפועל -->
			<div class="space-y-2 rounded-xl border border-white/10 bg-[#161e30] p-3">
				<p class="font-bold text-gray-200">הרשאות בפועל:</p>

				<div class="flex items-start gap-2">
					<span>{isSuper || matchedSite ? '✅' : '⚪'}</span>
					<div>
						<span class="font-bold text-white">ניהול אתר יעד: </span>
						{#if isSuper}
							<span class="text-amber-300">גישת סופר-אדמין בכל אתרי הרשת</span>
						{:else if matchedSite}
							<span class="text-emerald-300">{matchedSite.siteName}</span>
							<span class="text-gray-400"> ({matchedSite.roleTitle})</span>
						{:else}
							<span class="text-gray-400">אין תפקיד ניהול אתר פעיל ב-Strapi</span>
						{/if}
					</div>
				</div>

				<div class="flex items-start gap-2">
					<span>{canTeamAndVote ? '✅' : '❌'}</span>
					<div>
						<span class="font-bold text-white">יוצאים לחירות: </span>
						<span class={canTeamAndVote ? 'text-emerald-300' : 'text-gray-400'}>
							{canTeamAndVote ? 'גישה ללוח המשימות + רשות הצבעה בתקציב' : 'ללא הרשאת צוות או הצבעה'}
						</span>
					</div>
				</div>

				<div class="flex items-start gap-2">
					<span>{aboutNames.length ? '✅' : '➖'}</span>
					<div>
						<span class="font-bold text-white">עמוד אודותינו: </span>
						{#if aboutNames.length}
							<span class="text-sky-300">מופיע תחת {aboutNames.join(', ')}</span>
						{:else}
							<span class="text-gray-400">לא מופיע באודותינו (אדמין נוסף ללא דריסה)</span>
						{/if}
					</div>
				</div>
			</div>

			<!-- ניהול ושינוי ההרשאה ישירות -->
			{#if target.email && !isOwner}
				<div class="space-y-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
					<label for="perm-role-select" class="block font-bold text-amber-200">
						ניהול הרשאות (שינוי תפקיד ב-Strapi):
					</label>
					<div class="flex items-center gap-2">
						<select
							id="perm-role-select"
							bind:value={selectedRole}
							disabled={saving || loading}
							class="min-w-0 flex-1 rounded-lg border border-white/15 bg-[#1b2335] px-2.5 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
						>
							{#each roleOptions as opt (opt.value)}
								<option value={opt.value}>{opt.label}</option>
							{/each}
						</select>
						<button
							type="button"
							onclick={() => updateRole(selectedRole)}
							disabled={saving || loading || !selectedRole || selectedRole === appRole}
							class="flex-shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
						>
							{saving ? 'שומר…' : 'שמור'}
						</button>
					</div>
					{#if appRole && appRole !== 'user'}
						<button
							type="button"
							onclick={() => updateRole('user')}
							disabled={saving || loading}
							class="text-[11px] font-bold text-red-300 hover:text-red-200 disabled:opacity-40"
						>
							🗑️ הסר הרשאות ניהול (החזר ל-user)
						</button>
					{/if}
					{#if saveMsg}
						<p class="text-[11px] font-bold {saveMsg.ok ? 'text-emerald-300' : 'text-red-300'}">
							{saveMsg.ok ? '✓ ' : ''}{saveMsg.text}
						</p>
					{/if}
				</div>
			{:else if !target.email}
				<p class="text-[11px] text-gray-400">לא מוגדר אימייל לשורה זו — לא ניתן לנהל הרשאות Strapi מכאן.</p>
			{/if}
		</div>

		<div class="flex justify-end border-t border-white/10 px-4 py-2.5">
			<button
				type="button"
				onclick={onclose}
				class="rounded-xl bg-white/10 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/20"
			>
				סגור
			</button>
		</div>
	</div>
</div>
