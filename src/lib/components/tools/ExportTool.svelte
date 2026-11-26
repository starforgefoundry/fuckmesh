<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Tool, type WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import DownloadIcon from '@lucide/svelte/icons/download';
	import FileArchiveIcon from '@lucide/svelte/icons/file-archive';
	import TrashIcon from '@lucide/svelte/icons/trash-2';
	import ToolSection from './ToolSection.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	const count = $derived(workspace.targets.length);
</script>

<ToolSection tool={Tool.EXPORT} title="Export" icon={DownloadIcon}>
	<Button disabled={workspace.busy || count === 0} onclick={() => workspace.downloadZip(workspace.targets)}>
		<FileArchiveIcon /> Download ZIP for Orca
	</Button>
	<Button variant="outline" disabled={workspace.busy || count === 0} onclick={() => workspace.downloadStls(workspace.targets)}>
		<DownloadIcon /> Download {count} STL{count === 1 ? '' : 's'}
	</Button>
	<Button variant="ghost" class="text-destructive" disabled={workspace.busy || count === 0} onclick={() => workspace.remove(workspace.targets)}>
		<TrashIcon /> Remove {count} model{count === 1 ? '' : 's'}
	</Button>
</ToolSection>
