<script lang="ts">
	let { onFiles }: { onFiles: (files: File[]) => void } = $props();

	let dragging = $state(false);

	function hasFiles(event: DragEvent) {
		return event.dataTransfer?.types.includes('Files') ?? false;
	}
</script>

<svelte:window
	ondragover={(e) => {
		if (!hasFiles(e)) return;
		e.preventDefault();
		dragging = true;
	}}
	ondragleave={(e) => {
		if (e.relatedTarget === null) dragging = false;
	}}
	ondrop={(e) => {
		e.preventDefault();
		dragging = false;
		const files = [...(e.dataTransfer?.files ?? [])];
		if (files.length > 0) onFiles(files);
	}}
/>

{#if dragging}
	<div class="bg-background/80 border-primary pointer-events-none fixed inset-4 z-50 flex items-center justify-center rounded-xl border-4 border-dashed">
		<p class="text-2xl font-semibold">Drop STL, 3MF or ZIP files</p>
	</div>
{/if}
