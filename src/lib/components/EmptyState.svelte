<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import type { WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import { Progress } from '#lib/components/ui/progress/index.js';
	import LoaderIcon from '@lucide/svelte/icons/loader-circle';
	import UploadIcon from '@lucide/svelte/icons/upload';
	import FilePicker from './FilePicker.svelte';
	import UrlForm from './UrlForm.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();
</script>

<div class="absolute inset-0 flex items-center justify-center p-6">
	<div class="bg-card/90 border-border flex w-full max-w-md flex-col items-center gap-4 rounded-xl border border-dashed p-8 text-center backdrop-blur">
		<UploadIcon class="text-muted-foreground size-10" />
		<div>
			<p class="text-lg font-semibold">Drop STL, 3MF or ZIP files</p>
			<p class="text-muted-foreground text-sm">Repair, split into parts, and cut to fit your build plate.</p>
		</div>
		{#if workspace.task}
			{@const { label, progress } = workspace.task}
			<div class="flex w-full flex-col items-center gap-3 py-2">
				{#if progress === null}
					<LoaderIcon class="text-muted-foreground size-8 animate-spin" />
				{:else}
					<span class="text-sm font-medium tabular-nums">{Math.round(progress)}%</span>
					<Progress value={progress} />
				{/if}
				<p class="text-muted-foreground w-full truncate text-xs">{label}</p>
			</div>
		{:else}
			<FilePicker onFiles={(files) => workspace.loadFiles(files)}>
				{#snippet children(open)}
					<Button onclick={open}>Choose files</Button>
				{/snippet}
			</FilePicker>
			<div class="text-muted-foreground flex w-full items-center gap-3 text-xs">
				<span class="bg-border h-px flex-1"></span>or<span class="bg-border h-px flex-1"></span>
			</div>
			<UrlForm onSubmit={(url) => workspace.loadUrl(url)} />
		{/if}
		<p class="text-muted-foreground text-xs">Everything runs in your browser. Files are never uploaded.</p>
	</div>
</div>
