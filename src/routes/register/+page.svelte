<script lang="ts">
	import { tick, untrack } from 'svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import FormAlert from '$lib/components/FormAlert.svelte';
	import { signIn } from '@auth/sveltekit/client';
	import { enhance } from '$app/forms';
	import { describeInvalid, failureText, invalidFields, showFeedback, NETWORK_MSG } from '$lib/forms';

	let { data, form } = $props();

	// ערכים שחזרו מהשרת אחרי כישלון (גם בלי JavaScript) — לא מבקשים להקליד מחדש
	let name = $state(untrack(() => form?.name ?? ''));
	let email = $state(untrack(() => form?.email ?? ''));
	let password = $state('');
	let loading = $state(false);
	let oauthLoading = $state<'google' | 'facebook' | null>(null);
	let formEl = $state<HTMLFormElement | null>(null);

	// משוב ליד הכפתור — לא בראש הדף ולא בבועת הדפדפן (בדפדפני-פנים של וואטסאפ/טלגרם היא לא מוצגת)
	let missing = $state<string[]>([]);
	let localError = $state('');
	/** החשבון נוצר אבל הכניסה האוטומטית אחריו נכשלה */
	let createdNoLogin = $state(false);
	/** האם להציג את השגיאה שהשרת החזיר (נכבה בתחילת כל שליחה, כדי שלא תישאר שגיאה ישנה) */
	let showServer = $state(true);
	const message = $derived(localError || (showServer ? (form?.error ?? '') : ''));
	const kind = $derived(localError ? '' : showServer ? (form?.kind ?? '') : '');

	const FIELD_NAMES = { name: 'שם מלא', email: 'אימייל', password: 'סיסמה' };
	const loginHref = $derived(
		`/login?redirect=${encodeURIComponent(data.redirectTo || '/')}${email.trim() ? `&email=${encodeURIComponent(email.trim())}` : ''}`
	);
	const forgotHref = $derived(
		email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : '/forgot-password'
	);

	// signIn('google') ב-Auth.js הוא גם הרשמה וגם התחברות — אין צורך בלוגיקת שרת נפרדת.
	// welcome=new מפעיל את מסך "ברוכים המצטרפים" עם רשת האתרים, כמו במסלול האימייל.
	function oauth(provider: 'google' | 'facebook') {
		oauthLoading = provider;
		const cbUrl = new URL(data.redirectTo || '/', window.location.origin);
		cbUrl.searchParams.set('welcome', 'new');
		signIn(provider, { callbackUrl: `${cbUrl.pathname}${cbUrl.search}${cbUrl.hash}` });
	}
</script>

<svelte:head><title>הרשמה</title></svelte:head>

<div class="min-h-[80vh] flex items-center justify-center px-4 py-12" dir="rtl">
	<div class="w-full max-w-md rounded-3xl border border-white/10 bg-[#0f172a] p-8 shadow-2xl">
		<div class="mb-6 text-center">
			<div class="mb-3 text-4xl">🕊️</div>
			<h1 class="text-2xl font-black text-white">הרשמה</h1>
			<p class="mt-1 text-sm text-gray-400">הצטרפו למערכת המאוחדת של יוצאים לחירות</p>
		</div>

		<div class="mb-5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-4 py-3 text-center text-sm font-semibold leading-relaxed text-emerald-100">
			🕊️ מי שנרשם כאן מזוהה <span class="font-black text-white">אוטומטית בכל אתרי יוצאים לחירות</span> — חשבון אחד לכל הרשת.
		</div>

		<form
			bind:this={formEl}
			method="POST"
			novalidate
			use:enhance={({ cancel }) => {
				// שליחה כבר בדרך (Enter, לחיצה חוזרת) — לא שולחים שוב
				if (loading) return cancel();
				missing = [];
				localError = '';
				createdNoLogin = false;
				showServer = false;
				// בדיקה שלנו במקום הבועה של הדפדפן: בדפדפני-פנים של וואטסאפ/טלגרם היא לא מוצגת והלחיצה
				// נראית כאילו לא עשתה כלום
				const bad = invalidFields(formEl);
				if (bad.length) {
					missing = describeInvalid(bad, FIELD_NAMES);
					tick().then(() => showFeedback('register-feedback', bad[0]));
					return cancel();
				}
				loading = true;
				return async ({ result, update }) => {
					let leaving = false;
					try {
						// תקלת רשת / שרת שלא ענה: לא מרנדרים דף שגיאה (הוא מוחק את הטופס)
						if (result.type === 'error') {
							localError = NETWORK_MSG;
							return;
						}
						if (result.type === 'success') {
							// נרשם ב-Strapi המשותף — מתחברים אוטומטית.
							// welcome=new מפעיל את מסך "ברוכים המצטרפים" עם רשת האתרים.
							createdNoLogin = true;
							const cbUrl = new URL(data.redirectTo || '/', window.location.origin);
							cbUrl.searchParams.set('welcome', 'new');
							const res = await signIn('credentials', {
								email: email.trim().toLowerCase(),
								password,
								redirect: false,
								callbackUrl: `${cbUrl.pathname}${cbUrl.search}${cbUrl.hash}`
							});
							if (res?.error || !res?.url) {
								localError =
									'החשבון נוצר, אבל הכניסה האוטומטית לא הצליחה. לחצו "התחברות" והיכנסו עם אותו אימייל ואותה סיסמה.';
								return;
							}
							leaving = true;
							window.location.href = res.url;
							return;
						}
						showServer = true;
						await update({ reset: false });
					} catch (e) {
						localError = failureText(e, 'ההרשמה לא הושלמה. מה שמילאתם נשמר — נסו שוב.');
					} finally {
						if (!leaving) {
							loading = false;
							await tick();
							showFeedback('register-feedback');
						}
					}
				};
			}}
			class="space-y-4"
		>
			<input name="name" bind:value={name} placeholder="שם מלא" maxlength="60" autocomplete="name"
				class="w-full rounded-xl border border-white/10 bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none" />
			<input name="email" type="email" required bind:value={email} placeholder="אימייל" aria-label="אימייל" autocomplete="email" inputmode="email" maxlength="254"
				class="w-full rounded-xl border border-white/10 bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none" />
			<PasswordInput name="password" required minlength={6} bind:value={password} placeholder="סיסמה (לפחות 6 תווים)" aria-label="סיסמה" autocomplete="new-password"
				class="w-full rounded-xl border border-white/10 bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none" />

			<FormAlert id="register-feedback" title={missing.length ? 'ההרשמה עוד לא נשלחה' : createdNoLogin ? '' : 'ההרשמה לא הושלמה'} {missing} {message} tone={createdNoLogin ? 'warn' : 'error'}>
				{#if kind === 'exists' || createdNoLogin}
					<div class="mt-2 flex flex-wrap gap-2">
						<a href={loginHref} class="rounded-full bg-white px-4 py-1.5 text-xs font-bold text-gray-900 hover:bg-gray-100">התחברות</a>
						{#if kind === 'exists'}
							<a href={forgotHref} class="rounded-full border border-white/30 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/10">שכחתי סיסמה</a>
						{/if}
					</div>
				{/if}
			</FormAlert>

			<button type="submit" disabled={loading}
				class="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3.5 font-bold text-white transition hover:from-blue-500 hover:to-purple-500 disabled:opacity-60">
				{loading ? 'נרשם...' : 'הרשמה'}
			</button>
		</form>

		{#if data.oauth?.google || data.oauth?.facebook}
		<div class="my-5 flex items-center gap-3">
			<div class="h-px flex-1 bg-white/10"></div>
			<span class="text-xs text-gray-500">או</span>
			<div class="h-px flex-1 bg-white/10"></div>
		</div>
		{/if}

		{#if data.oauth?.google}
		<button
			type="button"
			onclick={() => oauth('google')}
			disabled={loading || oauthLoading !== null}
			class="mb-3 flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-4 py-3 font-bold text-gray-900 transition hover:bg-gray-50 disabled:opacity-60"
		>
			<svg class="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
				<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
				<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
				<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
				<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
			</svg>
			המשך עם Google
		</button>
		{/if}
		{#if data.oauth?.facebook}
		<button
			type="button"
			onclick={() => oauth('facebook')}
			disabled={loading || oauthLoading !== null}
			class="mb-6 flex w-full items-center justify-center gap-3 rounded-2xl bg-[#1877F2] px-4 py-3 font-bold text-white transition hover:bg-[#166FE5] disabled:opacity-60"
		>
			<svg class="h-5 w-5" fill="white" viewBox="0 0 24 24" aria-hidden="true">
				<path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
			</svg>
			המשך עם Facebook
		</button>
		{/if}

		<p class="mt-6 text-center text-sm text-gray-400">
			כבר יש לכם חשבון?
			<a href="/login?redirect={encodeURIComponent(data.redirectTo || '/')}" class="font-bold text-purple-400 hover:text-purple-300">התחברות</a>
		</p>
	</div>
</div>
