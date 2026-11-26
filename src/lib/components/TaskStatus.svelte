<script lang="ts">
	import { Progress } from '#lib/components/ui/progress/index.js';
	import type { Task } from '#lib/state/workspace.svelte.js';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';

	let { task }: { task: Task | null } = $props();
</script>

{#if task}
	<div class="bg-card border-border flex w-full max-w-md flex-col gap-2 rounded-lg border p-3 shadow-lg">
		<div class="flex items-center gap-2 text-sm">
			<LoaderIcon class="size-4 animate-spin" />
			<span class="truncate">{task.label}</span>
		</div>
		{#if task.progress !== null}
			<Progress value={task.progress} />
		{/if}
	</div>
{/if}
