<script lang="ts">
	// אנימציית מסירה: ההודעה מתגמשת כמו ג'יני אל תוך מנורה, המנורה עפה אל מי שקיבל
	// את המשימה, וההודעה יוצאת ממנה אצלו. לא חוסמת לחיצות ונעלמת לבד.
	import type { Member } from '$lib/teamBoard';
	import MemberAvatar from './MemberAvatar.svelte';

	let { title, to, ondone }: { title: string; to: Member; ondone: () => void } = $props();
</script>

<div
	class="genie"
	role="status"
	onanimationend={(e) => e.target === e.currentTarget && ondone()}
>
	<div class="stage">
		<div class="who">
			<MemberAvatar member={to} cls="h-16 w-16 text-2xl" />
			<span>{to.name}</span>
		</div>

		<div class="card">
			<b>📨 {title}</b>
			<small>✓ נמסר ל־{to.name}</small>
		</div>

		<svg class="lamp" viewBox="0 0 90 56" aria-hidden="true">
			<path
				fill="#fbbf24"
				stroke="#b45309"
				stroke-width="2"
				stroke-linejoin="round"
				d="M2 12 L30 28 Q34 20 46 19 Q46 11 52 11 Q58 11 58 19 Q70 21 72 28 Q88 20 86 32 Q84 42 68 40 Q62 46 56 46 L62 54 L40 54 L46 46 Q34 44 28 36 Q14 28 2 12 Z"
			/>
		</svg>
		<span class="spark" aria-hidden="true">✨</span>
	</div>
</div>

<style>
	.genie {
		position: fixed;
		inset: 0;
		z-index: 90;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
		background: radial-gradient(circle, rgb(11 18 32 / 0.92) 0 30%, rgb(11 18 32 / 0.55) 75%);
		animation: veil 4.2s linear both;
	}
	/* מיקומים פיזיים בכוונה: השולח מימין, הנמען משמאל */
	.stage {
		position: relative;
		width: 300px;
		height: 270px;
		direction: ltr;
	}
	.card {
		position: absolute;
		left: 125px;
		top: 80px;
		width: 150px;
		height: 70px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 4px;
		overflow: hidden;
		padding: 6px 10px;
		border-radius: 14px;
		direction: rtl;
		text-align: center;
		color: #fff;
		background: linear-gradient(135deg, #2563eb, #9333ea);
		box-shadow: 0 10px 30px rgb(147 51 234 / 0.45);
		transform-origin: 50% 100%;
		animation: card 4.2s ease-in-out both;
	}
	.card b {
		font-size: 13px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.card small {
		font-size: 11px;
		font-weight: 700;
		color: #bbf7d0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		animation: delivered 4.2s linear both;
	}
	.lamp {
		position: absolute;
		left: 190px;
		top: 170px;
		width: 90px;
		height: 56px;
		filter: drop-shadow(0 0 10px rgb(251 191 36 / 0.6));
		animation: lamp 4.2s ease-in-out both;
	}
	.who {
		position: absolute;
		left: 0;
		top: 163px;
		width: 90px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		color: #fff;
		font-size: 13px;
		font-weight: 800;
		text-align: center;
		direction: rtl;
		animation: who 4.2s ease-out both;
	}
	.spark {
		position: absolute;
		left: 182px;
		top: 160px;
		font-size: 22px;
		animation: spark 4.2s linear both;
	}

	@keyframes veil {
		0% { opacity: 0; }
		5%, 90% { opacity: 1; }
		100% { opacity: 0; }
	}
	@keyframes card {
		0% { opacity: 0; transform: scale(0.5); clip-path: polygon(0 0, 100% 0, 100% 60%, 100% 100%, 0 100%, 0 60%); }
		8%, 17% { opacity: 1; transform: none; clip-path: polygon(0 0, 100% 0, 100% 60%, 100% 100%, 0 100%, 0 60%); }
		28% { transform: translate(-4px, 14px) scale(0.85, 1.15) skewX(9deg); clip-path: polygon(0 0, 100% 0, 66% 60%, 56% 100%, 44% 100%, 34% 60%); }
		38% { opacity: 1; transform: translate(-8px, 32px) scale(0.3, 0.7) skewX(-14deg); clip-path: polygon(20% 0, 80% 0, 55% 60%, 52% 100%, 48% 100%, 45% 60%); }
		42%, 61% { opacity: 0; transform: translate(-8px, 32px) scale(0.02, 0.05); }
		62% { opacity: 1; transform: translate(-108px, 32px) scale(0.04, 0.1); clip-path: polygon(20% 0, 80% 0, 55% 60%, 52% 100%, 48% 100%, 45% 60%); }
		70% { transform: translate(-112px, 10px) scale(0.6, 1.2) skewX(-10deg); clip-path: polygon(0 0, 100% 0, 66% 60%, 56% 100%, 44% 100%, 34% 60%); }
		78% { transform: translate(-120px, -4px) scale(1.08, 0.94) skewX(3deg); clip-path: polygon(0 0, 100% 0, 100% 60%, 100% 100%, 0 100%, 0 60%); }
		84%, 100% { opacity: 1; transform: translate(-120px, 0); clip-path: polygon(0 0, 100% 0, 100% 60%, 100% 100%, 0 100%, 0 60%); }
	}
	@keyframes delivered {
		0%, 74% { opacity: 0; }
		82%, 100% { opacity: 1; }
	}
	@keyframes lamp {
		0% { opacity: 0; transform: translateY(20px); }
		10%, 37% { opacity: 1; transform: none; }
		41% { transform: scale(1.18, 0.85); }
		44% { transform: rotate(8deg); }
		47% { transform: rotate(-6deg); }
		54% { transform: translate(-50px, -60px) rotate(-16deg); }
		60%, 100% { opacity: 1; transform: translateX(-100px); }
	}
	@keyframes who {
		0%, 70% { transform: none; }
		78% { transform: scale(1.2); }
		84%, 100% { transform: none; }
	}
	@keyframes spark {
		0%, 34% { opacity: 0; transform: scale(0.3); }
		40% { opacity: 1; transform: scale(1.3); }
		48%, 60% { opacity: 0; transform: none; }
		65% { opacity: 1; transform: translateX(-100px) scale(1.3); }
		74%, 100% { opacity: 0; transform: translateX(-100px); }
	}

	@media (prefers-reduced-motion: reduce) {
		.card {
			animation: none;
			transform: translateX(-120px);
		}
		.card small,
		.lamp,
		.who,
		.spark {
			animation: none;
		}
		.lamp {
			transform: translateX(-100px);
		}
		.spark {
			display: none;
		}
	}
</style>
