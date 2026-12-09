<script lang="ts">
	import { tick, untrack } from 'svelte';
	import FirstTimeTip from '$lib/components/FirstTimeTip.svelte';
	import PasswordInput from '$lib/components/PasswordInput.svelte';
	import FormAlert from '$lib/components/FormAlert.svelte';
	import { signIn } from '@auth/sveltekit/client';
	import { describeInvalid, failureText, invalidFields, showFeedback } from '$lib/forms';

	let { data } = $props();

	let email = $state(untrack(() => data.email ?? ''));
	let password = $state('');
	let loading = $state<'google' | 'facebook' | 'credentials' | 'sso' | null>(null);
	/** שגיאת הכניסה בסיסמה — מוצגת ליד הכפתור. wrong = אימייל/סיסמה שגויים; service = תקלה אצלנו; net = רשת */
	let err = $state<{ kind: 'wrong' | 'service' | 'net'; text: string } | null>(null);
	let missing = $state<string[]>([]);
	let formEl = $state<HTMLFormElement | null>(null);
	const FIELD_NAMES = { email: 'אימייל', password: 'סיסמה' };

	// האימייל שהוקלד נשלח לדף השחזור - לא צריך להקליד אותו פעמיים.
	// כפתור וואטסאפ לאדמין הרשת - למי שנתקע עם הסיסמה/הכניסה
	const waHref = $derived(`https://wa.me/${data.supportWa}?text=${encodeURIComponent('שלום, אני מתקשה להתחבר לחשבון שלי באתר. אשמח לעזרה.')}`);
	const forgotHref = $derived(
		email.includes('@') ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : '/forgot-password'
	);

	const isSuperEmail = $derived(email.trim().toLowerCase() === 'yahavanter@gmail.com');

	// מוסיף welcome=back ליעד — מפעיל את מסך "ברוכים השבים" אחרי ההתחברות
	function withWelcome(dest: string): string {
		try {
			const u = new URL(dest, window.location.origin);
			u.searchParams.set('welcome', 'back');
			return `${u.pathname}${u.search}${u.hash}`;
		} catch {
			return '/?welcome=back';
		}
	}

	function oauth(provider: 'google' | 'facebook') {
		loading = provider;
		signIn(provider, { callbackUrl: withWelcome(data.redirectTo || '/') });
	}

	async function credentials(e: Event) {
		e.preventDefault();
		if (loading) return;
		err = null;
		missing = [];
		// בדיקה שלנו במקום הבועה של הדפדפן: בדפדפני-פנים של וואטסאפ/טלגרם היא לא מוצגת
		const bad = invalidFields(formEl);
		if (bad.length) {
			missing = describeInvalid(bad, FIELD_NAMES);
			await tick();
			showFeedback('login-feedback', bad[0]);
			return;
		}
		loading = 'credentials';
		let leaving = false;
		try {
			const res = await signIn('credentials', {
				email: email.trim().toLowerCase(),
				password,
				redirect: false,
				callbackUrl: data.redirectTo || '/'
			});
			if (res?.error) {
				// strapi_unavailable (ראו src/auth.ts): שרת ההתחברות לא ענה — לא אומרים "סיסמה שגויה"
				err =
					res.error === 'CredentialsSignin' && res.code !== 'strapi_unavailable'
						? { kind: 'wrong', text: 'אימייל או סיסמה שגויים.' }
						: {
								kind: 'service',
								text: 'שרת ההתחברות לא ענה כרגע, ולכן לא בדקנו את הסיסמה. זו תקלה זמנית אצלנו — נסו שוב בעוד רגע.'
							};
				return;
			}
			leaving = true;
			window.location.href = withWelcome(data.redirectTo || '/');
		} catch (e) {
			err = { kind: 'net', text: failureText(e, 'ההתחברות לא הושלמה. נסו שוב.') };
		} finally {
			if (!leaving) {
				loading = null;
				await tick();
				if (err || missing.length) showFeedback('login-feedback');
			}
		}
	}

	// SSO: מפנים לקהילת "יוצאים לחירות", היא קובעת את העוגייה המשותפת gofreeil-auth
	// על .gofreeil.com ומחזירה ל-callback שמקים סשן דרך ספק gofreeil-sso.
	// מי שאין לו חשבון בקהילה לא מוחזר לכאן עם שגיאה: אתר הקהילה מציע לו שם
	// כניסה בלחיצה (Google/Facebook) ומחזיר אותו לכאן כבר מחובר.
	function communitySSO() {
		loading = 'sso';
		const callback = `${window.location.origin}/auth/community-callback?returnTo=${encodeURIComponent(data.redirectTo || '/')}`;
		window.location.href = `https://community.gofreeil.com/sso?callback=${encodeURIComponent(callback)}`;
	}

	// זוהה מראש לפי העוגייה המשותפת: אין צורך לעבור דרך אתר הקהילה, ה-callback
	// המקומי מקים סשן ישירות מהעוגייה.
	function continueAsCommunityUser() {
		loading = 'sso';
		window.location.href = `/auth/community-callback?returnTo=${encodeURIComponent(data.redirectTo || '/')}`;
	}

	async function loginAsRole(role: 'super_admin' | 'admin' | 'user' | 'guest') {
		try {
			if (role === 'guest') {
				document.cookie = 'super_view_role=guest; path=/; max-age=604800; SameSite=Lax';
				window.location.href = withWelcome(data.redirectTo || '/');
				return;
			}
			if (role === 'super_admin') {
				document.cookie = 'super_view_role=; path=/; max-age=0; SameSite=Lax';
			} else {
				document.cookie = `super_view_role=${role}; path=/; max-age=604800; SameSite=Lax`;
			}

			await signIn('role-login', {
				role,
				redirect: true,
				callbackUrl: withWelcome(data.redirectTo || '/')
			});
		} catch (e) {
			console.error('Role login failed:', e);
			loading = null;
		}
	}
</script>

<svelte:head><title>התחברות</title></svelte:head>

<div class="min-h-[80vh] flex items-center justify-center px-4 py-12" dir="rtl">
	<div class="w-full max-w-md rounded-3xl border border-white/10 bg-[#0f172a] p-8 shadow-2xl">
		<div class="mb-6 text-center">
			<div class="mb-3 text-4xl">🕊️</div>
			<h1 class="text-2xl font-black text-white">התחברות</h1>
			<p class="mt-1 text-sm text-gray-400">התחברו לחשבון יוצאים לחירות שלכם</p>
		</div>

		<!-- הגיעו מאתר-אח דרך גשר ה-SSO: מסבירים שההתחברות/ההצטרפות כאן מחזירה
		     אותם לשם אוטומטית, ושחברות בווצאפ אינה חשבון -->
		{#if data.via}
			<div role="status" class="mb-6 rounded-xl border border-purple-400/30 bg-purple-500/10 px-4 py-3 text-center">
				<p class="mb-1 text-sm font-bold text-purple-100">🕊️ כניסה לאתר {data.via}</p>
				<p class="text-xs leading-relaxed text-gray-300">
					אחרי ההתחברות תוחזרו לשם אוטומטית. אין לכם עדיין חשבון? חברות בקבוצות הווצאפ אינה חשבון באתר, אבל כניסה עם Google או Facebook יוצרת אחד בלחיצה.
				</p>
			</div>
		{/if}

		{#if data.error}
			<!-- שגיאה שחזרה בכתובת (כניסה עם Google/Facebook/SSO שנכשלה). שגיאת סיסמה מוצגת ליד הכפתור -->
			<div class="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-sm text-red-400">
				שגיאה בהתחברות. נסו שוב.
			</div>
		{/if}

		{#if data.ssoName}
			<!-- זוהה מראש דרך יוצאים לחירות (עוגייה משותפת חיה) -->
			<button
				type="button"
				onclick={continueAsCommunityUser}
				disabled={loading !== null}
				class="login-grad mb-2 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 font-bold text-white transition hover:brightness-110 disabled:opacity-60"
			>
				{#if loading === 'sso'}
					<span class="h-5 w-5 flex-shrink-0 animate-spin rounded-full border-2 border-white/40 border-t-white"></span>
				{:else}
					<span class="text-xl">🕊️</span>
				{/if}
				<span>המשך כ-{data.ssoName}</span>
			</button>
			<p class="mb-5 text-center text-xs leading-relaxed text-gray-500">
				זוהית דרך יוצאים לחירות. לא את/ה? אפשר להיכנס עם חשבון אחר למטה.
			</p>

			<div class="mb-5 flex items-center gap-3">
				<div class="h-px flex-1 bg-white/10"></div>
				<span class="text-xs text-gray-500">או</span>
				<div class="h-px flex-1 bg-white/10"></div>
			</div>
		{/if}

		<!-- משתמש חדש: בועה עם יד שמצביעה על כפתור Google — הכניסה היא גם ההרשמה -->
		{#if !data.ssoName && (data.oauth?.google || data.oauth?.facebook)}
			<FirstTimeTip text="פעם ראשונה כאן? כניסה עם Google או Facebook יוצרת לך חשבון בלחיצה אחת." />
		{/if}

		{#if data.oauth?.google}
		<button
			type="button"
			onclick={() => oauth('google')}
			disabled={loading !== null}
			class="mb-3 flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-4 py-3 font-bold text-gray-900 transition hover:bg-gray-50 disabled:opacity-60"
		>
			{#if loading === 'google'}
				<span class="h-5 w-5 flex-shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-gray-800"></span>
			{:else}
			<svg class="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
				<path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
				<path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
				<path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
				<path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
			</svg>
			{/if}
			המשך עם Google
		</button>
		{/if}
		{#if data.oauth?.facebook}
		<button
			type="button"
			onclick={() => oauth('facebook')}
			disabled={loading !== null}
			class="mb-3 flex w-full items-center justify-center gap-3 rounded-2xl bg-[#1877F2] px-4 py-3 font-bold text-white transition hover:bg-[#166FE5] disabled:opacity-60"
		>
			{#if loading === 'facebook'}
				<span class="h-5 w-5 flex-shrink-0 animate-spin rounded-full border-2 border-white/40 border-t-white"></span>
			{:else}
			<svg class="h-5 w-5" fill="white" viewBox="0 0 24 24" aria-hidden="true">
				<path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
			</svg>
			{/if}
			המשך עם Facebook
		</button>
		{/if}

		{#if !data.ssoName}
			<!-- יוצאים לחירות (SSO) — אפשרות משנית למי שכבר יש לו חשבון באתר הקהילה.
			     חברי קבוצות הווצאפ בלי חשבון: הכפתור לא נכשל, אתר הקהילה מציע להם
			     כניסה עם Google/Facebook ומחזיר אותם לכאן מחוברים. -->
			<button
				type="button"
				onclick={communitySSO}
				disabled={loading !== null}
				class="mb-2 flex w-full items-center justify-center gap-2 rounded-2xl border border-purple-400/40 bg-purple-500/10 px-4 py-3 text-sm font-bold text-purple-100 transition hover:border-purple-400/60 hover:bg-purple-500/20 disabled:opacity-60"
			>
				{#if loading === 'sso'}
					<span class="h-4 w-4 flex-shrink-0 animate-spin rounded-full border-2 border-white/40 border-t-white"></span>
				{:else}
					<span class="text-lg">🕊️</span>
				{/if}
				<span>כניסה דרך קהילת יוצאים לחירות (חשבון קיים או קוד ב-SMS)</span>
			</button>
			<p class="mb-5 text-center text-xs leading-relaxed text-gray-500">
				חברות בקבוצות הווצאפ אינה חשבון באתר. אם עדיין אין לך חשבון, הכניסה עם Google או Facebook למעלה יוצרת אחד בלחיצה.
			</p>
		{/if}

		<div class="mb-5 flex items-center gap-3">
			<div class="h-px flex-1 bg-white/10"></div>
			<span class="text-xs text-gray-500">או</span>
			<div class="h-px flex-1 bg-white/10"></div>
		</div>

		<form bind:this={formEl} novalidate onsubmit={credentials} class="space-y-4">
			<input
				type="email"
				required
				bind:value={email}
				placeholder="אימייל"
				aria-label="אימייל"
				autocomplete="email"
				inputmode="email"
				maxlength="254"
				class="w-full rounded-xl border border-white/10 bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
			/>
			<PasswordInput
				required
				bind:value={password}
				placeholder="סיסמה"
				aria-label="סיסמה"
				autocomplete="current-password"
				class="w-full rounded-xl border border-white/10 bg-[#1e293b] px-4 py-3 text-white placeholder-gray-500 focus:border-purple-500 focus:outline-none"
			/>
			<div class="-mt-2 text-left">
				<a href={forgotHref} class="text-sm text-purple-400 hover:text-purple-300">שכחתי סיסמה</a>
				<a href={waHref} target="_blank" rel="noopener noreferrer" class="ms-3 text-sm text-emerald-400 hover:text-emerald-300">💬 נתקלת בבעיה? כתבו לאדמין בוואטסאפ</a>
			</div>
			<!-- משוב ליד הכפתור: מה חסר / למה הכניסה נכשלה / מה לעשות -->
			<FormAlert id="login-feedback" title={missing.length ? 'ההתחברות עוד לא נשלחה' : 'ההתחברות לא הצליחה'} {missing} message={err?.text ?? ''}>
				{#if err?.kind === 'wrong'}
					<ul class="mt-2 list-disc space-y-1 pr-5 text-right text-xs leading-relaxed text-gray-300">
						<li>נרשמתם בעבר עם <strong>Google</strong> או <strong>Facebook</strong>? אז אין לכם סיסמה — היכנסו עם הכפתורים שלמעלה.</li>
						<li>שכחתם את הסיסמה? <a href={forgotHref} class="font-bold text-purple-300 underline">שלחו לי קישור לבחירת סיסמה חדשה</a></li>
					</ul>
				{/if}
			</FormAlert>
			<button
				type="submit"
				disabled={loading === 'credentials'}
				class="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-3.5 font-bold text-white transition hover:from-blue-500 hover:to-purple-500 disabled:opacity-60"
			>
				{loading === 'credentials' ? 'מתחבר...' : 'התחבר'}
			</button>
		</form>

		<!-- חיבור סופר אדמין לבדיקת תצוגות - מוצג אך ורק בחשבון סופר אדמין -->
		{#if data.showSuperRoleSelect || isSuperEmail}
			<div class="mt-4 pt-3 border-t border-white/10 text-center">
				<p class="mb-2 text-xs font-bold text-amber-300">חיבור סופר אדמין (בחירת תפקיד לתצוגה)</p>
				<div class="grid grid-cols-2 gap-2 text-xs">
					<button
						type="button"
						onclick={() => loginAsRole('super_admin')}
						class="flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2 py-2 font-bold text-amber-200 transition hover:bg-amber-500/20"
					>
						<span>👑</span>
						<span>התחבר כסופר אדמין</span>
					</button>
					<button
						type="button"
						onclick={() => loginAsRole('admin')}
						class="flex items-center justify-center gap-1.5 rounded-xl border border-purple-500/30 bg-purple-500/10 px-2 py-2 font-bold text-purple-200 transition hover:bg-purple-500/20"
					>
						<span>🛡️</span>
						<span>התחבר כאדמין</span>
					</button>
					<button
						type="button"
						onclick={() => loginAsRole('user')}
						class="flex items-center justify-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-2 py-2 font-bold text-blue-200 transition hover:bg-blue-500/20"
					>
						<span>👤</span>
						<span>התחבר כמשתמש מחובר</span>
					</button>
					<button
						type="button"
						onclick={() => loginAsRole('guest')}
						class="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2 py-2 font-bold text-emerald-200 transition hover:bg-emerald-500/20"
					>
						<span>🕊️</span>
						<span>הכנס כאורח</span>
					</button>
				</div>
			</div>
		{/if}

		<p class="mt-4 text-center text-sm text-gray-400">
			אין לכם חשבון?
			<a href="/register?redirect={encodeURIComponent(data.redirectTo || '/')}" class="font-bold text-purple-400 hover:text-purple-300">הרשמה</a>
		</p>
	</div>
</div>
