<script lang="ts">
	// צ'אט ההנהלה: חדר Chat2 סגור באתר הטלוויזיה (teamRoom.ts). נטען רק בלחיצה.
	let url = $state('');
	let busy = $state(false);
	let failed = $state('');

	async function toggle() {
		if (url) {
			url = '';
			return;
		}
		busy = true;
		failed = '';
		try {
			const res = await fetch('/api/tv-team-room');
			const body = await res.json().catch(() => ({}));
			if (body.url) url = body.url;
			else failed = body.error ?? 'לא הצלחנו לפתוח את הצ\'אט. נסו שוב.';
		} catch {
			failed = 'אין חיבור לרשת. בדקו את החיבור ונסו שוב.';
		} finally {
			busy = false;
		}
	}
</script>

<section class="mb-4 overflow-hidden rounded-2xl border border-white/10 bg-white/5">
	<div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
		<h2 class="text-sm font-black text-white">
			<span aria-hidden="true">💬</span> צ'אט ההנהלה
			<span class="font-normal text-white/60">· על ידי חירותTV, לשיח מקצועי בלבד</span>
		</h2>
		<button
			type="button"
			onclick={toggle}
			disabled={busy}
			title="חדר סגור להנהלה (אדמיני אתרי הרשת). נכנסים אליו עם אותו אימייל שבו מחוברים כאן."
			class="rounded-full bg-amber-500 px-4 py-1.5 text-sm font-black text-black hover:bg-amber-400 disabled:opacity-60"
		>
			{busy ? 'פותח…' : url ? 'סגירה' : 'כניסה לצ\'אט'}
		</button>
	</div>
	{#if failed}
		<p class="px-3 pb-2 text-sm font-bold text-red-300" role="alert">{failed}</p>
	{/if}
	{#if url}
		<iframe src={url} title="צ'אט ההנהלה" class="h-[min(70vh,560px)] w-full border-0 bg-white" allow="clipboard-write"
		></iframe>
	{/if}
</section>
