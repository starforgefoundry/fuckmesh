<script lang="ts">
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import { createEngine } from '#lib/engine/engine.js';
	import { DEEPLINK_PARAM } from '#lib/io/deeplink.js';
	import { WorkspaceManager, type Notifier } from '#lib/state/workspace.svelte.js';
	import DropOverlay from '#lib/components/DropOverlay.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PartSplitDialog from '#lib/components/PartSplitDialog.svelte';
	import Sidebar from '#lib/components/Sidebar.svelte';
	import TaskStatus from '#lib/components/TaskStatus.svelte';
	import ToolPanel from '#lib/components/tools/ToolPanel.svelte';
	import Viewer from '#lib/components/Viewer.svelte';
	import { Toaster } from '#lib/components/ui/sonner/index.js';

	const ERROR_TOAST_MS = 15_000;

	const notifier: Notifier = {
		error: (message, link) =>
			toast.error(message, {
				duration: ERROR_TOAST_MS,
				action: link && { label: link.label, onClick: () => window.open(link.url, '_blank', 'noreferrer') }
			}),
		success: (message) => toast.success(message)
	};

	const workspace = new WorkspaceManager(createEngine(), notifier);

	const deeplink = page.url.searchParams.get(DEEPLINK_PARAM);
	if (deeplink) workspace.loadUrl(deeplink);
</script>

<DropOverlay onFiles={(files) => workspace.loadFiles(files)} />

<div class="bg-background text-foreground flex h-dvh flex-col md:flex-row">
	<Sidebar {workspace} />
	<main class="relative min-h-[60vh] flex-1 overflow-hidden">
		<Viewer {workspace} />
		{#if workspace.models.length === 0}
			<EmptyState {workspace} />
		{:else}
			<ToolPanel {workspace} />
			<div class="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
				<TaskStatus task={workspace.task} />
			</div>
		{/if}
	</main>
</div>

{#if workspace.partSplit}
	<PartSplitDialog {workspace} />
{/if}

<Toaster position="bottom-left" richColors />
