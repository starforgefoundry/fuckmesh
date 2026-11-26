<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import ShapesIcon from '@lucide/svelte/icons/shapes';
	import ToolSection from './ToolSection.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const target = $derived(workspace.targets.length === 1 ? workspace.targets[0] : null);
</script>

<ToolSection tool={Tool.PARTS} title="Split parts" icon={ShapesIcon}>
	<p class="text-muted-foreground text-sm">
		For one file holding several parts laid out side by side. Parts are found from above, so it works even when the mesh is
		too broken to split by connectivity.
	</p>
	<Button disabled={workspace.busy || !target} onclick={() => target && workspace.openPartSplit(target)}>
		{target ? `Find parts in ${target.name}` : 'Select one model'}
	</Button>
</ToolSection>
