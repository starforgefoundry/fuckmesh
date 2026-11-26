<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { BedPreset, LengthUnit } from '#lib/state/plate-settings.svelte.js';
	import { Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import GridIcon from '@lucide/svelte/icons/grid-3x3';
	import ToolSection from './ToolSection.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const plate = $derived(workspace.plate);
	const plans = $derived(
		plate.valid ? workspace.targets.map((m) => ({ model: m, ...plate.gridFor(m.info) })).filter((p) => p.columns * p.rows > 1) : []
	);
	const cuttable = $derived(plans.filter((p) => !p.tooMany));
	const PREVIEW_ROWS = 6;
</script>

<ToolSection tool={Tool.CUT} title="Cut to plate" icon={GridIcon} summary="{plate.width} × {plate.depth} {plate.unit}">
	<p class="text-muted-foreground text-sm">Cuts each model into equal chunks no larger than this in X and Y. Cuts are capped closed.</p>
	<div class="flex flex-col gap-2">
		<Label>Printer bed</Label>
		<ToggleGroup.Root
			type="single"
			size="sm"
			variant="outline"
			class="w-full"
			value={plate.preset}
			onValueChange={(preset) => preset && plate.setPreset(preset as BedPreset)}
		>
			{#each Object.values(BedPreset) as preset (preset)}
				<ToggleGroup.Item value={preset} class="flex-1">{preset}</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</div>
	{#if plate.preset === BedPreset.CUSTOM}
		<div class="flex flex-col gap-2">
			<div class="flex items-center justify-between">
				<Label>Max chunk size</Label>
				<ToggleGroup.Root
					type="single"
					size="sm"
					variant="outline"
					value={plate.unit}
					onValueChange={(unit) => unit && plate.setUnit(unit as LengthUnit)}
				>
					{#each Object.values(LengthUnit) as unit (unit)}
						<ToggleGroup.Item value={unit}>{unit}</ToggleGroup.Item>
					{/each}
				</ToggleGroup.Root>
			</div>
			<div class="flex items-center gap-2">
				<Input type="number" min="0" step="any" bind:value={() => plate.width, (v) => plate.setWidth(v)} aria-label="Max X" />
				<span class="text-muted-foreground">×</span>
				<Input type="number" min="0" step="any" bind:value={() => plate.depth, (v) => plate.setDepth(v)} aria-label="Max Y" />
			</div>
		</div>
	{/if}
	{#if plans.length > 0}
		<ul class="text-muted-foreground flex flex-col gap-0.5 text-xs">
			{#each plans.slice(0, PREVIEW_ROWS) as plan (plan.model.id)}
				<li class="flex justify-between gap-2">
					<span class="truncate">{plan.model.name}</span>
					<span class={['shrink-0', plan.tooMany && 'text-destructive']}>
						{plan.tooMany ? 'too many chunks' : `${plan.columns} × ${plan.rows}`}
					</span>
				</li>
			{/each}
			{#if plans.length > PREVIEW_ROWS}
				<li>and {plans.length - PREVIEW_ROWS} more</li>
			{/if}
		</ul>
	{:else}
		<p class="text-muted-foreground text-xs">{plate.valid ? 'Everything already fits.' : 'Enter a chunk size of at least 1 mm.'}</p>
	{/if}
	<Button disabled={workspace.busy || cuttable.length === 0} onclick={() => workspace.splitToPlate(cuttable.map((p) => p.model))}>
		{cuttable.length === 0 ? 'Nothing to cut' : `Cut ${cuttable.length} model${cuttable.length === 1 ? '' : 's'}`}
	</Button>
</ToolSection>
