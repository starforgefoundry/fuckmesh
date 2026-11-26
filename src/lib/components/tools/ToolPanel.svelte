<script lang="ts">
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import { Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import CutTool from './CutTool.svelte';
	import ExportTool from './ExportTool.svelte';
	import PartsTool from './PartsTool.svelte';
	import PlaceTool from './PlaceTool.svelte';
	import RepairTool from './RepairTool.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const scope = $derived(
		workspace.selected.length > 0
			? `${workspace.selected.length} selected`
			: `All ${workspace.models.length} model${workspace.models.length === 1 ? '' : 's'}`
	);
</script>

<div
	class="bg-card/95 border-border absolute top-3 right-3 flex max-h-[calc(100%-1.5rem)] w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-xl border shadow-xl backdrop-blur"
>
	<div class="border-border flex items-center justify-between border-b px-4 py-2.5">
		<span class="text-sm font-semibold">Tools</span>
		<span class="text-muted-foreground bg-muted rounded-full px-2 py-0.5 text-xs">{scope}</span>
	</div>
	<Accordion.Root
		type="single"
		class="overflow-y-auto px-4"
		value={workspace.activeTool ?? ''}
		onValueChange={(value) => (workspace.activeTool = (value || null) as Tool | null)}
	>
		<RepairTool {workspace} />
		<PartsTool {workspace} />
		<CutTool {workspace} />
		<PlaceTool {workspace} />
		<ExportTool {workspace} />
	</Accordion.Root>
</div>
