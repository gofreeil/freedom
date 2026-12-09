<script lang="ts">
	// ============================================================
	// תיבת משוב ליד כפתור השליחה: מה חסר / מה השתבש / מה לעשות עכשיו.
	// שגיאה בראש הדף (או בדפדפן-פנים שלא מציג את בועת ה-`required`) = "לחצתי ולא
	// קרה כלום". לכן התיבה יושבת מעל הכפתור, והטופס גולל אליה (showFeedback).
	// ============================================================
	import type { Snippet } from 'svelte';

	let {
		id = 'form-feedback',
		title = '',
		missing = [],
		message = '',
		missingLabel = 'חסר למלא:',
		tone = 'error',
		class: cls = '',
		children
	}: {
		id?: string;
		title?: string;
		missing?: string[];
		message?: string;
		/** כותרת הרשימה — לטפסים בשפה אחרת */
		missingLabel?: string;
		tone?: 'error' | 'warn';
		class?: string;
		children?: Snippet;
	} = $props();
</script>

{#if missing.length || message}
	<div
		{id}
		role="alert"
		class="rounded-xl border p-3 text-start text-sm leading-relaxed {tone === 'warn'
			? 'border-amber-500/40 bg-amber-900/20 text-amber-100'
			: 'border-red-500/40 bg-red-900/25 text-red-200'} {cls}"
	>
		{#if title}<p class="font-black">⚠️ {title}</p>{/if}
		{#if missing.length}
			<p class={title ? 'mt-1' : ''}>{missingLabel}</p>
			<ul class="mt-1 list-inside list-disc">
				{#each missing as m (m)}<li>{m}</li>{/each}
			</ul>
		{/if}
		{#if message}<p class="whitespace-pre-line {title || missing.length ? 'mt-1' : ''}">{message}</p>{/if}
		{@render children?.()}
	</div>
{/if}
