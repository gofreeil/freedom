<script lang="ts">
	import { untrack } from 'svelte';
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import {
		CHARTER_AMENDMENT_NOTE,
		CHARTER_SUBTITLE,
		CHARTER_TITLE,
		CLUB_COMPLEMENT_GROUPS,
		ORIGINAL_CHARTER_CLAUSES,
		ORIGINAL_CHARTER_INTRO
	} from '$lib/charterContent';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const EMAIL_RE = /^[^\s@<>(),;:"']+@[^\s@<>(),;:"']+\.[^\s@<>(),;:"']{2,}$/;
	const ID_RE = /^\d{5,9}$/;
	const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

	let fullName = $state(untrack(() => form?.fullName ?? data.user?.name ?? ''));
	let idNumber = $state(untrack(() => form?.idNumber ?? ''));
	let birthDate = $state(untrack(() => form?.birthDate ?? ''));
	let email = $state(untrack(() => form?.email ?? data.user?.email ?? ''));
	let agree = $state(false);
	let busy = $state(false);
	let networkError = $state('');

	let touchedName = $state(false);
	let touchedId = $state(false);
	let touchedBirth = $state(false);
	let touchedEmail = $state(false);
	let touchedAgree = $state(false);
	let submittedOnce = $state(false);

	// משטח חתימה דיגיטלית (Canvas)
	let canvasEl: HTMLCanvasElement | undefined = $state();
	let isDrawing = $state(false);
	let hasDrawn = $state(false);
	let signatureDataUrl = $state('');

	const idDigits = $derived(idNumber.replace(/\D/g, ''));

	const nameError = $derived(
		(touchedName || submittedOnce) && fullName.trim().length < 2
			? 'יש להזין שם מלא (לפחות 2 תווים).'
			: ''
	);
	const idError = $derived(
		(touchedId || submittedOnce) && !ID_RE.test(idDigits)
			? 'יש להזין מספר ת"ז תקין (5–9 ספרות).'
			: ''
	);
	const birthError = $derived(
		(touchedBirth || submittedOnce) && !DATE_RE.test(birthDate.trim())
			? 'יש להזין תאריך לידה.'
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

		if (
			fullName.trim().length < 2 ||
			!ID_RE.test(idDigits) ||
			!DATE_RE.test(birthDate.trim()) ||
			!EMAIL_RE.test(email.trim()) ||
			!agree
		) {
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
		<p class="basis-full text-base leading-snug text-gray-300 sm:text-lg">
			{CHARTER_SUBTITLE}
		</p>
	</header>

	<!-- האמנה המרכזית -->
	<div class="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-[#141c2f]/90 shadow-lg shadow-black/20">
		<section aria-labelledby="sec-original" class="p-4 sm:p-5">
			<h2 id="sec-original" class="mb-2 text-base font-black text-amber-200 sm:text-lg">
				האמנה המקורית — הצטרפות לתנועה ולעמותת יוצאים לחירות
			</h2>
			<p class="mb-2.5 text-base font-semibold leading-relaxed text-white sm:text-lg">
				{ORIGINAL_CHARTER_INTRO}
			</p>
			<ol class="space-y-2 text-sm leading-relaxed text-gray-200 sm:text-base">
				{#each ORIGINAL_CHARTER_CLAUSES as clause, idx}
					<li class="flex items-start gap-2.5 rounded-xl border border-white/5 bg-white/[0.025] px-3 py-2">
						<span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-xs font-black text-amber-200">
							{idx + 1}
						</span>
						<span>{clause}</span>
					</li>
				{/each}
			</ol>
		</section>

		<!-- נקודות משלימות של המועדון -->
		<section aria-labelledby="sec-club-rules" class="bg-white/[0.02]">
			<h2 id="sec-club-rules" class="border-b border-white/10 bg-white/5 px-4 py-1.5 text-base font-black text-amber-200 sm:text-lg">
				השלמות למועדון — כללים והתחייבויות הדדיות
			</h2>
			<div class="grid divide-y divide-white/10 md:grid-cols-2 md:divide-x md:divide-y-0 md:divide-x-reverse">
				{#each CLUB_COMPLEMENT_GROUPS as group}
					<div class="px-4 py-2.5">
						<h3 class="mb-1 text-sm font-bold text-white sm:text-base">{group.title}</h3>
						<ul class="list-disc space-y-1 ps-4 text-sm leading-snug text-gray-300 marker:text-amber-300/70 sm:text-base">
							{#each group.points as pt}
								<li>{pt}</li>
							{/each}
						</ul>
					</div>
				{/each}
			</div>
			<p class="border-t border-white/10 px-4 py-1.5 text-xs text-gray-400 sm:text-sm">{CHARTER_AMENDMENT_NOTE}</p>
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
					<p class="mt-0.5 text-base text-gray-200">
						עותק חתום נשלח אל <strong class="text-white">{signedResult.email}</strong> עבור{' '}
						<strong class="text-white">{signedResult.fullName}</strong> (ת"ז {signedResult.idNumber}, תאריך לידה {signedResult.birthDate}) · {signedResult.signedAtFormatted}.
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
					<span aria-hidden="true">✍️</span> על החתום — חתימה דיגיטלית
				</h2>
				<span class="text-sm text-gray-400">לאחר החתימה יישלח אליך עותק של האמנה למייל</span>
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

				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
					<div>
						<label for="charter-name" class="mb-1 block text-sm font-bold text-gray-200">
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
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-base text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60 {nameError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if nameError}
							<p id="charter-name-err" class="mt-1 text-sm text-rose-300" aria-live="polite">{nameError}</p>
						{/if}
					</div>

					<div>
						<label for="charter-id" class="mb-1 block text-sm font-bold text-gray-200">
							ת"ז <span class="text-amber-300" aria-hidden="true">*</span>
						</label>
						<input
							id="charter-id"
							name="idNumber"
							type="text"
							inputmode="numeric"
							maxlength={9}
							required
							autocorrect="off"
							autocapitalize="none"
							spellcheck="false"
							enterkeyhint="next"
							dir="ltr"
							bind:value={idNumber}
							onblur={() => (touchedId = true)}
							aria-invalid={idError ? 'true' : undefined}
							aria-describedby={idError ? 'charter-id-err' : undefined}
							placeholder="123456789"
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-left text-base text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60 {idError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if idError}
							<p id="charter-id-err" class="mt-1 text-sm text-rose-300" aria-live="polite">{idError}</p>
						{/if}
					</div>

					<div>
						<label for="charter-birth" class="mb-1 block text-sm font-bold text-gray-200">
							תאריך לידה <span class="text-amber-300" aria-hidden="true">*</span>
						</label>
						<input
							id="charter-birth"
							name="birthDate"
							type="date"
							required
							autocomplete="bday"
							enterkeyhint="next"
							bind:value={birthDate}
							onblur={() => (touchedBirth = true)}
							aria-invalid={birthError ? 'true' : undefined}
							aria-describedby={birthError ? 'charter-birth-err' : undefined}
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-base text-white [color-scheme:dark] focus:outline-none focus:ring-2 focus:ring-amber-400/60 {birthError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if birthError}
							<p id="charter-birth-err" class="mt-1 text-sm text-rose-300" aria-live="polite">{birthError}</p>
						{/if}
					</div>

					<div>
						<label for="charter-email" class="mb-1 block text-sm font-bold text-gray-200">
							מייל לקבלת האמנה <span class="text-amber-300" aria-hidden="true">*</span>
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
							class="w-full rounded-xl border bg-black/25 px-3 py-2 text-left text-base text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-amber-400/60 {emailError ? 'border-rose-400/70' : 'border-white/15'}"
						/>
						{#if emailError}
							<p id="charter-email-err" class="mt-1 text-sm text-rose-300" aria-live="polite">{emailError}</p>
						{/if}
					</div>
				</div>

				<!-- משטח חתימה דיגיטלית -->
				<div>
					<div class="mb-1 flex items-center justify-between">
						<span class="text-sm font-bold text-gray-200">על החתום (אופציונלי בכתב יד — או חתימה אוטומטית בשם המלא)</span>
						{#if hasDrawn}
							<button
								type="button"
								onclick={clearSignature}
								class="text-sm font-semibold text-amber-200 hover:underline"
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
							class="block h-20 w-full cursor-crosshair touch-none"
						></canvas>
						{#if !hasDrawn}
							<span class="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-gray-500">
								חתמו כאן עם העכבר או האצבע
							</span>
						{/if}
					</div>
				</div>

				<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<label class="flex cursor-pointer items-start gap-2 text-sm text-gray-200 sm:text-base">
							<input
								type="checkbox"
								name="agree"
								bind:checked={agree}
								onchange={() => (touchedAgree = true)}
								aria-invalid={agreeError ? 'true' : undefined}
								aria-describedby={agreeError ? 'charter-agree-err' : undefined}
								class="mt-0.5 h-4 w-4 rounded border-white/30 bg-black/30 accent-amber-400"
							/>
							<span>אני מאשר/ת שקראתי את האמנה במלואה, מצהיר/ה על נכונות הפרטים ומסכים/ה לכלליה.</span>
						</label>
						{#if agreeError}
							<p id="charter-agree-err" class="mt-1 text-sm text-rose-300" aria-live="polite">{agreeError}</p>
						{/if}
					</div>

					<button
						type="submit"
						disabled={busy}
						class="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-2 text-base font-black text-slate-950 shadow-md shadow-amber-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
					>
						{busy ? 'שולח למייל...' : '✍️ חתום ושלח אמנה למייל'}
					</button>
				</div>

				{#if networkError || serverError}
					<p class="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-200" role="alert" aria-live="polite">
						{networkError || serverError}
					</p>
				{/if}
			</form>
		{/if}
	</section>
</div>
