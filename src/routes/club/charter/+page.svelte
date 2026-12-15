<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import {
		CHARTER_BREACH_TEXT,
		CHARTER_PRINCIPLES,
		CHARTER_SUBTITLE,
		CHARTER_TITLE,
		CLUB_COMMITS,
		MEMBER_COMMITS
	} from '$lib/charterContent';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']{2,}$/;

	let fullName = $state(untrack(() => form?.fullName ?? data.user?.name ?? ''));
	let email = $state(untrack(() => form?.email ?? data.user?.email ?? ''));
	let agree = $state(false);
	let busy = $state(false);
	let networkError = $state('');

	let touchedName = $state(false);
	let touchedEmail = $state(false);
	let touchedAgree = $state(false);
	let submittedOnce = $state(false);

	// משטח חתימה דיגיטלית (Canvas)
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let isDrawing = $state(false);
	let hasDrawn = $state(false);
	let signatureDataUrl = $state('');

	const nameError = $derived(
		(touchedName || submittedOnce) && fullName.trim().length < 2
			? 'יש להזין שם מלא (לפחות 2 תווים).'
			: ''
	);
	const emailError = $derived(
		(touchedEmail || submittedOnce) && !EMAIL_RE.test(email.trim())
			? 'יש להזין כתובת מייל תקינה לשליחת האמנה.'
			: ''
	);
	const agreeError = $derived(
		(touchedAgree || submittedOnce) && !agree ? 'יש לאשר את האמנה כדי לחתום.' : ''
	);

	const serverError = $derived(form && 'error' in form ? String(form.error ?? '') : '');
	const signedResult = $derived(form && 'signed' in form ? form.signed : null);

	function getCanvasContext(): { ctx: CanvasRenderingContext2D; width: number; height: number } | null {
		if (!canvasEl) return null;
		const rect = canvasEl.getBoundingClientRect();
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const targetW = Math.round(rect.width * dpr);
		const targetH = Math.round(rect.height * dpr);
		if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
			canvasEl.width = targetW;
			canvasEl.height = targetH;
		}
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return null;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.lineWidth = 2.2;
		ctx.strokeStyle = '#fde68a';
		return { ctx, width: rect.width, height: rect.height };
	}

	function pointFromEvent(e: PointerEvent): { x: number; y: number } {
		const rect = canvasEl!.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	}

	function startDraw(e: PointerEvent) {
		if (!canvasEl) return;
		const info = getCanvasContext();
		if (!info) return;
		canvasEl.setPointerCapture(e.pointerId);
		const pt = pointFromEvent(e);
		info.ctx.beginPath();
		info.ctx.moveTo(pt.x, pt.y);
		isDrawing = true;
		hasDrawn = true;
	}

	function moveDraw(e: PointerEvent) {
		if (!isDrawing || !canvasEl) return;
		const ctx = canvasEl.getContext('2d');
		if (!ctx) return;
		const pt = pointFromEvent(e);
		ctx.lineTo(pt.x, pt.y);
		ctx.stroke();
	}

	function endDraw(e: PointerEvent) {
		if (!isDrawing || !canvasEl) return;
		isDrawing = false;
		if (canvasEl.hasPointerCapture(e.pointerId)) {
			canvasEl.releasePointerCapture(e.pointerId);
		}
		signatureDataUrl = hasDrawn ? canvasEl.toDataURL('image/png') : '';
	}

	function clearSignature() {
		if (canvasEl) {
			const ctx = canvasEl.getContext('2d');
			ctx?.clearRect(0, 0, canvasEl.width, canvasEl.height);
		}
		hasDrawn = false;
		signatureDataUrl = '';
	}

	const handleSubmit: SubmitFunction = ({ cancel }) => {
		submittedOnce = true;
		networkError = '';

		if (fullName.trim().length < 2 || !EMAIL_RE.test(email.trim()) || !agree) {
			cancel();
			return;
		}

		signatureDataUrl = hasDrawn && canvasEl ? canvasEl.toDataURL('image/png') : '';
		busy = true;

		return async ({ result, update }) => {
			try {
				if (result.type === 'error') {
					networkError = 'אירעה שגיאת תקשורת. אנא נסו שוב.';
					return;
				}
				await update({ reset: false });
			} finally {
				busy = false;
			}
		};
	};
</script>

<svelte:head>
	<title>אמנת המועדון | יוצאים לחירות</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="mx-auto max-w-4xl px-3 py-3 sm:px-4 sm:py-4" dir="rtl">
	<!-- כותרת קומפקטית -->
	<header class="mb-3 flex flex-wrap items-center justify-between gap-2">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
			<h1 class="flex items-center gap-2 text-xl font-black text-white sm:text-2xl">
				<span aria-hidden="true">📜</span> {CHARTER_TITLE}
			</h1>
			<a href="/club" class="text-sm font-bold text-amber-200 hover:underline">← למועדון</a>
		</div>
		{#if !signedResult}
			<a
				href="#sign-charter"
				class="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-300/30 transition hover:bg-amber-400/25"
			>
				<span aria-hidden="true">✍️</span> לחתימה על האמנה
			</a>
		{/if}
		<p class="basis-full text-sm leading-snug text-gray-300 sm:text-base">
			{CHARTER_SUBTITLE}
		</p>
	</header>

	<!-- תוכן האמנה -->
	<div class="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#141c2f]/90 shadow-lg shadow-black/20">
		<section aria-labelledby="sec-principles">
			<h2 id="sec-principles" class="border-b border-white/10 bg-white/5 px-4 py-1.5 text-sm font-black text-amber-200 sm:text-base">
				1. העקרונות שלנו
			</h2>
			<ul class="grid grid-cols-1 divide-y divide-white/5 md:grid-cols-2 md:divide-y-0">
				{#each CHARTER_PRINCIPLES as p, i}
					<li class="flex items-start gap-2.5 px-4 py-2 {i >= 2 ? 'md:border-t md:border-white/5' : ''} {i % 2 === 0 ? 'md:border-e md:border-white/5' : ''}">
						<span class="mt-0.5 shrink-0 text-lg leading-none" aria-hidden="true">{p.icon}</span>
						<div class="min-w-0">
							<h3 class="text-sm font-bold text-white sm:text-base">{p.title}</h3>
							<p class="text-xs leading-snug text-gray-300 sm:text-sm">{p.text}</p>
						</div>
					</li>
				{/each}
			</ul>
		</section>

		<div class="grid divide-y divide-white/10 md:grid-cols-2 md:divide-x md:divide-y-0 md:divide-x-reverse">
			<section aria-labelledby="sec-member">
				<h2 id="sec-member" class="border-b border-white/10 bg-white/5 px-4 py-1.5 text-sm font-black text-amber-200 sm:text-base">
					2. אני, כחבר/ה, מתחייב/ת
				</h2>
				<ul class="list-disc space-y-1 px-6 py-2 text-xs leading-snug text-gray-200 marker:text-amber-300/70 sm:text-sm">
					{#each MEMBER_COMMITS as c}<li>{c}</li>{/each}
				</ul>
			</section>
			<section aria-labelledby="sec-club">
				<h2 id="sec-club" class="border-b border-white/10 bg-white/5 px-4 py-1.5 text-sm font-black text-amber-200 sm:text-base">
					3. המועדון מתחייב
				</h2>
				<ul class="list-disc space-y-1 px-6 py-2 text-xs leading-snug text-gray-200 marker:text-amber-300/70 sm:text-sm">
					{#each CLUB_COMMITS as c}<li>{c}</li>{/each}
				</ul>
			</section>
		</div>

		<section aria-labelledby="sec-breach">
			<h2 id="sec-breach" class="border-b border-white/10 bg-white/5 px-4 py-1.5 text-sm font-black text-amber-200 sm:text-base">
				4. הפרת האמנה ופרישה
			</h2>
			<p class="px-4 py-2 text-xs leading-snug text-gray-200 sm:text-sm">
				{CHARTER_BREACH_TEXT}
			</p>
		</section>
	</div>

	<!-- אזור חתימה דיגיטלית -->
	<section
		id="sign-charter"
		aria-labelledby="sign-heading"
		class="mt-3 rounded-2xl border border-amber-300/20 bg-gradient-to-b from-[#172138] to-[#111829] p-4 shadow-lg shadow-black/25"
	>
		{#if signedResult}
			<div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between" role="status" aria-live="polite">
				<div>
					<h2 id="sign-heading" class="flex items-center gap-2 text-lg font-black text-emerald-300">
						<span aria-hidden="true">✅</span> האמנה נחתמה ונשלחה למייל!
					</h2>
					<p class="mt-0.5 text-sm text-gray-200">
						עותק חתום נשלח אל <strong class="text-white">{signedResult.email}</strong> עבור{' '}
						<strong class="text-white">{signedResult.fullName}</strong> ({signedResult.signedAtFormatted}).
					</p>
				</div>
				<a
					href="/club"
					class="inline-flex shrink-0 items-center justify-center rounded-full bg-emerald-500/20 px-4 py-1.5 text-xs font-bold text-emerald-200 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
				>
					חזרה למועדון
				</a>
			</div>
		{:else}
			<div class="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
				<h2 id="sign-heading" class="flex items-center gap-2 text-base font-black text-white sm:text-lg">
					<span aria-hidden="true">✍️</span> חתימה דיגיטלית על האמנה
				</h2>
				<span class="text-xs text-gray-400">לאחר החתימה יישלח אליך עותק של האמנה למייל</span>
			</div>

			<form
				method="POST"
				action="?/sign"
				novalidate
				use:enhance={handleSubmit}
				aria-labelledby="sign-heading"
				class="space-y-3"
			>
				<input type="hidden" name="signature" value={signatureDataUrl} />

				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<label for="charter-name" class="mb-1 block text-xs font-bold text-gray-200">
							שם מלא <span class="text-amber-300" aria-hidden="true">*</span>
						</label>
						<input
							id="charter-name"
							name="fullName"
							type="text"
							required
							autocomplete="name"
							enterkeyhint="next"
							bind:value={fullName}
							onblur={() => (touchedName = true)}
							aria-invalid={nameError ? 'true' : undefined}
							aria-describedby={nameError ? 'charter-name-err' : undefined}
							placeholder="ישראל ישראלי"
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60 {nameError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if nameError}
							<p id="charter-name-err" class="mt-1 text-xs text-rose-300" aria-live="polite">{nameError}</p>
						{/if}
					</div>

					<div>
						<label for="charter-email" class="mb-1 block text-xs font-bold text-gray-200">
							כתובת מייל לקבלת האמנה <span class="text-amber-300" aria-hidden="true">*</span>
						</label>
						<input
							id="charter-email"
							name="email"
							type="email"
							required
							autocomplete="email"
							autocorrect="off"
							autocapitalize="none"
							spellcheck="false"
							enterkeyhint="done"
							dir="ltr"
							bind:value={email}
							onblur={() => (touchedEmail = true)}
							aria-invalid={emailError ? 'true' : undefined}
							aria-describedby={emailError ? 'charter-email-err' : undefined}
							placeholder="name@example.com"
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-left text-sm text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60 {emailError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if emailError}
							<p id="charter-email-err" class="mt-1 text-xs text-rose-300" aria-live="polite">{emailError}</p>
						{/if}
					</div>
				</div>

				<!-- משטח חתימה דיגיטלית -->
				<div>
					<div class="mb-1 flex items-center justify-between">
						<span class="text-xs font-bold text-gray-200">חתימה בכתב יד (אופציונלי — או חתימה אוטומטית בשם המלא)</span>
						{#if hasDrawn}
							<button
								type="button"
								onclick={clearSignature}
								class="text-xs font-semibold text-amber-200 hover:underline"
							>
								נקה חתימה
							</button>
						{/if}
					</div>
					<div class="relative overflow-hidden rounded-xl border border-dashed border-white/20 bg-black/30">
						<canvas
							bind:this={canvasEl}
							onpointerdown={startDraw}
							onpointermove={moveDraw}
							onpointerup={endDraw}
							onpointercancel={endDraw}
							aria-label="אזור ציור חתימה דיגיטלית"
							class="block h-24 w-full cursor-crosshair touch-none"
						></canvas>
						{#if !hasDrawn}
							<span class="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-gray-500">
								חתמו כאן עם העכבר או האצבע
							</span>
						{/if}
					</div>
				</div>

				<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<label class="flex cursor-pointer items-start gap-2 text-xs text-gray-200 sm:text-sm">
							<input
								type="checkbox"
								name="agree"
								bind:checked={agree}
								onchange={() => (touchedAgree = true)}
								aria-invalid={agreeError ? 'true' : undefined}
								aria-describedby={agreeError ? 'charter-agree-err' : undefined}
								class="mt-0.5 h-4 w-4 rounded border-white/30 bg-black/30 accent-amber-400"
							/>
							<span>אני מאשר/ת שקראתי את אמנת המועדון ומסכים/ה לכלליה.</span>
						</label>
						{#if agreeError}
							<p id="charter-agree-err" class="mt-1 text-xs text-rose-300" aria-live="polite">{agreeError}</p>
						{/if}
					</div>

					<button
						type="submit"
						disabled={busy}
						class="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-2 text-sm font-black text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
					>
						{busy ? 'שולח למייל...' : '✍️ חתום ושלח אמנה למייל'}
					</button>
				</div>

				{#if networkError || serverError}
					<p class="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-200" role="alert" aria-live="polite">
						{networkError || serverError}
					</p>
				{/if}
			</form>
		{/if}
	</section>
</div>
