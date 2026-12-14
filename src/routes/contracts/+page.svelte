<script lang="ts">
	// /contracts — מרכז ההסכמים של אתרי הרשת. ההרשאה והסינון ב-load.
	let { data } = $props();

	const STATUS = {
		signed: { label: '✅ חתום', cls: 'bg-emerald-500/20 text-emerald-300' },
		needs_me: { label: '✍️ מחכה לחתימתך', cls: 'bg-rose-500/20 text-rose-300' },
		waiting: { label: '⏳ מחכה לצד השני', cls: 'bg-amber-400/15 text-amber-300' },
		no_admin: { label: 'אין אימייל למנהל האתר', cls: 'bg-white/10 text-gray-300' }
	} as const;

	// מה שמחכה לי — ראשון
	const ORDER = { needs_me: 0, waiting: 1, no_admin: 2, signed: 3 } as const;
	const rows = $derived([...data.rows].sort((a, b) => ORDER[a.status] - ORDER[b.status]));
	const pending = $derived(data.rows.filter((r) => r.status === 'needs_me').length);
</script>

<svelte:head>
	<title>הסכמים | יוצאים לחירות</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<div class="mx-auto max-w-3xl px-4 pb-12 pt-4" dir="rtl">
	<div class="mb-2 flex flex-wrap items-center gap-2">
		<h1 class="text-xl font-black text-white">📜 הסכמי אתרי הרשת</h1>
		{#if pending}
			<span class="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-black text-white">{pending} מחכים לחתימתך</span>
		{/if}
		<a href="/profile" class="mr-auto text-xs font-bold text-pink-300 underline">חזרה לפרופיל</a>
	</div>
	<p class="mb-3 text-xs text-gray-300">הסכם אחד לכל אתר, בינך לבין מנהל האתר. כל שינוי נכנס לתוקף רק בחתימת שני הצדדים.</p>

	{#if !rows.length}
		<p class="rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
			אין הסכם שמחכה לחשבון שאתם מחוברים אליו. ההסכם נפתח למי שמונה לנהל אתר, לפי האימייל שבמינוי — התחברו עם אותו אימייל, או בקשו מבעל הרשת למנות אתכם.
		</p>
	{/if}
	<div class="grid gap-2 sm:grid-cols-2">
		{#each rows as r (r.id)}
			<a
				href="/contracts/{r.id}"
				class="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 transition hover:bg-white/10"
			>
				<span class="min-w-0 flex-1">
					<span class="block truncate text-sm font-black text-white">{r.name}</span>
					<span class="block truncate text-[11px] text-gray-400">{r.adminName || 'עוד לא מונה מנהל'} · נוסח {r.version}</span>
				</span>
				<span class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold {STATUS[r.status].cls}">{STATUS[r.status].label}</span>
			</a>
		{/each}
	</div>
</div>
