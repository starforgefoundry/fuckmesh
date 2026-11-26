<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import * as Accordion from '#lib/components/ui/accordion/index.js';
	import type { Tool } from '#lib/state/workspace.svelte.js';

	let {
		tool,
		title,
		icon: Icon,
		summary,
		children
	}: { tool: Tool; title: string; icon: Component; summary?: string; children: Snippet } = $props();
</script>

<Accordion.Item value={tool}>
	<Accordion.Trigger class="items-center hover:no-underline">
		<span class="flex flex-1 items-center gap-2">
			<Icon class="text-muted-foreground size-4" />
			{title}
			{#if summary}
				<span class="text-muted-foreground ml-auto pr-2 text-xs font-normal">{summary}</span>
			{/if}
		</span>
	</Accordion.Trigger>
	<Accordion.Content class="flex flex-col gap-3 pb-4">
		{@render children()}
	</Accordion.Content>
</Accordion.Item>
