<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { SOURCE_URL } from '#lib/config.js';
	import type { WorkspaceManager } from '#lib/state/workspace.svelte.js';
	import favicon from '#lib/assets/favicon.svg';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import LinkIcon from '@lucide/svelte/icons/link';
	import FilePicker from './FilePicker.svelte';
	import GithubIcon from './GithubIcon.svelte';
	import ModelList from './ModelList.svelte';
	import UrlForm from './UrlForm.svelte';

	let { workspace }: { workspace: WorkspaceManager } = $props();

	let urlOpen = $state(false);
</script>

<aside class="border-border bg-sidebar flex max-h-[40vh] w-full shrink-0 flex-col border-b md:max-h-none md:w-80 md:border-r md:border-b-0">
	<header class="border-border flex items-center gap-2 border-b px-4 py-3">
		<img src={favicon} alt="" class="size-6" />
		<h1 class="text-lg font-bold tracking-tight">Fuckmesh</h1>
		<div class="ml-auto flex gap-1">
			<FilePicker onFiles={(files) => workspace.loadFiles(files)}>
				{#snippet children(open)}
					<Button size="icon-sm" variant="ghost" onclick={open} aria-label="Add files" title="Add files"><PlusIcon /></Button>
				{/snippet}
			</FilePicker>
			<Popover.Root bind:open={urlOpen}>
				<Popover.Trigger>
					{#snippet child({ props })}
						<Button {...props} size="icon-sm" variant="ghost" aria-label="Load from link" title="Load from link"><LinkIcon /></Button>
					{/snippet}
				</Popover.Trigger>
				<Popover.Content class="w-80" align="end">
					<UrlForm
						onSubmit={(url) => {
							urlOpen = false;
							workspace.loadUrl(url);
						}}
					/>
				</Popover.Content>
			</Popover.Root>
		</div>
	</header>
	<ModelList {workspace} />
	<footer class="border-border flex justify-end border-t px-2 py-1.5">
		<Button
			size="icon-sm"
			variant="ghost"
			href={SOURCE_URL}
			target="_blank"
			rel="noreferrer"
			aria-label="Source on GitHub (AGPL-3.0)"
			title="Source on GitHub (AGPL-3.0)"
		>
			<GithubIcon class="size-4" />
		</Button>
	</footer>
</aside>
