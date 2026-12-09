<script lang="ts">
	// ============================================================
	// GoogleCalendarPanel — ניהול תזכורות ואירועים ביומן גוגל ישירות מתוך הפאנל.
	// כולל הטמעת יומן Google Calendar, יצירת תזכורות מהירה וסנכרון משימות עם יעד.
	// ============================================================
	import { onMount, tick } from 'svelte';
	import { showFeedback } from '$lib/forms';
	import FormAlert from '$lib/components/FormAlert.svelte';
	import type { TeamStore } from './teamStore.svelte';
	import { isOverdue, todayStr, type BoardTask } from '$lib/teamBoard';
	import { getSite } from '$lib/sitesData';

	let {
		store,
		onopentask
	}: {
		store: TeamStore;
		onopentask: (id: string) => void;
	} = $props();

	const today = todayStr();

	// כתובת יומן גוגל להטמעה (ברירת מחדל: המייל של המשתמש המחובר)
	let calendarEmail = $state('');
	let isEditingEmail = $state(false);
	let tempEmail = $state('');
	let isOpen = $state(false);

	onMount(() => {
		try {
			const openPref = localStorage.getItem('teamboard:calendar_open');
			if (openPref !== null) isOpen = openPref === 'true';
			const saved = localStorage.getItem('teamboard:calendar_email');
			if (saved) {
				calendarEmail = saved;
			} else if (store.me?.id && store.me.id.includes('@')) {
				calendarEmail = store.me.id;
			}
		} catch {}
	});

	function toggleOpen() {
		isOpen = !isOpen;
		try {
			localStorage.setItem('teamboard:calendar_open', String(isOpen));
		} catch {}
	}

	$effect(() => {
		if (!calendarEmail && store.me?.id && store.me.id.includes('@')) {
			calendarEmail = store.me.id;
		}
	});

	function saveEmail() {
		calendarEmail = tempEmail.trim() || store.me?.id || '';
		isEditingEmail = false;
		try {
			localStorage.setItem('teamboard:calendar_email', calendarEmail);
		} catch {}
	}

	// ── טופס תזכורת מהירה ──
	let remTitle = $state('');
	let remDate = $state(today);
	let remTime = $state('10:00');
	let remDetails = $state('');

	let remMissing = $state('');
	let remOpenedUrl = $state('');

	async function openCustomReminder(e: SubmitEvent) {
		e.preventDefault();
		const t = remTitle.trim();
		if (!t) {
			// בלי כפתור אפור ושקט ובלי בועת `required` (שבדפדפני-פנים לא מוצגת): אומרים מה חסר, ליד הכפתור
			remMissing = 'כתבו כותרת לתזכורת, ואז לחצו על "שמור תזכורת ביומן גוגל".';
			await tick();
			showFeedback('rem-feedback', document.getElementById('cal-title') as HTMLInputElement | null);
			return;
		}
		remMissing = '';
		// תאריך/שעה שנמחקו בשדה חוזרים לברירת המחדל (היום, 10:00) במקום ליצור אירוע שבור
		const cleanDate = (remDate || today).replace(/-/g, '');
		const time = /^\d{2}:\d{2}$/.test(remTime) ? remTime : '10:00';
		const start = `${cleanDate}T${time.replace(':', '')}00`;
		// משך ברירת מחדל: שעה (לא חוצים חצות — "24:00" היה אירוע לא תקין)
		const [hh, mm] = time.split(':').map(Number);
		const endMin = Math.min(hh * 60 + mm + 60, 23 * 60 + 59);
		const end = `${cleanDate}T${String(Math.floor(endMin / 60)).padStart(2, '0')}${String(endMin % 60).padStart(2, '0')}00`;

		const text = encodeURIComponent(t);
		const details = encodeURIComponent(remDetails.trim());
		const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&details=${details}&dates=${start}/${end}`;
		window.open(url, '_blank', 'noopener,noreferrer');
		// דפדפן-פנים (וואטסאפ/טלגרם) או חוסם חלונות קופצים לא פותחים את הלשונית — קישור גלוי כגיבוי
		remOpenedUrl = url;
		remTitle = '';
		remDetails = '';
	}

	function makeTaskCalUrl(task: BoardTask): string {
		const text = encodeURIComponent(`משימה: ${task.title}`);
		const site = task.siteId ? getSite(task.siteId)?.name : '';
		const origin = typeof location !== 'undefined' ? location.origin : '';
		const details = encodeURIComponent(
			[
				site ? `אתר: ${site}` : '',
				task.description ? `תיאור: ${task.description}` : '',
				`קישור למשימה:\n${origin}/admin?task=${task.id}`
			]
				.filter(Boolean)
				.join('\n\n')
		);
		let dates = '';
		if (task.due) {
			const d = task.due.replace(/-/g, '');
			dates = `&dates=${d}/${d}`;
		}
		return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${text}&details=${details}${dates}`;
	}

	// משימות של המשתמש שיש להן תאריך יעד וטרם הושלמו
	const myTasksWithDue = $derived(
		store.board.tasks.filter((t) => {
			if (t.status === 'done') return false;
			const isMine = t.assignees.includes(store.me?.id ?? '') || t.createdBy === store.me?.id;
			return isMine && !!t.due;
		})
	);

	const embedUrl = $derived(
		calendarEmail
			? `https://calendar.google.com/calendar/embed?src=${encodeURIComponent(calendarEmail)}&ctz=Asia%2FJerusalem&hl=iw`
			: 'https://calendar.google.com/calendar/embed?ctz=Asia%2FJerusalem&hl=iw'
	);
</script>

<div class="space-y-4">
	<!-- ── שורת כותרת ופעולות ── -->
	<div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141c2f] p-3.5">
		<button
			type="button"
			onclick={toggleOpen}
			class="flex items-center gap-2.5 text-start cursor-pointer group"
		>
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/15 border border-purple-500/30 text-base" aria-hidden="true">📅</span>
			<div>
				<div class="flex items-center gap-2">
					<h2 class="text-sm font-black text-white group-hover:text-purple-300 transition-colors">
						יומן גוגל ותזכורות
					</h2>
					<span class="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-bold text-gray-300 group-hover:bg-purple-500/20 group-hover:text-purple-200 transition">
						{isOpen ? '▴ צמצום' : '▾ פתיחה'}
					</span>
				</div>
				<p class="mt-0.5 text-[11px] text-gray-400">
					סנכרון משימות, תזכורות ואירועים ישירות מול חשבון ה-Google שלך
				</p>
			</div>
		</button>

		<div class="flex flex-wrap items-center gap-2">
			<!-- הגדרת חשבון יומן -->
			{#if isEditingEmail}
				<div class="flex items-center gap-1">
					<input
						type="email"
						bind:value={tempEmail}
						placeholder="כתובת Gmail / יומן"
						class="rounded-xl border border-white/20 bg-[#0b1220] px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
					/>
					<button
						type="button"
						onclick={saveEmail}
						class="rounded-xl bg-purple-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
					>
						שמור
					</button>
					<button
						type="button"
						onclick={() => (isEditingEmail = false)}
						class="rounded-xl border border-white/10 px-2 py-1.5 text-xs text-gray-400 hover:bg-white/5 cursor-pointer"
					>
						ביטול
					</button>
				</div>
			{:else}
				<button
					type="button"
					onclick={() => {
						tempEmail = calendarEmail;
						isEditingEmail = true;
					}}
					class="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#1b2335] px-3 py-1.5 text-xs font-semibold text-gray-300 hover:bg-[#252f44] cursor-pointer"
					title="החלפת חשבון יומן Google"
				>
					<span>👤 יומן: <strong class="text-white">{calendarEmail || 'ברירת מחדל'}</strong></span>
					<span class="text-gray-400">✎</span>
				</button>
			{/if}

			<!-- פתיחה חיצונית -->
			<a
				href="https://calendar.google.com/"
				target="_blank"
				rel="noopener noreferrer"
				class="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3 py-1.5 text-xs font-black text-white transition hover:opacity-95 shadow-sm"
			>
				<span>Google Calendar המלא</span>
				<span aria-hidden="true">↗</span>
			</a>
		</div>
	</div>

	{#if isOpen}
	<!-- ── שתי עמודות: הוספת תזכורת + משימות מסונכרנות ── -->
	<div class="grid gap-4 lg:grid-cols-2">
		<!-- כרטיס יצירת תזכורת מהירה ליומן -->
		<form
			onsubmit={openCustomReminder}
			novalidate
			class="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#161e30] p-4 shadow-sm"
		>
			<div>
				<h3 class="flex items-center gap-1.5 text-sm font-bold text-white">
					<span>➕</span> הוספת תזכורת חדשה ליומן גוגל
				</h3>
				<p class="mt-0.5 text-xs text-gray-400">
					יוצר אירוע / תזכורת חדשה ביומן גוגל בלחיצה אחת
				</p>

				<div class="mt-3 space-y-2.5">
					<div>
						<label for="cal-title" class="sr-only">כותרת התזכורת</label>
						<input
							id="cal-title"
							bind:value={remTitle}
							oninput={() => remMissing && (remMissing = '')}
							placeholder="מה התזכורת? (לדוגמה: לבדוק הצעת מחיר / שיחה עם רכז)"
							class="w-full rounded-xl border border-white/10 bg-[#0b1220] px-3 py-2 text-sm text-white placeholder:text-gray-500 focus:border-purple-500 focus:outline-none"
						/>
					</div>

					<div class="grid grid-cols-2 gap-2">
						<div>
							<label for="cal-date" class="block text-[11px] font-semibold text-gray-400 mb-0.5">תאריך</label>
							<input
								id="cal-date"
								type="date"
								bind:value={remDate}
								class="w-full rounded-xl border border-white/10 bg-[#0b1220] px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-purple-500 focus:outline-none"
							/>
						</div>
						<div>
							<label for="cal-time" class="block text-[11px] font-semibold text-gray-400 mb-0.5">שעה</label>
							<input
								id="cal-time"
								type="time"
								bind:value={remTime}
								class="w-full rounded-xl border border-white/10 bg-[#0b1220] px-2.5 py-1.5 text-xs text-white [color-scheme:dark] focus:border-purple-500 focus:outline-none"
							/>
						</div>
					</div>

					<div>
						<label for="cal-details" class="sr-only">פרטים נוספים</label>
						<input
							id="cal-details"
							bind:value={remDetails}
							placeholder="פרטים נוספים / הערה (אופציונלי)"
							class="w-full rounded-xl border border-white/10 bg-[#0b1220] px-3 py-1.5 text-xs text-white placeholder:text-gray-500 focus:border-purple-500 focus:outline-none"
						/>
					</div>
				</div>
			</div>

			<FormAlert id="rem-feedback" message={remMissing} class="mt-3" />
			{#if remOpenedUrl}
				<p class="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
					✓ יומן גוגל נפתח בלשונית חדשה. לא נפתח?
					<a href={remOpenedUrl} target="_blank" rel="noopener noreferrer" class="font-bold underline">לחצו כאן לפתיחה</a>
				</p>
			{/if}
			<button
				type="submit"
				class="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-purple-500 cursor-pointer"
			>
				<span>📅</span>
				<span>שמור תזכורת ביומן גוגל</span>
			</button>
		</form>

		<!-- כרטיס סנכרון משימות מהלוח ליומן -->
		<div class="flex flex-col rounded-2xl border border-white/10 bg-[#161e30] p-4 shadow-sm">
			<div class="flex items-center justify-between">
				<div>
					<h3 class="flex items-center gap-1.5 text-sm font-bold text-white">
						<span>📋</span> משימות שלך עם תאריך יעד
					</h3>
					<p class="mt-0.5 text-xs text-gray-400">
						העברת משימות פתוחות מהלוח ישירות ליומן גוגל
					</p>
				</div>
				<span class="rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold text-sky-300">
					{myTasksWithDue.length} משימות
				</span>
			</div>

			<div class="mt-3 flex-1 space-y-2 overflow-y-auto max-h-[190px]">
				{#if myTasksWithDue.length === 0}
					<div class="flex h-full min-h-[120px] flex-col items-center justify-center text-center text-xs text-gray-500">
						<span class="text-2xl mb-1">🎉</span>
						<p>אין כרגע משימות פתוחות שלך עם תאריך יעד</p>
						<p class="text-[11px] text-gray-600">כשתוסיף תאריך יעד למשימה, היא תופיע כאן לסנכרון מהיר</p>
					</div>
				{:else}
					{#each myTasksWithDue as t (t.id)}
						{@const overdue = isOverdue(t, today)}
						<div class="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0f172a] p-2 hover:border-white/15 transition">
							<button
								type="button"
								onclick={() => onopentask(t.id)}
								class="min-w-0 flex-1 text-start cursor-pointer group"
							>
								<p class="truncate text-xs font-bold text-white group-hover:text-sky-300 transition-colors">
									{t.title}
								</p>
								<p class="text-[11px] {overdue ? 'text-red-300 font-semibold' : 'text-gray-400'}">
									יעד: {t.due} {overdue ? '(באיחור!)' : ''}
								</p>
							</button>

							<a
								href={makeTaskCalUrl(t)}
								target="_blank"
								rel="noopener noreferrer"
								class="flex-shrink-0 flex items-center gap-1 rounded-lg border border-purple-500/35 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/25 transition cursor-pointer"
								title="הוספת משימה זו ליומן גוגל"
							>
								<span>📅 ליומן</span>
							</a>
						</div>
					{/each}
				{/if}
			</div>
		</div>
	</div>

	<!-- ── היומן המוטמע (Embedded Google Calendar) ── -->
	<div class="overflow-hidden rounded-2xl border border-white/10 bg-[#161e30] shadow-xl">
		<div class="flex items-center justify-between border-b border-white/10 bg-[#141c2f] px-4 py-2.5">
			<span class="flex items-center gap-2 text-xs font-bold text-gray-200">
				<span>🗓️</span> תצוגת יומן גוגל אינטראקטיבית
			</span>
			<span class="text-[11px] text-gray-400">
				מציג את חשבון Google המחובר בדפדפן שלך
			</span>
		</div>

		<div class="relative w-full overflow-hidden bg-slate-900" style="min-height: 600px;">
			<iframe
				src={embedUrl}
				title="Google Calendar"
				class="h-[600px] w-full border-0"
				style="color-scheme: light;"
				loading="lazy"
			></iframe>
		</div>
	</div>
	{/if}
</div>
