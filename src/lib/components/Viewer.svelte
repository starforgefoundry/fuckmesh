<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { ViewerManager } from '#lib/viewer/viewer-manager.js';
	import { isBroken, Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import ScanIcon from '@lucide/svelte/icons/scan';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	let container: HTMLDivElement;
	let viewer = $state<ViewerManager | null>(null);

	onMount(() => {
		viewer = new ViewerManager(container, (id, additive) => workspace.select(id, additive));
		return () => viewer?.destroy();
	});

	$effect(() => {
		viewer?.setModels(
			workspace.models.map((m) => ({
				id: m.id,
				mesh: m.mesh,
				selected: workspace.selectedIds.has(m.id),
				broken: isBroken(m.info) || m.repairError !== undefined
			}))
		);
	});

	$effect(() => {
		const cutting = workspace.activeTool === Tool.CUT && workspace.plate.valid;
		viewer?.showCuts(
			cutting ? workspace.targets.map((m) => m.info) : [],
			workspace.plate.widthMm,
			workspace.plate.depthMm
		);
	});
</script>

<div bind:this={container} class="absolute inset-0"></div>
{#if workspace.models.length > 0}
	<Button class="absolute top-3 left-3" size="sm" variant="secondary" onclick={() => viewer?.fit()}>
		<ScanIcon /> Fit
	</Button>
{/if}
