<script lang="ts">
	// כרטיס משימה בלוח — לחיצה פותחת את הפרטים; גרירה (במחשב) מעבירה בין עמודות
	import { getSite } from '$lib/sitesData';
	import { canEditTask, dueLabel, isOverdue, priorityOf, todayStr, type BoardTask } from '$lib/teamBoard';
	import type { TeamStore } from './teamStore.svelte';
	import MemberAvatar from './MemberAvatar.svelte';

	let {
		task,
		store,
		onopen,
		ondragstart,
		ondragend,
		dragging = false,
		selected = false,
		isLarge = false
	}: {
		task: BoardTask;
		store: TeamStore;
		onopen: (id: string) => void;
		ondragstart?: (e: DragEvent, task: BoardTask) => void;
		ondragend?: () => void;
		dragging?: boolean;
		selected?: boolean;
		isLarge?: boolean;
	} = $props();

	const today = todayStr();
	const site = $derived(task.siteId ? getSite(task.siteId) : undefined);
	const prio = $derived(priorityOf(task.priority));
	const overdue = $derived(isOverdue(task, today));
	const due = $derived(dueLabel(task.due, today));
	const soon = $derived(!overdue && task.status !== 'done' && (due === 'היום' || due === 'מחר'));
	const checks = $derived(task.checklist.length ? `${task.checklist.filter((c) => c.done).length}/${task.checklist.length}` : '');
	const comments = $derived(task.entries.filter((e) => e.kind === 'comment').length);
	const unreadCount = $derived(store.taskUnreadCount(task));
	const draggable = $derived(!!store.me && canEditTask(task, store.me));

	function toggleDone(e: MouseEvent) {
		e.stopPropagation();
		if (!draggable) return;
		store.run({
			type: 'task.update',
			id: task.id,
			patch: { status: task.status === 'done' ? 'todo' : 'done' }
		});
	}
</script>

<div
	role="button"
	tabindex="0"
	draggable={draggable ? 'true' : 'false'}
	ondragstart={(e) => ondragstart?.(e, task)}
	{ondragend}
	onclick={() => onopen(task.id)}
	onkeydown={(e) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onopen(task.id);
		}
	}}
	data-task-id={task.id}
	class="group relative cursor-pointer rounded-xl border bg-[#0f172a] {isLarge ? 'p-3.5 sm:p-4' : 'p-2.5'} text-start shadow-sm transition hover:border-white/25 hover:bg-[#131c33] {dragging
		? 'opacity-40'
		: ''} {selected
		? 'border-sky-400/70 bg-[#152038] ring-1 ring-sky-400/40'
		: task.status === 'done'
			? 'border-white/5 opacity-75'
			: 'border-white/10'}"
>
	<!-- פס עדיפות בצד -->
	{#if task.priority === 'urgent' || task.priority === 'high'}
		<span
			class="absolute inset-y-2 right-0 w-1 rounded-l {task.priority === 'urgent' ? 'bg-red-500' : 'bg-orange-400'}"
			aria-hidden="true"
		></span>
	{/if}

	{#if unreadCount}
		<span
			class="absolute -top-2 -left-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-sky-500 px-1.5 text-[11px] font-black text-white shadow-sm ring-2 ring-[#0f172a]"
			title="{unreadCount} עדכונים חדשים"
		>
			{unreadCount}
		</span>
		<span class="sr-only">{unreadCount} עדכונים חדשים</span>
	{/if}

	<div class="flex items-start gap-2">
		{#if draggable}
			<button
				type="button"
				onclick={toggleDone}
				aria-label={task.status === 'done' ? 'החזרה ללביצוע' : 'סימון כהושלם'}
				title={task.status === 'done' ? 'החזרה ללביצוע' : 'סימון כהושלם'}
				class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-black transition cursor-pointer {task.status === 'done'
					? 'border-emerald-500 bg-emerald-500 text-white'
					: 'border-white/25 text-transparent hover:border-emerald-400 hover:bg-emerald-500/20 hover:text-emerald-300'}"
			>
				✓
			</button>
		{/if}
		<p
			class="line-clamp-3 flex-1 {isLarge
				? 'text-[16px] sm:text-[17.5px] leading-snug font-bold'
				: 'text-[13px] leading-snug font-semibold'} {task.status === 'done'
				? 'text-gray-400 line-through decoration-gray-600'
				: 'text-white'}"
		>
			{task.title}
		</p>
	</div>

	<div class="mt-2.5 flex flex-wrap items-center {isLarge ? 'gap-2 text-[12px] sm:text-[13px]' : 'gap-1 text-[10.5px]'}">
		{#if task.priority === 'urgent' || task.priority === 'high'}
			<span class="rounded-md border {isLarge ? 'px-2 py-0.5' : 'px-1.5 py-0.5'} font-bold {prio.cls}">{prio.label}</span>
		{/if}
		{#if task.due}
			<span
				class="rounded-md border {isLarge ? 'px-2 py-0.5' : 'px-1.5 py-0.5'} font-semibold {overdue
					? 'border-red-500/40 bg-red-500/15 text-red-300'
					: soon
						? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
						: 'border-white/10 bg-[#1b2335] text-gray-300'}"
				title="תאריך יעד"
			>
				📅 {due}{overdue ? ' · באיחור' : ''}
			</span>
		{/if}
		{#if site}
			<span class="flex {isLarge ? 'max-w-[12rem] px-2 py-0.5' : 'max-w-[7.5rem] px-1.5 py-0.5'} items-center gap-1 rounded-md border border-white/10 bg-[#1b2335] text-gray-300" title={site.name}>
				{#if site.image}<img src={site.image} alt="" class="{isLarge ? 'h-4 w-4' : 'h-3.5 w-3.5'} rounded-sm object-cover" />{/if}
				<span class="truncate">{site.name}</span>
			</span>
		{/if}
		{#if checks}
			<span class="rounded-md border border-white/10 bg-[#1b2335] {isLarge ? 'px-2 py-0.5' : 'px-1.5 py-0.5'} text-gray-300" title="רשימת תיוג">☑ {checks}</span>
		{/if}
		{#if comments}
			<span class="rounded-md border border-white/10 bg-[#1b2335] {isLarge ? 'px-2 py-0.5' : 'px-1.5 py-0.5'} text-gray-300" title="תגובות">💬 {comments}</span>
		{/if}

		{#if task.assignees.length}
			<span class="ms-auto flex -space-x-2 space-x-reverse">
				{#each task.assignees.slice(0, 3) as id (id)}
					<MemberAvatar member={store.member(id)} cls={isLarge ? 'h-7 w-7 text-[11px]' : 'h-5.5 w-5.5 text-[9px]'} ring />
				{/each}
				{#if task.assignees.length > 3}
					<span class="flex {isLarge ? 'h-7 w-7 text-[11px]' : 'h-5.5 w-5.5 text-[9px]'} items-center justify-center rounded-full bg-white/10 font-bold text-gray-200 ring-2 ring-[#0b1220]">
						+{task.assignees.length - 3}
					</span>
				{/if}
			</span>
		{/if}
	</div>
</div>
