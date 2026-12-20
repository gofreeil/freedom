<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import type { FreedomSite } from '$lib/sitesData';
	import AvatarCropper from './AvatarCropper.svelte';
	import { NETWORK_MSG } from '$lib/forms';

	interface Admin {
		adminEmail: string;
		adminName: string;
		role?: string;
		phone?: string;
		communityId?: string;
		/** כתובת התמונה לתצוגה (פרוקסי/Gravatar) — לא ה-data URL עצמו */
		avatar?: string;
		updatedAt: string;
		updatedBy: string;
	}

	let {
		site,
		editMode = false,
		canUp = false,
		canDown = false,
		onmove,
		oncrown,
		onhistory,
		oninspect
	}: {
		site: FreedomSite & { admin: Admin | null };
		editMode?: boolean;
		/** האם אפשר להזיז את השורה מעלה/מטה (כבוי בקצות הרשימה) */
		canUp?: boolean;
		canDown?: boolean;
		/** שינוי מיקום השורה ברשימה (‎-1 מעלה, 1 מטה) */
		onmove?: (dir: -1 | 1) => void;
		/** פתיחת מודאל הכתרת אדמין מ-Strapi */
		oncrown?: (site: any) => void;
		/** דיווח שינוי להיסטוריית אחורה/קדימה */
		onhistory?: (entry: any) => void;
		/** פתיחת חלונית פירוט הרשאות האדמין */
		oninspect?: (site: any) => void;
	} = $props();

	// ערכי הטופס — מקומיים כדי לא לאבד הקלדה בזמן שמירה/שגיאה.
	// svelte-ignore state_referenced_locally
	let name = $state(site.admin?.adminName ?? '');
	// svelte-ignore state_referenced_locally
	let role = $state(site.admin?.role ?? '');
	// svelte-ignore state_referenced_locally
	let email = $state(site.admin?.adminEmail ?? '');
	// svelte-ignore state_referenced_locally
	let phone = $state(site.admin?.phone ?? '');
	// svelte-ignore state_referenced_locally
	let communityId = $state(site.admin?.communityId ?? '');
	// svelte-ignore state_referenced_locally
	let siteNameVal = $state(site.name ?? '');
	// svelte-ignore state_referenced_locally
	let siteUrlVal = $state(site.url ?? '');

	// סנכרון אם הנתונים מתעדכנים מבחוץ (למשל אחרי הכתרה במודאל או אחורה/קדימה)
	$effect(() => {
		siteNameVal = site.name ?? '';
		siteUrlVal = site.url ?? '';
		siteImageOverride = '';
		avatarUrl = '';
		avatarBroken = false;
		imgOk = true;
		if (site.admin) {
			name = site.admin.adminName ?? '';
			role = site.admin.role ?? '';
			email = site.admin.adminEmail ?? '';
			phone = site.admin.phone ?? '';
			communityId = site.admin.communityId ?? '';
		} else {
			name = '';
			role = '';
			email = '';
			phone = '';
			communityId = '';
		}
	});
	// תמונה *חדשה* שנבחרה עכשיו בקרופר. ריק = התמונה הקיימת נשארת כמו שהיא —
	// הדף כבר לא נושא את ה-data URL הכבד, והשרת משלים אותו מהרשומה השמורה.
	let avatarUrl = $state('');
	let siteImageOverride = $state('');
	let pickedSiteFile = $state<File | null>(null);
	let cropExistingSiteImg = $state(false);
	let siteFileInput = $state<HTMLInputElement | null>(null);
	let siteDragOver = $state(false);
	let busy = $state(false);
	let status = $state<{ type: 'ok' | 'err'; msg: string } | null>(null);
	let imgOk = $state(true);
	let avatarBroken = $state(false);
	let pickedFile = $state<File | null>(null);
	let formEl: HTMLFormElement;
	let fileInput: HTMLInputElement;
	let statusTimer: ReturnType<typeof setTimeout> | undefined;

	// הודעת הצלחה ירוקה נעלמת מעצמה אחרי 2 שניות (שגיאות נשארות)
	function flashOk(msg: string) {
		status = { type: 'ok', msg };
		clearTimeout(statusTimer);
		// הודעה שמסבירה מה קרה (הרשאה ניתנה/הוסרה) נשארת מספיק זמן לקרוא
		statusTimer = setTimeout(() => (status = null), msg.length > 12 ? 9000 : 2000);
	}

	// החלפת אימייל של רכז קיים = אדם אחר: שואלים קודם אם להחליף אותו (הוא מאבד את הרשאת
	// הניהול באתר) או למנות סגן. בלי השאלה הרכז הקודם נשאר אדמין, או הוסר בלי שהתכוונו.
	let askReplace = $state(false);
	let replaceOk = false;
	function revertAdminFields() {
		askReplace = false;
		name = site.admin?.adminName ?? "";
		role = site.admin?.role ?? "";
		email = site.admin?.adminEmail ?? "";
		phone = site.admin?.phone ?? "";
		communityId = site.admin?.communityId ?? "";
	}
	function confirmReplace() {
		replaceOk = true;
		askReplace = false;
		formEl.requestSubmit();
	}

	const hasAdmin = $derived(!!site.admin);
	// התמונה לתצוגה: מה שהועלה/הוגדר מקומית, אחרת האפקטיבית מהשרת (Gravatar וכו')
	const avatar = $derived(avatarUrl.trim() ? avatarUrl : (site.admin?.avatar ?? ''));
	const displayedSiteImage = $derived(siteImageOverride || site.image || '');

	async function onSiteCropSave(dataUrl: string) {
		siteImageOverride = dataUrl;
		imgOk = true;
		pickedSiteFile = null;
		cropExistingSiteImg = false;
		await tick();
		formEl.requestSubmit();
	}

	function handleIncomingSiteFile(f: File | null | undefined) {
		if (!f) return;
		const isImg = f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg|avif|bmp|jfif)$/i.test(f.name);
		if (!isImg) {
			status = { type: 'err', msg: 'יש לבחור קובץ תמונה בלבד' };
			return;
		}
		pickedSiteFile = f;
	}

	function onSiteDragEnter(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		siteDragOver = true;
	}
	function onSiteDragOver(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
		siteDragOver = true;
	}
	function onSiteDragLeave(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		const el = e.currentTarget as HTMLElement | null;
		if (el && !el.contains(e.relatedTarget as Node)) {
			siteDragOver = false;
		}
	}
	function onSiteDrop(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		siteDragOver = false;
		const f = e.dataTransfer?.files?.[0];
		handleIncomingSiteFile(f);
	}

	// קישור וואטסאפ: 05x-xxxxxxx → 9725xxxxxxxx
	const waHref = $derived.by(() => {
		const digits = phone.replace(/\D/g, '');
		if (!digits) return '';
		return `https://wa.me/${digits.startsWith('0') ? '972' + digits.slice(1) : digits}`;
	});
	const mailHref = $derived(email.trim() ? `mailto:${email.trim()}` : '');
	// צ'אט בקהילה בשכונה: לפי מזהה מפורש, ואם אין — ניסיון לפי האימייל (חשבון credentials)
	const chatHref = $derived.by(() => {
		const id = communityId.trim() || (email.trim() ? `credentials_${email.trim().toLowerCase()}` : '');
		return id ? `https://community.gofreeil.com/admin/users/${encodeURIComponent(id)}#chat` : '';
	});

	const contactBtnCls =
		'flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#1b2335] text-sm transition hover:bg-[#333a4a]';

	// שמירה אוטומטית ביציאה משדה שהשתנה (onchange) — אין כפתור "שמור".
	function autoSave() {
		if (!name.trim()) return; // בלי שם אין מה לשמור
		formEl.requestSubmit();
	}

	// בחירת קובץ תמונה (במצב עריכה)
	function pickPhoto() {
		if (!name.trim()) {
			status = { type: 'err', msg: 'צריך למלא שם אדמין לפני העלאת תמונה' };
			return;
		}
		fileInput.click();
	}
	function handleIncomingFile(f: File | null | undefined) {
		if (!f) return;
		const isImg = f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg|avif|bmp|jfif)$/i.test(f.name);
		if (!isImg) {
			status = { type: 'err', msg: 'יש לבחור קובץ תמונה בלבד' };
			return;
		}
		if (!name.trim()) {
			status = { type: 'err', msg: 'צריך למלא שם אדמין לפני העלאת תמונה' };
			return;
		}
		pickedFile = f;
	}

	function onFileChosen(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		handleIncomingFile(f);
		input.value = ''; // מאפשר לבחור שוב את אותו קובץ
	}

	// גרירת קובץ תמונה ישירות אל העיגול (במצב עריכה)
	let dragOver = $state(false);
	function onDragEnter(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		dragOver = true;
	}
	function onDragOver(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		if (e.dataTransfer) {
			e.dataTransfer.dropEffect = 'copy';
		}
		dragOver = true;
	}
	function onDragLeave(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		const el = e.currentTarget as HTMLElement | null;
		if (el && !el.contains(e.relatedTarget as Node)) {
			dragOver = false;
		}
	}
	async function onDrop(e: DragEvent) {
		e.preventDefault();
		e.stopPropagation();
		dragOver = false;
		const f = e.dataTransfer?.files?.[0];
		if (f) {
			handleIncomingFile(f);
			return;
		}
		const imgUrl = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain');
		if (imgUrl && /^https?:\/\/.+/i.test(imgUrl)) {
			try {
				const res = await fetch(imgUrl);
				const blob = await res.blob();
				if (blob.type.startsWith('image/')) {
					handleIncomingFile(new File([blob], 'avatar.jpg', { type: blob.type }));
				}
			} catch {
				// שגיאת CORS או רשת מקוונת
			}
		}
	}

	function onPaste(e: ClipboardEvent) {
		const items = e.clipboardData?.items;
		if (!items) return;
		for (const item of items) {
			if (item.type.startsWith('image/')) {
				const f = item.getAsFile();
				if (f) {
					e.preventDefault();
					handleIncomingFile(f);
					return;
				}
			}
		}
	}
	async function onCropSave(dataUrl: string) {
		pickedFile = null;
		avatarUrl = dataUrl;
		avatarBroken = false;
		// ממתינים לעדכון ה-DOM — אחרת השדה החבוי avatarUrl נשלח עם הערך הישן (ריק)
		await tick();
		formEl.requestSubmit();
	}

	// חיצי סידור — כפתורים זעירים בעמודה השמאלית
	const moveBtnCls =
		'flex h-[15px] w-6 items-center justify-center rounded border border-white/10 bg-[#1b2335] text-[9px] leading-none text-gray-300 transition hover:border-sky-400/60 hover:bg-[#333a4a] hover:text-sky-300 disabled:cursor-default disabled:opacity-20 disabled:hover:border-white/10 disabled:hover:bg-[#1b2335] disabled:hover:text-gray-300';

	const inputCls =
		'w-full rounded-lg border border-white/10 bg-[#1b2335] px-2.5 py-2.5 text-[13px] text-white placeholder:text-gray-500 focus:border-sky-500 focus:outline-none';
	// שדה שם האדמין — פונט גדול יותר ובצבע זהב
	const nameInputCls =
		'w-full rounded-lg border border-white/10 bg-[#1b2335] px-2.5 py-2.5 text-[15px] font-bold text-amber-400 placeholder:font-normal placeholder:text-gray-500 focus:border-sky-500 focus:outline-none';
</script>

<form
	method="POST"
	action="?/assign"
	style="display: contents"
	novalidate
	bind:this={formEl}
	use:enhance={({ action, cancel }) => {
		const isRemove = action.search.includes('remove');
		const prevEmail = site.admin?.adminEmail?.trim().toLowerCase() ?? '';
		if (!isRemove && prevEmail && prevEmail !== email.trim().toLowerCase() && !replaceOk) {
			askReplace = true;
			cancel();
			return;
		}
		replaceOk = false;
		askReplace = false;
		busy = true;
		clearTimeout(statusTimer);
		status = null;
		return async ({ result, update }) => {
			busy = false;
			if (result.type === 'success') {
				// שדה אופציונלי שהשרת התאים/השמיט (טלפון, כתובת) — נשמר, והשורה אומרת מה השתנה
				const data = result.data as { notice?: string; info?: string; adapted?: Record<string, string> } | undefined;
				if (data?.notice) status = { type: 'err', msg: `נשמר, אבל ${data.notice}` };
				else flashOk(data?.info ?? (isRemove ? 'הוסר' : 'נשמר ✓'));
				// השרת התאים/השמיט שדה אופציונלי — השורה מציגה את הערך שנשמר, לא את מה שהוקלד
				const ad = data?.adapted;
				if (ad) {
					if (ad.adminEmail !== undefined) email = ad.adminEmail;
					if (ad.phone !== undefined) phone = ad.phone;
					if (ad.communityId !== undefined) communityId = ad.communityId;
					if (ad.siteUrl !== undefined) siteUrlVal = ad.siteUrl;
					if (ad.siteImage !== undefined) siteImageOverride = ad.siteImage;
				}
				if (result.data?.historyEntry) onhistory?.(result.data.historyEntry);
				if (isRemove) {
					// מנקה רק את נתוני האדמין (המסגרות והתמונה) — שורת האתר עצמה קבועה ולא נמחקת
					name = '';
					role = '';
					email = '';
					phone = '';
					communityId = '';
					avatarUrl = '';
					avatarBroken = false;
				}
			} else if (result.type === 'failure') {
				status = { type: 'err', msg: (result.data?.error as string) ?? 'הפעולה נכשלה' };
			} else if (result.type === 'error') {
				// כשל רשת: update() היה מרנדר דף שגיאה במקום הפאנל ומוחק את מה שהוקלד
				status = { type: 'err', msg: NETWORK_MSG };
				return;
			} else {
				status = { type: 'err', msg: 'אירעה שגיאה' };
			}
			await update({ reset: false });
			// אחרי שהנתונים התרעננו התמונה החדשה כבר מגיעה מהשרת ככתובת —
			// משחררים את ה-data URL כדי שהשמירות הבאות לא ישלחו אותו שוב.
			if (result.type === 'success') avatarUrl = '';
		};
	}}
	onpaste={onPaste}
>
	<input type="hidden" name="siteId" value={site.id} />
	<!-- התמונה נשלחת תמיד כערך חבוי (מוזנת דרך הקרופר) -->
	<input type="hidden" name="avatarUrl" value={avatarUrl} />
	<input type="hidden" name="siteImage" value={siteImageOverride} />
	{#if !editMode}
		<!-- מחוץ למצב עריכה — פרטי הקשר עוברים כערכים חבויים כדי לא להימחק בשמירה -->
		<input type="hidden" name="adminEmail" value={email} />
		<input type="hidden" name="phone" value={phone} />
		<input type="hidden" name="communityId" value={communityId} />
		<input type="hidden" name="siteName" value={siteNameVal} />
		<input type="hidden" name="siteUrl" value={siteUrlVal} />
	{/if}

	<!-- תמונת האדמין (בצד ימין; בלי padding אנכי — כך העיגול לא מגביה את השורה) -->
	<div class="flex items-center justify-center">
		{#if editMode}
			<button
				type="button"
				onclick={pickPhoto}
				ondragenter={onDragEnter}
				ondragover={onDragOver}
				ondragleave={onDragLeave}
				ondrop={onDrop}
				onpaste={onPaste}
				title="העלאת תמונה — לחיצה לבחירה, גרירת קובץ לכאן או הדבקה (Ctrl+V)"
				aria-label="העלאת תמונת האדמין"
				class="group relative h-[86px] w-[86px] flex-shrink-0 overflow-hidden rounded-full border border-dashed bg-[#1b2335] transition-all {dragOver
					? 'border-2 border-sky-400 bg-sky-500/30 ring-4 ring-sky-400/30 scale-105'
					: 'border-sky-400/60 hover:border-sky-300'}"
			>
				{#if avatar && !avatarBroken}
					<img src={avatar} alt="" loading="lazy" decoding="async" class="pointer-events-none h-full w-full object-cover" onerror={() => (avatarBroken = true)} />
				{:else}
					<span class="pointer-events-none flex h-full w-full items-center justify-center text-lg" aria-hidden="true">👤</span>
				{/if}
				<span
					class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/45 text-base transition {dragOver ? 'bg-sky-950/85 text-sky-300 font-bold' : 'opacity-70 group-hover:opacity-100'}"
					aria-hidden="true"
				>
					{#if dragOver}
						<span class="text-xl">📥</span>
						<span class="text-[10px] text-sky-200">שחרר כאן</span>
					{:else}
						📷
					{/if}
				</span>
			</button>
			<input type="file" accept="image/*" hidden bind:this={fileInput} onchange={onFileChosen} />
		{:else}
			<button
				type="button"
				onclick={() => hasAdmin && oninspect?.(site)}
				disabled={!hasAdmin}
				title={hasAdmin ? 'לחצו לצפייה בהרשאות האדמין' : ''}
				aria-label={hasAdmin ? `הרשאות של ${name || 'האדמין'}` : 'אין אדמין ממונה'}
				class="h-[86px] w-[86px] flex-shrink-0 overflow-hidden rounded-full border border-white/15 bg-[#1b2335] transition {hasAdmin ? 'cursor-pointer hover:border-amber-400/70 hover:ring-2 hover:ring-amber-400/25' : 'cursor-default'}"
			>
				{#if avatar && !avatarBroken}
					<img
						src={avatar}
						alt={name || 'תמונת האדמין'}
						loading="lazy"
						decoding="async"
						class="h-full w-full object-cover"
						onerror={() => (avatarBroken = true)}
					/>
				{:else}
					<div class="flex h-full w-full items-center justify-center text-lg" aria-hidden="true">👤</div>
				{/if}
			</button>
		{/if}
	</div>

	<!-- שם האדמין -->
	<!-- שורת רווח בלתי-נראית מעל, בגובה שורת שם האתר שבעמודת התפקיד,
	     כדי ששתי המסגרות יישבו על אותו קו -->
	<div class="min-w-0">
		{#if editMode && oncrown}
			<button
				type="button"
				onclick={() => oncrown?.(site)}
				class="mb-1 flex items-center gap-1 text-[11px] font-bold text-amber-400 hover:text-amber-300 transition"
				title="חיפוש ושיוך משתמש מתוך כלל משתמשי Strapi (לפי שם, טלפון או אימייל)"
			>
				<span>👑</span> <span>שייך משתמש מ-Strapi</span>
			</button>
		{:else}
			<div class="invisible mb-1 text-sm font-bold" aria-hidden="true">·</div>
		{/if}
		<input
			name="adminName"
			bind:value={name}
			onchange={autoSave}
			placeholder="שם"
			aria-label="שם האדמין"
			class={nameInputCls}
		/>
	</div>

	<!-- תפקיד / הערה — ומעל המסגרת שם האתר בכחול, צמוד לקצה השמאלי -->
	<div class="min-w-0">
		{#if editMode}
			<input
				name="siteName"
				bind:value={siteNameVal}
				onchange={autoSave}
				placeholder="שם האתר / תפקיד"
				aria-label="שם האתר או התפקיד"
				class="-ml-[26px] mb-1 block w-full rounded-md border border-sky-400/30 bg-[#1b2335] px-2 py-0.5 text-left text-sm font-bold text-sky-400 focus:border-sky-400 focus:outline-none"
			/>
		{:else}
			<a
				href={siteUrlVal || '#'}
				target={siteUrlVal ? '_blank' : undefined}
				rel={siteUrlVal ? 'noopener' : undefined}
				class="-ml-[26px] mb-1 block truncate text-left text-sm font-bold text-sky-400 transition hover:text-sky-300 hover:underline"
			>
				{siteNameVal}
			</a>
		{/if}
		<input
			name="role"
			bind:value={role}
			onchange={autoSave}
			placeholder="תפקיד / הערה"
			aria-label="תפקיד או הערה"
			class={inputCls}
		/>
	</div>

	<!-- אתר (קישור לאתר עצמו, או עריכת תמונה עם זום במצב עריכה) -->
	<div class="mr-[26px] flex min-w-0 items-center gap-2">
		{#if editMode}
			<div
				role="region"
				aria-label="העלאה או גרירת תמונת אתר"
				ondragenter={onSiteDragEnter}
				ondragover={onSiteDragOver}
				ondragleave={onSiteDragLeave}
				ondrop={onSiteDrop}
				class="group relative h-[80px] w-[80px] flex-shrink-0 overflow-hidden rounded-xl border border-dashed bg-[#1b2335] transition-all {siteDragOver
					? 'border-2 border-sky-400 bg-sky-500/30 ring-4 ring-sky-400/30 scale-105'
					: 'border-sky-400/60'}"
			>
				{#if displayedSiteImage && imgOk}
					<img src={displayedSiteImage} alt="" loading="lazy" decoding="async" class="pointer-events-none h-full w-full object-cover" onerror={() => (imgOk = false)} />
				{:else}
					<div class="pointer-events-none flex h-full w-full items-center justify-center text-2xl">🕊️</div>
				{/if}
				<div class="absolute inset-0 flex items-center justify-center gap-1 transition {siteDragOver ? 'bg-sky-950/85 opacity-100' : 'bg-black/55 opacity-80 group-hover:opacity-100'}">
					{#if siteDragOver}
						<span class="pointer-events-none flex flex-col items-center text-[10px] font-bold text-sky-200">
							<span class="text-lg">📥</span>
							<span>שחרר כאן</span>
						</span>
					{:else}
						{#if displayedSiteImage && imgOk}
							<button
								type="button"
								onclick={() => (cropExistingSiteImg = true)}
								title="זום ומיקום לתמונת האתר"
								aria-label="זום ומיקום לתמונת האתר"
								class="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-600/90 text-xs text-white hover:bg-sky-500"
							>
								✂️
							</button>
						{/if}
						<button
							type="button"
							onclick={() => siteFileInput?.click()}
							title="העלאה או גרירת תמונת אתר חדשה"
							aria-label="העלאה או גרירת תמונת אתר חדשה"
							class="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-xs text-white hover:bg-white/30"
						>
							📷
						</button>
					{/if}
				</div>
				<input
					type="file"
					accept="image/*"
					hidden
					bind:this={siteFileInput}
					onchange={(e) => {
						const input = e.currentTarget as HTMLInputElement;
						handleIncomingSiteFile(input.files?.[0]);
						input.value = '';
					}}
				/>
			</div>
		{:else}
			<a
				href={site.url || '#'}
				target={site.url ? '_blank' : undefined}
				rel={site.url ? 'noopener' : undefined}
				title={site.name}
				class="flex min-w-0 items-center gap-2"
			>
				<div class="h-[80px] w-[80px] flex-shrink-0 overflow-hidden rounded-xl bg-[#1b2335]">
					{#if displayedSiteImage && imgOk}
						<img src={displayedSiteImage} alt="" loading="lazy" decoding="async" class="h-full w-full object-cover" onerror={() => (imgOk = false)} />
					{:else}
						<div class="flex h-full w-full items-center justify-center text-2xl">🕊️</div>
					{/if}
				</div>
			</a>
		{/if}
	</div>

	<!-- יצירת קשר והרשאות -->
	<div class="flex items-center justify-center gap-1">
		{#if hasAdmin && oninspect}
			<button
				type="button"
				onclick={() => oninspect?.(site)}
				title="צפה בהרשאות שהאדמין קיבל"
				aria-label="צפה בהרשאות האדמין"
				class="{contactBtnCls} hover:border-amber-400/50"
			>
				🔑
			</button>
		{/if}
		{#if waHref}
			<a href={waHref} target="_blank" rel="noopener" title="וואטסאפ" aria-label="וואטסאפ" class={contactBtnCls}>💬</a>
		{:else}
			<span class="{contactBtnCls} cursor-default opacity-25" title="אין טלפון — מלאו במצב עריכה" aria-hidden="true">💬</span>
		{/if}
		{#if mailHref}
			<a href={mailHref} title="שליחת אימייל" aria-label="שליחת אימייל" class={contactBtnCls}>📧</a>
		{:else}
			<span class="{contactBtnCls} cursor-default opacity-25" title="אין אימייל — מלאו במצב עריכה" aria-hidden="true">📧</span>
		{/if}
		{#if chatHref}
			<a href={chatHref} target="_blank" rel="noopener" title="הודעה בצ'אט קהילה בשכונה" aria-label="הודעה בצ'אט קהילה בשכונה" class={contactBtnCls}>🏘️</a>
		{:else}
			<span class="{contactBtnCls} cursor-default opacity-25" title="אין מזהה/אימייל — מלאו במצב עריכה" aria-hidden="true">🏘️</span>
		{/if}
	</div>

	<!-- סידור השורה + הסרה — רק במצב עריכה -->
	<div class="flex items-center justify-end gap-1.5">
		{#if editMode}
			<!-- חיצים לשינוי מיקום האתר ברשימה -->
			<span class="flex flex-col gap-0.5">
				<button
					type="button"
					onclick={() => onmove?.(-1)}
					disabled={!canUp}
					title="העלאת האתר למעלה"
					aria-label="העלאת האתר למעלה"
					class={moveBtnCls}
				>
					▲
				</button>
				<button
					type="button"
					onclick={() => onmove?.(1)}
					disabled={!canDown}
					title="הורדת האתר למטה"
					aria-label="הורדת האתר למטה"
					class={moveBtnCls}
				>
					▼
				</button>
			</span>
		{/if}
		{#if editMode && hasAdmin}
			<button
				type="submit"
				formaction="?/remove"
				formnovalidate
				disabled={busy}
				title="הסרת האדמין"
				aria-label="הסרת האדמין"
				class="rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50"
			>
				🗑
			</button>
		{/if}
	</div>

	<!-- פרטי קשר — נערכים רק במצב עריכה, בשורת-משנה מתחת לשורה -->
	{#if editMode}
		<div class="col-span-full flex flex-wrap items-center gap-2 pb-1.5">
			<input
				name="adminEmail"
				type="email"
				bind:value={email}
				onchange={autoSave}
				placeholder="אימייל"
				aria-label="אימייל האדמין"
				dir="ltr"
				class="{inputCls} max-w-[210px] text-right"
			/>
			<input
				name="phone"
				bind:value={phone}
				onchange={autoSave}
				placeholder="טלפון (לוואטסאפ)"
				aria-label="טלפון האדמין"
				dir="ltr"
				class="{inputCls} max-w-[160px] text-right"
			/>
			<input
				name="communityId"
				bind:value={communityId}
				onchange={autoSave}
				placeholder="מזהה בקהילה בשכונה"
				aria-label="מזהה המשתמש בקהילה בשכונה"
				dir="ltr"
				class="{inputCls} max-w-[190px] text-right"
			/>
			<input
				name="siteUrl"
				bind:value={siteUrlVal}
				onchange={autoSave}
				placeholder="כתובת האתר (URL)"
				aria-label="כתובת האתר"
				dir="ltr"
				class="{inputCls} max-w-[220px] text-right"
			/>
		</div>
	{/if}

	{#if askReplace}
		<div class="col-span-full -mt-0.5 flex flex-wrap items-center gap-2 rounded-lg border border-amber-400/60 bg-amber-500/10 px-2.5 py-2 text-xs font-semibold text-amber-100" role="alert">
			<span>האימייל של הרכז ב{site.name} השתנה. להחליף את {site.admin?.adminName} או למנות לו סגן?</span>
			<button type="button" onclick={confirmReplace} title="הרכז החדש נשמר; הקודם מאבד את הרשאת הניהול באתר ומפסיק לקבל התראות" class="rounded-lg bg-amber-500 px-3 py-1.5 font-black text-black hover:bg-amber-400">להחליף אותו</button>
			<button type="button" onclick={() => { revertAdminFields(); oncrown?.(site); }} title="הרכז הקיים נשאר; פותח חיפוש משתמש למינוי סגן" class="rounded-lg border border-emerald-400/60 px-3 py-1.5 font-bold text-emerald-200 hover:bg-emerald-500/15">למנות סגן</button>
			<button type="button" onclick={revertAdminFields} class="rounded-lg border border-white/15 px-3 py-1.5 font-bold text-gray-300 hover:bg-white/10">ביטול</button>
		</div>
	{/if}

	<!-- סטטוס (משתרע על כל הרוחב, מופיע רק כשיש) -->
	{#if status}
		<div class="col-span-full -mt-0.5 pb-1 text-[11px] font-semibold {status.type === 'ok' ? 'text-emerald-400' : 'text-red-400'}">
			{site.name}: {status.msg}
		</div>
	{/if}
</form>

{#if pickedFile}
	<AvatarCropper file={pickedFile} onsave={onCropSave} oncancel={() => (pickedFile = null)} />
{/if}

{#if pickedSiteFile}
	<AvatarCropper
		file={pickedSiteFile}
		shape="square"
		onsave={onSiteCropSave}
		oncancel={() => (pickedSiteFile = null)}
	/>
{:else if cropExistingSiteImg && displayedSiteImage}
	<AvatarCropper
		src={displayedSiteImage}
		shape="square"
		onsave={onSiteCropSave}
		oncancel={() => (cropExistingSiteImg = false)}
	/>
{/if}
