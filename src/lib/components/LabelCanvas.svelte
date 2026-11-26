<script lang="ts">
	import type { PartSplitManager } from '#lib/state/part-split.svelte.js';

	let { manager }: { manager: PartSplitManager } = $props();

	const GROUP_COLORS = [
		[79, 143, 232], [232, 160, 79], [91, 191, 122], [198, 91, 207], [217, 89, 76],
		[76, 195, 201], [184, 176, 74], [138, 123, 224], [224, 123, 170], [123, 224, 180]
	];
	const PENDING_COLOR = [255, 255, 255];
	const OPAQUE = 255;
	const CHANNELS = 4;

	let canvas: HTMLCanvasElement;

	$effect(() => {
		const image = manager.image;
		if (!image) return;
		const colorOfLabel = new Map<number, number[]>();
		manager.groups.forEach((group, i) => group.forEach((label) => colorOfLabel.set(label, GROUP_COLORS[i % GROUP_COLORS.length])));
		const pendingGroup = manager.pendingLabel === null ? [] : manager.groups[manager.groupOf(manager.pendingLabel)];
		pendingGroup.forEach((label) => colorOfLabel.set(label, PENDING_COLOR));

		canvas.width = image.width;
		canvas.height = image.height;
		const context = canvas.getContext('2d')!;
		const pixels = context.createImageData(image.width, image.height);
		for (let y = 0; y < image.height; y++) {
			// Image rows run up in Y; canvas rows run down.
			const row = (image.height - 1 - y) * image.width;
			for (let x = 0; x < image.width; x++) {
				const color = colorOfLabel.get(image.labels[y * image.width + x]);
				if (!color) continue;
				const o = (row + x) * CHANNELS;
				pixels.data.set([...color, OPAQUE], o);
			}
		}
		context.putImageData(pixels, 0, 0);
	});

	/** object-contain may letterbox the image inside the element, so clicks are mapped through its drawn box. */
	function labelAt(event: MouseEvent): number {
		const image = manager.image;
		if (!image) return 0;
		const rect = canvas.getBoundingClientRect();
		const scale = Math.min(rect.width / image.width, rect.height / image.height);
		const left = rect.left + (rect.width - image.width * scale) / 2;
		const top = rect.top + (rect.height - image.height * scale) / 2;
		const x = Math.floor((event.clientX - left) / scale);
		const y = image.height - 1 - Math.floor((event.clientY - top) / scale);
		if (x < 0 || y < 0 || x >= image.width || y >= image.height) return 0;
		return image.labels[y * image.width + x];
	}
</script>

<canvas
	bind:this={canvas}
	class="bg-muted/30 max-h-[60vh] w-full cursor-pointer rounded object-contain [image-rendering:pixelated]"
	onclick={(e) => manager.pick(labelAt(e))}
></canvas>
