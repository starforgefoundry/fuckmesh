<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { FORMWARE_FIXER_URL, isBroken, Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import WrenchIcon from '@lucide/svelte/icons/wrench';
	import ToolSection from './ToolSection.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const broken = $derived(workspace.targets.filter((m) => isBroken(m.info)));
	const failed = $derived(workspace.targets.filter((m) => m.repairError));
</script>

<ToolSection tool={Tool.REPAIR} title="Repair" icon={WrenchIcon} summary={broken.length > 0 ? `${broken.length} broken` : undefined}>
	<p class="text-muted-foreground text-sm">
		Closes holes and cracks, fixes flipped faces and drops stray geometry, using OrcaSlicer's Fix Model.
	</p>
	<Button disabled={workspace.busy || broken.length === 0} onclick={() => workspace.repair(broken)}>
		{broken.length === 0 ? 'Nothing to repair' : `Repair ${broken.length} model${broken.length === 1 ? '' : 's'}`}
	</Button>
	{#if failed.length > 0}
		<div class="border-destructive/40 bg-destructive/10 flex flex-col gap-2 rounded-md border p-3 text-sm">
			<span>Orca couldn't repair {failed.map((m) => m.name).join(', ')}.</span>
			<div class="flex gap-2">
				<Button size="sm" variant="outline" onclick={() => workspace.downloadStls(failed)}>Download STL</Button>
				<Button size="sm" variant="outline" href={FORMWARE_FIXER_URL} target="_blank" rel="noreferrer">Open Formware</Button>
			</div>
		</div>
	{/if}
</ToolSection>
