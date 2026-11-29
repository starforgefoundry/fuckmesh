<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { Slider } from '#lib/components/ui/slider/index.js';
	import { MAX_EROSION_VOXELS } from '#lib/state/part-split.svelte.js';
	import type { WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import PartView from './PartView.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const split = $derived(workspace.partSplit!);
	const manager = $derived(split.manager);
	const sameAsBefore = $derived(manager.groups.length <= 1);
</script>

<Dialog.Root open onOpenChange={(open) => !open && workspace.closePartSplit()}>
	<Dialog.Content class="max-w-4xl sm:max-w-4xl">
		<Dialog.Header>
			<Dialog.Title>Split {split.model.name} into parts</Dialog.Title>
			<Dialog.Description>
				Shrink the model until touching parts come apart. Click one region, then another, to merge
				them into one part.
			</Dialog.Description>
		</Dialog.Header>

		<PartView {manager} mesh={split.model.mesh} />

		<div class="grid gap-4 sm:grid-cols-3">
			<div class="flex flex-col gap-2">
				<Label for="expected-parts">Expected parts</Label>
				<form
					class="flex gap-2"
					onsubmit={(e) => {
						e.preventDefault();
						manager.findExpected();
					}}
				>
					<Input id="expected-parts" type="number" min="1" bind:value={manager.expectedParts} />
					<Button type="submit" variant="outline" disabled={!manager.expectedParts || manager.busy}>Find</Button>
				</form>
			</div>
			<div class="flex flex-col gap-2">
				<Label>Shrink by {manager.erosionMm.toFixed(1)} mm</Label>
				<Slider
					type="single"
					min={0}
					max={MAX_EROSION_VOXELS}
					step={1}
					value={manager.erosionVoxels}
					onValueChange={(value) => manager.setErosion(value)}
				/>
			</div>
			<div class="flex flex-col gap-2">
				<Label for="min-volume">Ignore regions under (mm³)</Label>
				<Input
					id="min-volume"
					type="number"
					min="0"
					value={manager.minVolumeMm3}
					onchange={(e) => manager.setMinVolume(Number(e.currentTarget.value))}
				/>
			</div>
		</div>

		{#if manager.error}
			<p class="text-destructive text-sm">{manager.error}</p>
		{/if}

		<Dialog.Footer class="items-center">
			<span class="text-muted-foreground mr-auto text-sm">{manager.groups.length} parts</span>
			<Button variant="ghost" onclick={() => manager.resetMerges()}>Reset merges</Button>
			<Button variant="outline" onclick={() => workspace.closePartSplit()}>Cancel</Button>
			<Button disabled={sameAsBefore || manager.busy} onclick={() => workspace.applyPartSplit()}>
				Split into {manager.groups.length} parts
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
