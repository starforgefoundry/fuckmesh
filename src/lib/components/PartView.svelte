<script lang="ts">
	import { onMount } from 'svelte';
	import type { MeshData } from '#lib/mesh/types.js';
	import type { PartSplitManager } from '#lib/state/part-split.svelte.js';
	import { PartViewManager } from '#lib/viewer/part-view-manager.js';
	import { partColor, PICKED_PART_COLOR, UNASSIGNED_COLOR } from '#lib/viewer/palette.js';

	let { manager, mesh }: { manager: PartSplitManager; mesh: MeshData } = $props();

	let container: HTMLDivElement;
	let view = $state<PartViewManager | null>(null);

	onMount(() => {
		view = new PartViewManager(container, mesh, (label) => manager.pick(label));
		return () => view?.destroy();
	});

	$effect(() => {
		const labels = manager.labels;
		if (!view || !labels) return;
		const pickedGroup = manager.pendingLabel === null ? -1 : manager.groupOf(manager.pendingLabel);
		view.setColors(labels.triangleLabels, (label) => {
			const group = manager.groupOf(label);
			if (group < 0) return UNASSIGNED_COLOR;
			return group === pickedGroup ? PICKED_PART_COLOR : partColor(group);
		});
	});
</script>

<div bind:this={container} class="bg-muted/30 relative h-[60vh] w-full cursor-pointer overflow-hidden rounded"></div>
