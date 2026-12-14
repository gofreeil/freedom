<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import FormAlert from '$lib/components/FormAlert.svelte';
	import { NETWORK_MSG, flashEl, showFeedback } from '$lib/forms';
	import { PARTIES, PARTY_TITLE, PLATFORM_NAME, contractBlocks, otherParty, CONTRACT_LIMITS, type Party } from '$lib/contractShared';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const me = $derived(data.party);
	const other = $derived(otherParty(me));
	const cur = $derived(data.current);
	const prop = $derived(data.proposal);
	const inForce = $derived(!!cur.signed.platform && !!cur.signed.site);
	const blocks = $derived(contractBlocks(cur.text));
	const changes = $derived(prop ? prop.diff.filter((d) => d.type !== 'same') : []);

	const failedDraft = $derived(form && 'draft' in form ? form.draft : undefined);
	const formError = $derived(form && 'error' in form ? form.error : '');

	// עריכה: הטיוטה נפתחת על הנוסח התקף; אחרי כישלון שמירה — על מה שהוקלד
	let editing = $state(untrack(() => !!failedDraft));
	let draftText = $state(untrack(() => failedDraft?.text ?? ''));
	let draftNote = $state(untrack(() => failedDraft?.note ?? ''));
	let showAllDiff = $state(false);
	let busy = $state(false);
	/** משוב ליד הכפתור שנלחץ: איזה טופס, ומה קרה (חסר אישור / שגיאת שרת / רשת) */
	let fb = $state<{ form: string; text: string } | null>(null);

	function startEdit() {
		draftText = cur.text;
		draftNote = '';
		editing = true;
	}

	const warn = async (name: string, text: string) => {
		fb = { form: name, text };
		await tick();
		showFeedback(`contract-fb-${name}`);
	};

	// novalidate + בדיקה שלנו: בדפדפן-פנים של וואטסאפ/טלגרם בועת ה-required של תיבת האישור לא
	// מוצגת, והחתימה נראית "תקועה". כאן התיבה מהבהבת והמשוב יושב מתחת לכפתור. כשל רשת
	// (result.type === 'error') לא מרנדר דף שגיאה על הטופס — הנוסח שהוקלד נשאר.
	const submit =
		(name: string): SubmitFunction =>
		({ formElement, cancel }) => {
			const agree = formElement.querySelector<HTMLInputElement>('input[name="agree"]');
			if (agree && !agree.checked) {
				cancel();
				fb = { form: name, text: 'כדי לחתום צריך לסמן קודם את תיבת האישור.' };
				flashEl(agree.closest('label') ?? agree);
				return;
			}
			fb = null;
			busy = true;
			return async ({ result, update }) => {
				try {
					if (result.type === 'error') {
						await warn(name, NETWORK_MSG);
						return;
					}
					await update();
					if (result.type === 'success') editing = false;
					else if (result.type === 'failure') {
						await warn(name, (result.data as { error?: string } | undefined)?.error || 'הפעולה לא נשמרה — נסו שוב.');
					}
				} finally {
					busy = false;
				}
			};
		};

	const when = (iso: string) => {
		const d = new Date(iso);
		return Number.isNaN(d.getTime())
			? ''
			: d.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
	};
	const nameOf = (p: Party) => (p === 'platform' ? PLATFORM_NAME : data.site.adminName || 'מנהל האתר');
	const who = (p: Party) => (p === me ? 'את/ה' : nameOf(p));

	const btn = 'rounded-full px-3 py-1.5 text-xs font-black disabled:opacity-50';
	const btnMain = `${btn} bg-gradient-to-r from-pink-500 to-violet-500 text-white`;
	const btnGhost = `${btn} border border-white/25 text-gray-200 hover:bg-white/10`;
</script>

<svelte:head>
	<title>הסכם · {data.site.name} | יוצאים לחירות</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

{#snippet agree(label: string)}
	<label class="flex items-start gap-1.5 text-xs text-gray-200">
		<input type="checkbox" name="agree" required class="mt-0.5" />
		<span>{label}</span>
	</label>
{/snippet}

{#snippet feedback(name: string)}
	{#if fb?.form === name}
		<FormAlert id="contract-fb-{name}" class="w-full" message={fb.text} />
	{/if}
{/snippet}

<div class="mx-auto max-w-3xl px-4 pb-12 pt-4" dir="rtl">
	<div class="mb-2 flex flex-wrap items-center gap-2">
		<h1 class="text-xl font-black text-white">📜 הסכם · {data.site.name}</h1>
		<span class="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-gray-200">נוסח {cur.n}</span>
		<span class="rounded-full px-2 py-0.5 text-[11px] font-bold {inForce ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-400/15 text-amber-300'}">
			{inForce ? '✅ חתום על ידי שני הצדדים' : '⏳ ממתין לחתימות'}
		</span>
		<a href="/contracts" class="mr-auto text-xs font-bold text-pink-300 underline">כל ההסכמים</a>
	</div>

	{#if formError && !fb}
		<p class="mb-2 rounded-lg border border-red-400/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-bold text-red-300" role="alert">{formError}</p>
	{/if}

	<!-- בעל הרשת: מי מוזמן לחתום מצד האתר (בלי למנות אותו לאדמין) -->
	{#if data.signer && !cur.signed.site}
		<details class="mb-3 rounded-xl border border-white/15 bg-white/[0.04] p-2.5" open={!data.signer.email || fb?.form === 'signer'}>
			<summary class="cursor-pointer text-xs font-bold text-gray-200">
				👤 פתוח לחתימה עבור: {data.signer.email || 'עוד אף אחד'}{data.signer.invited ? ' (הוזמן)' : ''} · החלפה
			</summary>
			<form method="POST" action="?/signer" novalidate use:enhance={submit('signer')} class="mt-1.5 flex flex-wrap items-center gap-2">
				<input name="email" type="email" inputmode="email" dir="ltr" maxlength="200" placeholder="אימייל של החותם" aria-label="אימייל של החותם"
					class="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/20 px-2 py-1.5 text-xs text-white" />
				<input name="name" maxlength="80" placeholder="שם (לא חובה)" aria-label="שם החותם"
					class="w-32 rounded-lg border border-white/20 bg-black/20 px-2 py-1.5 text-xs text-white" />
				<button class={btnMain} disabled={busy} title="מי שתזמינו יוכל לקרוא את ההסכם ולחתום עליו, בלי לקבל הרשאות ניהול באתר">הזמנה לחתימה</button>
				{@render feedback('signer')}
			</form>
			<p class="mt-1 text-[11px] text-gray-400">ההזמנה נותנת גישה להסכם בלבד. שמירה בלי אימייל מחזירה את אדמין המינוי.</p>
		</details>
	{/if}

	<!-- חתימות על הנוסח התקף -->
	<section class="mb-3 grid gap-2 sm:grid-cols-2">
		{#each PARTIES as p (p)}
			{@const s = cur.signed[p]}
			<div class="rounded-xl border px-2.5 py-2 {s ? 'border-emerald-400/40 bg-emerald-500/[0.07]' : 'border-white/15 bg-white/[0.04]'}">
				<div class="text-sm font-black text-white">{nameOf(p)} <span class="text-[11px] font-bold text-gray-400">· {PARTY_TITLE[p]}{p === me ? ' · את/ה' : ''}</span></div>
				{#if s}
					<div class="text-xs text-emerald-300">✍️ נחתם {when(s.at)} <span class="text-gray-400">({s.name})</span></div>
				{:else if p === me}
					<form method="POST" action="?/sign" novalidate use:enhance={submit('sign')} class="mt-1 flex flex-wrap items-center gap-2">
						{@render agree('קראתי את ההסכם ואני חותם/ת עליו')}
						<button class={btnMain} disabled={busy}>✍️ חתימה</button>
						{@render feedback('sign')}
					</form>
				{:else if p === 'site' && !data.site.hasAdminEmail}
					<div class="text-xs text-amber-300">⚠️ למינוי של האתר אין אימייל, ולכן מנהל האתר עוד לא יכול להיכנס ולחתום</div>
				{:else}
					<div class="text-xs text-amber-300">⏳ טרם חתם/ה</div>
				{/if}
			</div>
		{/each}
	</section>

	<!-- שינוי שממתין לחתימה — לא חלק מההסכם עד ששני הצדדים חתמו -->
	{#if prop}
		{@const mineSigned = !!prop.signed[me]}
		<section class="mb-3 rounded-xl border border-amber-400/40 bg-amber-400/[0.07] p-2.5">
			<h2 class="text-sm font-black text-white">
				✏️ שינוי מוצע · {who(prop.by)} · {when(prop.at)}
				<span class="text-[11px] font-bold text-amber-300">— ייכנס לתוקף רק בחתימת שני הצדדים</span>
			</h2>
			{#if prop.note}<p class="mt-0.5 text-xs text-gray-200">💬 {prop.note}</p>{/if}

			<div class="mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-black/20 p-2 text-xs leading-relaxed">
				{#each showAllDiff ? prop.diff : changes as d, i (i)}
					<p class="whitespace-pre-wrap {d.type === 'add' ? 'bg-emerald-500/15 text-emerald-200' : d.type === 'del' ? 'bg-red-500/15 text-red-300 line-through' : 'text-gray-400'}">
						<span class="font-black" aria-hidden="true">{d.type === 'add' ? '+ ' : d.type === 'del' ? '− ' : ''}</span><span class="sr-only">{d.type === 'add' ? 'נוסף: ' : d.type === 'del' ? 'נמחק: ' : ''}</span>{d.text}
					</p>
				{/each}
			</div>
			<button type="button" class="mt-1 text-[11px] font-bold text-pink-300 underline" onclick={() => (showAllDiff = !showAllDiff)}>
				{showAllDiff ? 'רק השינויים' : `הצגת הנוסח המלא (${changes.length} שורות שונו)`}
			</button>

			<div class="mt-1.5 flex flex-wrap items-center gap-2">
				{#if mineSigned}
					<span class="text-xs text-gray-200">חתמת. ממתין לחתימת {nameOf(other)}.</span>
					<form method="POST" action="?/drop" novalidate use:enhance={submit('drop')} class="mr-auto">
						<button class={btnGhost} disabled={busy}>ביטול ההצעה</button>
					</form>
				{:else}
					<form method="POST" action="?/approve" novalidate use:enhance={submit('approve')} class="flex flex-wrap items-center gap-2">
						<input type="hidden" name="at" value={prop.at} />
						{@render agree('קראתי את השינוי ואני חותם/ת עליו')}
						<button class={btnMain} disabled={busy}>✍️ חתימה ואישור</button>
						{@render feedback('approve')}
					</form>
					<form method="POST" action="?/drop" novalidate use:enhance={submit('drop')} class="mr-auto">
						<button class={btnGhost} disabled={busy}>דחייה</button>
					</form>
				{/if}
			</div>
			{@render feedback('drop')}
		</section>
	{/if}

	<!-- עריכה = הצעת נוסח חדש -->
	{#if editing}
		<form method="POST" action="?/propose" novalidate use:enhance={submit('propose')} class="mb-3 rounded-xl border border-pink-400/30 bg-pink-500/[0.06] p-2.5">
			<h2 class="text-sm font-black text-white">✏️ עריכת ההסכם</h2>
			<p class="text-[11px] text-gray-300">
				{#if data.draft}הצד השני עוד לא חתם, ולכן התיקון נשמר מיד כנוסח ההסכם.{:else}השינוי נשלח לחתימת {nameOf(other)}, ויופיע בהסכם רק אחרי ששניכם חתמתם.{/if}
				שורה שמתחילה במספר ונקודה (למשל "5.1.") היא סעיף.
			</p>
			<textarea name="text" bind:value={draftText} required maxlength={CONTRACT_LIMITS.text} rows="16" dir="rtl"
				class="mt-1.5 w-full rounded-lg border border-white/20 bg-black/20 p-2 text-sm leading-relaxed text-white" aria-label="נוסח ההסכם"></textarea>
			{#if draftText.length > CONTRACT_LIMITS.text * 0.9}
				<p class="mt-1 text-[11px] font-bold text-amber-300">
					הנוסח ארוך: {draftText.length.toLocaleString('he-IL')} מתוך {CONTRACT_LIMITS.text.toLocaleString('he-IL')} תווים. מעבר לתקרה הדפדפן חותך טקסט שמודבק, ולכן כדאי לוודא שהסוף לא נעלם.
				</p>
			{/if}
			<input name="note" bind:value={draftNote} maxlength={CONTRACT_LIMITS.note} placeholder="מה שיניתי ולמה (לא חובה)"
				class="mt-1.5 w-full rounded-lg border border-white/20 bg-black/20 px-2 py-1.5 text-xs text-white" />
			<div class="mt-1.5 flex flex-wrap items-center gap-2">
				{@render agree('אני חותם/ת על הנוסח המתוקן')}
				<button class={btnMain} disabled={busy}>{data.draft ? 'שמירת הנוסח' : 'שליחה לחתימת הצד השני'}</button>
				<button type="button" class={btnGhost} onclick={() => (editing = false)}>ביטול</button>
			</div>
			{@render feedback('propose')}
		</form>
	{:else if !prop}
		<div class="mb-2 flex justify-end">
			<button type="button" class={btnGhost} onclick={startEdit}>✏️ עריכת ההסכם</button>
		</div>
	{/if}

	<!-- ההסכם התקף -->
	<article class="rounded-xl border border-white/15 bg-white/[0.04] p-3 text-sm leading-relaxed text-gray-200">
		{#each blocks as b, i (i)}
			{#if b.kind === 'title'}
				<h2 class="mb-1 text-center text-base font-black text-white">{b.text}</h2>
			{:else if b.kind === 'heading'}
				<h3 class="mb-0.5 mt-3 text-sm font-black text-white">{b.num} {b.text}</h3>
			{:else if b.kind === 'clause'}
				<p class="mb-1"><span class="font-black text-white">{b.num}</span> {b.text}</p>
			{:else}
				<p class="mb-1">{b.text}</p>
			{/if}
		{/each}
	</article>

	{#if data.history.length}
		<details class="mt-3 rounded-xl border border-white/15 bg-white/[0.04] p-2.5">
			<summary class="cursor-pointer text-xs font-bold text-gray-200">🕓 נוסחים קודמים ({data.history.length})</summary>
			{#each data.history as h (h.n)}
				<details class="mt-1.5">
					<summary class="cursor-pointer text-xs text-gray-300">נוסח {h.n} · הוחלף {when(h.replacedAt)}</summary>
					<p class="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-gray-400">{h.text}</p>
				</details>
			{/each}
		</details>
	{/if}
</div>
