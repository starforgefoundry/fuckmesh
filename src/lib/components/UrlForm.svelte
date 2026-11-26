<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';

	let { onSubmit }: { onSubmit: (url: string) => void } = $props();

	let url = $state('');
</script>

<form
	class="flex w-full gap-2"
	onsubmit={(e) => {
		e.preventDefault();
		if (!url.trim()) return;
		onSubmit(url.trim());
		url = '';
	}}
>
	<Input bind:value={url} type="url" placeholder="Paste a link to an .stl, .3mf or .zip" />
	<Button type="submit" variant="secondary" size="icon" aria-label="Load link" disabled={!url.trim()}><ArrowRightIcon /></Button>
</form>
