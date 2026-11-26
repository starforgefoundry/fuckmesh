<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { downloadStl } from '#lib/io/export.js';
	import { badEdges, isBroken, type ModelEntry, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import { BROKEN_COLOR, modelColor, toCss } from '#lib/viewer/palette.js';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import XIcon from '@lucide/svelte/icons/x';

	let { workspace, model, index }: { workspace: WorkspaceManager; model: ModelEntry; index: number } = $props();

	let editing = $state(false);
	const selected = $derived(workspace.selectedIds.has(model.id));
	const broken = $derived(isBroken(model.info) || model.repairError !== undefined);
	const size = $derived(model.info.max.map((max, axis) => workspace.plate.toUnit(max - model.info.min[axis])).join(' × '));
	const status = $derived(
		model.repairError
			? 'Repair failed'
			: isBroken(model.info)
				? `${badEdges(model.info).toLocaleString()} bad edges`
				: model.repairStats?.modified
					? 'Repaired'
					: 'Solid'
	);

	function finishRename(event: Event) {
		const name = (event.currentTarget as HTMLInputElement).value.trim();
		if (name) workspace.rename(model.id, name);
		editing = false;
	}
</script>

<li>
	<div
		role="option"
		aria-selected={selected}
		tabindex="0"
		class={[
			'group flex cursor-default items-center gap-3 rounded-md px-2 py-1.5 text-sm outline-none select-none',
			selected ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50 focus-visible:bg-accent/50'
		]}
		onclick={(e) => workspace.select(model.id, e.shiftKey || e.metaKey || e.ctrlKey)}
		onkeydown={(e) => e.key === 'Enter' && workspace.select(model.id, e.shiftKey || e.metaKey)}
		ondblclick={() => (editing = true)}
	>
		<span class="size-3 shrink-0 rounded-sm" style:background={toCss(broken ? BROKEN_COLOR : modelColor(index))}></span>
		<div class="flex min-w-0 flex-1 flex-col">
			{#if editing}
				<!-- svelte-ignore a11y_autofocus -->
				<input
					class="bg-background -mx-1 rounded border px-1"
					value={model.name}
					autofocus
					onclick={(e) => e.stopPropagation()}
					onblur={finishRename}
					onkeydown={(e) => e.key === 'Enter' && finishRename(e)}
				/>
			{:else}
				<span class="truncate" title="{model.name} (double-click to rename)">{model.name}</span>
			{/if}
			<span class="text-muted-foreground truncate text-xs">
				{size} {workspace.plate.unit} ·
				<span class={broken ? 'text-destructive' : ''} title={model.repairError}>{status}</span>
			</span>
		</div>
		<div class="flex opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
			<Button size="icon-xs" variant="ghost" aria-label="Download {model.name}" onclick={(e) => (e.stopPropagation(), downloadStl(model))}>
				<DownloadIcon />
			</Button>
			<Button size="icon-xs" variant="ghost" aria-label="Remove {model.name}" onclick={(e) => (e.stopPropagation(), workspace.remove([model]))}>
				<XIcon />
			</Button>
		</div>
	</div>
</li>
