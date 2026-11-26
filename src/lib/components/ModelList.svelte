<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { isBroken, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import ModelRow from './ModelRow.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const brokenCount = $derived(workspace.models.filter((m) => isBroken(m.info) || m.repairError).length);
	const allSelected = $derived(workspace.models.length > 0 && workspace.selected.length === workspace.models.length);
</script>

<div class="flex items-center justify-between px-4 pt-3 pb-1 text-xs">
	<span class="text-muted-foreground">
		{workspace.models.length} models{#if brokenCount > 0}<span class="text-destructive"> · {brokenCount} need repair</span>{/if}
	</span>
	{#if workspace.models.length > 0}
		<Button
			size="xs"
			variant="ghost"
			onclick={() => (allSelected ? workspace.select(null, false) : workspace.selectAll())}
		>
			{allSelected ? 'Select none' : 'Select all'}
		</Button>
	{/if}
</div>
<ul class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-2">
	{#each workspace.models as model, index (model.id)}
		<ModelRow {workspace} {model} {index} />
	{/each}
</ul>
