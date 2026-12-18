<script lang="ts">
	// אנימציית מסירה: כרטיס המשימה מתגמש כמו ג'יני, עף אל התמונה של מי שקיבל אותה
	// (התמונה האמיתית שעל המסך, לפי data-member-id), והתמונה קופצת עם "✓ נמסר".
	// לא חוסמת לחיצות. אין תמונה גלויה על המסך — מוצגת תמונה זמנית למעלה.
	import { onMount, tick } from 'svelte';
	import type { Member } from '$lib/teamBoard';
	import MemberAvatar from './MemberAvatar.svelte';

	let { title, to, ondone }: { title: string; to: Member; ondone: () => void } = $props();

	let card: HTMLElement | undefined = $state();
	let label: HTMLElement | undefined = $state();
	let chip: HTMLElement | undefined = $state();
	let fallback = $state(false);

	const inView = (r: DOMRect) =>
		r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;

	onMount(() => {
		let anims: Animation[] = [];
		(async () => {
			const sel = `[data-member-id="${CSS.escape(to.id)}"]`;
			let target = [...document.querySelectorAll<HTMLElement>(sel)].find((el) => inView(el.getBoundingClientRect()));
			if (!target) {
				fallback = true;
				await tick();
				target = chip;
			}
			if (!target || !card || !label) return ondone();

			const t = target.getBoundingClientRect();
			const src = document.getElementById('quick-task')?.getBoundingClientRect();
			const s = src && inView(src) ? src : new DOMRect(innerWidth / 2 - 100, innerHeight * 0.55, 200, 40);
			const sx = Math.min(Math.max(s.left + s.width / 2, 90), innerWidth - 90);
			const sy = s.top + s.height / 2;
			card.style.left = `${sx - 85}px`;
			card.style.top = `${sy - 26}px`;
			const dx = t.left + t.width / 2 - sx;
			const dy = t.top + t.height / 2 - sy;
			const rot = (Math.atan2(-dx, dy) * 180) / Math.PI; // בסיס הכרטיס "מצביע" אל היעד
			const at = (k: number) => `translate(${dx * k}px, ${dy * k}px)`;
			const full = 'polygon(0 0,100% 0,100% 60%,100% 100%,0 100%,0 60%)';
			const mid = 'polygon(0 0,100% 0,68% 60%,56% 100%,44% 100%,32% 60%)';
			const tip = 'polygon(20% 0,80% 0,56% 60%,52% 100%,48% 100%,44% 60%)';
			const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

			const lbl = label.getBoundingClientRect();
			label.style.left = `${Math.min(Math.max(t.left + t.width / 2 - lbl.width / 2, 6), innerWidth - lbl.width - 6)}px`;
			label.style.top = `${Math.min(t.bottom + 8, innerHeight - lbl.height - 6)}px`;

			const flight = reduce
				? card.animate({ opacity: [0, 0] }, { duration: 1 })
				: card.animate(
						[
							{ opacity: 0, transform: 'scale(.6)', clipPath: full, offset: 0 },
							{ opacity: 1, transform: 'none', clipPath: full, offset: 0.14 },
							{ opacity: 1, transform: 'none', clipPath: full, offset: 0.26 },
							{ opacity: 1, transform: `${at(0.04)} rotate(${rot * 0.5}deg) scale(.92,1.1)`, clipPath: mid, offset: 0.4 },
							{ opacity: 1, transform: `${at(0.4)} rotate(${rot}deg) scale(.55,1.5)`, clipPath: tip, offset: 0.62 },
							{ opacity: 1, transform: `${at(0.88)} rotate(${rot}deg) scale(.16,.55)`, clipPath: tip, offset: 0.88 },
							{ opacity: 0, transform: `${at(1)} rotate(${rot}deg) scale(.02,.06)`, clipPath: tip, offset: 1 }
						],
						{ duration: 1900, easing: 'ease-in-out', fill: 'both' }
					);
			const pop = target.animate(
				[
					{ transform: 'scale(1)', boxShadow: '0 0 0 0 rgb(52 211 153 / .9)' },
					{ transform: 'scale(1.45)', boxShadow: '0 0 0 8px rgb(52 211 153 / .45)', offset: 0.35 },
					{ transform: 'scale(1)', boxShadow: '0 0 0 18px rgb(52 211 153 / 0)' }
				],
				{ duration: 700, delay: reduce ? 0 : 1750, fill: 'backwards' }
			);
			const tag = label.animate({ opacity: [0, 1, 1, 0], transform: ['translateY(-6px)', 'none', 'none', 'none'] }, {
				duration: 1700,
				delay: reduce ? 0 : 1800,
				fill: 'both',
				easing: 'ease-out'
			});
			anims = [flight, pop, tag];
			await tag.finished;
			ondone();
		})();
		return () => anims.forEach((a) => a.cancel());
	});
</script>

<div class="pointer-events-none fixed inset-0 z-[90]" role="status">
	<div bind:this={card} class="card" style="opacity:0">
		<b>📨 {title}</b>
	</div>
	<div bind:this={label} class="label" style="opacity:0">✓ נמסר ל־{to.name}</div>
	{#if fallback}
		<div bind:this={chip} class="chip"><MemberAvatar member={to} cls="h-14 w-14 text-xl" /></div>
	{/if}
</div>

<style>
	.card {
		position: fixed;
		width: 170px;
		height: 52px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0 10px;
		border-radius: 14px;
		color: #fff;
		background: linear-gradient(135deg, #2563eb, #9333ea);
		box-shadow: 0 10px 30px rgb(147 51 234 / 0.5);
	}
	.card b {
		font-size: 13px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.label {
		position: fixed;
		white-space: nowrap;
		padding: 4px 10px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 800;
		color: #d1fae5;
		background: rgb(6 78 59 / 0.96);
		border: 1px solid rgb(52 211 153 / 0.5);
	}
	.chip {
		position: fixed;
		top: 80px;
		left: calc(50% - 28px);
		display: flex;
		border-radius: 999px;
	}
</style>
