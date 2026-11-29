<script lang="ts">
	import { pwa } from '$lib/pwa.svelte';

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && pwa.showInstallHelp) {
			pwa.closeInstallHelp();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if pwa.showInstallHelp}
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
		onclick={(e) => {
			if (e.target === e.currentTarget) pwa.closeInstallHelp();
		}}
	>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="pwa-install-title"
			dir="rtl"
			class="w-full max-w-md rounded-2xl border border-white/15 bg-[#0f1626] p-5 text-white shadow-2xl"
		>
			<div class="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
				<div class="flex items-center gap-2.5">
					<img src="/icons/icon-192.png" alt="" class="h-8 w-8 rounded-lg" />
					<h2 id="pwa-install-title" class="text-base font-black text-white">
						הורד כאפליקציה
					</h2>
				</div>
				<button
					type="button"
					onclick={() => pwa.closeInstallHelp()}
					aria-label="סגור"
					class="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-gray-300 hover:bg-white/20 hover:text-white"
				>
					✕
				</button>
			</div>

			<div class="mt-3 space-y-2.5 text-sm leading-relaxed text-gray-200">
				{#if pwa.isStandalone}
					<p class="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 font-bold text-emerald-200">
						✓ האפליקציה כבר מותקנת ופועלת במצב אפליקציה במכשיר זה.
					</p>
				{:else if pwa.platform === 'ios'}
					<p class="text-gray-300">להתקנה באייפון / אייפד:</p>
					<ol class="list-decimal space-y-1.5 ps-5 text-gray-100">
						<li>פתחו את האתר בדפדפן <strong>Safari</strong> (או Chrome).</li>
						<li>לחצו על כפתור השיתוף <strong>(⬆️)</strong> בשורת הדפדפן.</li>
						<li>בחרו <strong>"הוספה למסך הבית"</strong> (Add to Home Screen) ← <strong>הוסף</strong>.</li>
					</ol>
				{:else if pwa.platform === 'android'}
					<p class="text-gray-300">להתקנה באנדרואיד:</p>
					<ol class="list-decimal space-y-1.5 ps-5 text-gray-100">
						<li>לחצו על תפריט הדפדפן <strong>(⋮)</strong> בפינה העליונה.</li>
						<li>בחרו <strong>"התקנת אפליקציה"</strong> או <strong>"הוספה למסך הבית"</strong>.</li>
					</ol>
				{:else}
					<p class="text-gray-300">להתקנה במחשב (Windows / Mac):</p>
					<ol class="list-decimal space-y-1.5 ps-5 text-gray-100">
						<li>ב-<strong>Chrome / Edge</strong>: לחצו על אייקון ההתקנה בשורת הכתובת (⊕ / מסך עם חץ) או דרך התפריט ← <strong>התקן</strong>.</li>
						<li>ב-<strong>Safari (Mac)</strong>: תפריט <strong>קובץ (File)</strong> ← <strong>הוסף ל-Dock</strong>.</li>
					</ol>
				{/if}
			</div>

			<div class="mt-4 flex justify-end">
				<button
					type="button"
					onclick={() => pwa.closeInstallHelp()}
					class="rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2 text-xs font-bold text-white hover:brightness-110"
				>
					הבנתי
				</button>
			</div>
		</div>
	</div>
{/if}
