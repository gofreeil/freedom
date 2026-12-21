<script lang="ts">
	import Seo from '$lib/components/Seo.svelte';

	let { data } = $props();
	const TV_PAGE = 'https://tv.gofreeil.com/plugin/BasicEdit/field-reporters.php';
</script>

<Seo title="כתבי שטח | חירותTV ויוצאים לחירות" description="כתבי השטח של חירותTV: שם, עיר, נושא ודרכים ליצירת קשר." path="/reporters" />

<section dir="rtl" class="mx-auto max-w-5xl px-3 py-4 text-white">
	<div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
		<h1 class="text-2xl font-bold">📰 כתבי שטח</h1>
		<p class="flex-1 text-sm text-white/70">הכתבים של חירותTV בכל הארץ. אפשר לפנות אליהם בצ'אט, בוואטסאפ או באימייל.</p>
	</div>

	{#if data.failed}
		<p role="alert" class="rounded-lg bg-white/10 p-4">
			לא הצלחנו לטעון כרגע את רשימת הכתבים מחירותTV. נסו לרענן בעוד דקה, או
			<a class="text-sky-300 underline" href={TV_PAGE}>פתחו אותה ישירות בחירותTV</a>.
		</p>
	{:else if data.reporters.length === 0}
		<p class="rounded-lg bg-white/10 p-4">
			עדיין אין כתבי שטח רשומים. רוצים לדווח מהשטח?
			<a class="text-sky-300 underline" href="https://tv.gofreeil.com/plugin/BasicEdit/tip.php">שלחו לחירותTV ידיעה, תמונה או סרטון</a>.
		</p>
	{:else}
		<table class="rep w-full overflow-hidden rounded-lg bg-white/5">
			<thead>
				<tr><th>תמונה</th><th>שם</th><th>עיר</th><th>נושא</th><th>טלפון</th><th>יצירת קשר</th></tr>
			</thead>
			<tbody>
				{#each data.reporters as r (r.id)}
					<tr>
						<td class="pic"><img src={r.photo} alt="" loading="lazy" /></td>
						<td><a class="font-bold" href={r.channel}>{r.name}</a><small class="block text-white/60">{r.title}</small></td>
						<td data-l="עיר">{r.city}</td>
						<td data-l="נושא">{r.topic}</td>
						<td data-l="טלפון">{#if r.phone}<a class="ph" href="tel:{r.phone}">{r.phone}</a>{/if}</td>
						<td>
							<div class="acts">
								<a class="bg-blue-600" href={r.chat} title="צ'אט פרטי בחירותTV (צריך להתחבר שם)">צ'אט</a>
								{#if r.whatsapp}<a class="bg-green-700" href={r.whatsapp} target="_blank" rel="noopener">וואטסאפ</a>{/if}
								{#if r.email}<a class="bg-slate-600" href="mailto:{r.email}">אימייל</a>{/if}
							</div>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</section>

<style>
	.rep th, .rep td { padding: 8px; text-align: right; border-bottom: 1px solid rgb(255 255 255 / 0.1); vertical-align: middle; }
	.rep th { font-size: 13px; color: rgb(255 255 255 / 0.6); }
	.rep img { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; display: block; }
	.ph { direction: ltr; unicode-bidi: isolate; white-space: nowrap; }
	.acts { display: flex; flex-wrap: wrap; gap: 6px; }
	.acts a { display: inline-flex; align-items: center; min-height: 36px; padding: 0 12px; border-radius: 18px; color: #fff; font-size: 14px; }
	@media (max-width: 700px) {
		.rep thead { display: none; }
		.rep, .rep tbody, .rep tr, .rep td { display: block; }
		.rep tr { display: grid; grid-template-columns: 56px 1fr; gap: 2px 10px; padding: 10px; border-bottom: 1px solid rgb(255 255 255 / 0.1); }
		.rep td { border: 0; padding: 2px 0; }
		.rep td.pic { grid-row: span 4; }
		.rep td:last-child { grid-column: 1 / -1; }
		.rep td[data-l]:not(:empty)::before { content: attr(data-l) ': '; color: rgb(255 255 255 / 0.6); }
		.rep td:empty { display: none; }
	}
</style>
