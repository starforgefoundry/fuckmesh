<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import ArrowDownToLineIcon from '@lucide/svelte/icons/arrow-down-to-line';
	import ToolSection from './ToolSection.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const floating = $derived(workspace.targets.filter((m) => m.info.min[2] !== 0));
</script>

<ToolSection tool={Tool.PLACE} title="Place on bed" icon={ArrowDownToLineIcon}>
	<p class="text-muted-foreground text-sm">Moves each model down so its lowest point sits at Z = 0.</p>
	<Button disabled={workspace.busy || floating.length === 0} onclick={() => workspace.placeOnBed(floating)}>
		{floating.length === 0 ? 'Already on the bed' : `Place ${floating.length} model${floating.length === 1 ? '' : 's'}`}
	</Button>
</ToolSection>
