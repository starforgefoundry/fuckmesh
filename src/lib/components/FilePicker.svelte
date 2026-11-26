<script lang="ts">
	import type { Snippet } from 'svelte';
	import { ACCEPTED_FILE_TYPES } from '#lib/io/model-files.js';

	let { onFiles, children }: { onFiles: (files: File[]) => void; children: Snippet<[open: () => void]> } = $props();

	let input: HTMLInputElement;
</script>

<input
	bind:this={input}
	type="file"
	accept={ACCEPTED_FILE_TYPES}
	multiple
	hidden
	onchange={() => {
		if (input.files?.length) onFiles([...input.files]);
		input.value = '';
	}}
/>
{@render children(() => input.click())}
