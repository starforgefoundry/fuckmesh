import type { Engine } from '../engine/engine';
import type { LabelImage, MeshData } from '../mesh/types';

const RESOLUTION_MM = 0.5;
const DEFAULT_MIN_AREA_MM2 = 500;
export const MAX_EROSION_PX = 60;
const NO_PART = -1;

/** Labels of one part; the first label stands for the group. */
type Group = number[];

/**
 * Finds the parts of a plate from above and lets the user merge regions that belong together.
 * See native/src/part_split.hpp for how regions are found.
 */
export class PartSplitManager {
	image = $state.raw<LabelImage | null>(null);
	erosionPx = $state(0);
	minAreaMm2 = $state(DEFAULT_MIN_AREA_MM2);
	expectedParts = $state<number | null>(null);
	groups = $state.raw<Group[]>([]);
	/** Region clicked first, waiting for the region to merge it with. */
	pendingLabel = $state<number | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	resolution = $derived(this.image?.resolution ?? RESOLUTION_MM);
	erosionMm = $derived(this.erosionPx * this.resolution);

	private latestRequest: object | null = null;

	private constructor(
		private engine: Engine,
		private sessionId: string
	) {}

	static async open(engine: Engine, mesh: MeshData): Promise<PartSplitManager> {
		const manager = new PartSplitManager(engine, await engine.openPartSplitter(mesh, RESOLUTION_MM));
		await manager.relabel();
		return manager;
	}

	groupOf(label: number): number {
		return this.groups.findIndex((group) => group.includes(label));
	}

	async relabel() {
		const request = {};
		this.latestRequest = request;
		this.busy = true;
		const image = await this.engine.labelParts(this.sessionId, this.erosionPx, this.minAreaMm2);
		if (this.latestRequest !== request) return;
		this.image = image;
		this.groups = image.regions.map((r) => [r.label]);
		this.pendingLabel = null;
		this.busy = false;
	}

	async setErosion(erosionPx: number) {
		this.erosionPx = erosionPx;
		await this.relabel();
	}

	async setMinArea(minAreaMm2: number) {
		this.minAreaMm2 = minAreaMm2;
		await this.relabel();
	}

	/** Shrinks the footprint just enough to give the expected number of parts. */
	async findExpected() {
		if (!this.expectedParts) return;
		this.error = null;
		this.busy = true;
		const erosion = await this.engine.findErosion(this.sessionId, this.expectedParts, MAX_EROSION_PX, this.minAreaMm2);
		if (erosion < 0) {
			this.error = `No shrink up to ${MAX_EROSION_PX * this.resolution} mm separates ${this.expectedParts} parts. Lower the minimum area, or merge regions by hand.`;
			this.busy = false;
			return;
		}
		await this.setErosion(erosion);
	}

	/** First click picks a region, a second click on another region merges the two. */
	pick(label: number) {
		if (label <= 0) {
			this.pendingLabel = null;
			return;
		}
		if (this.pendingLabel === null || this.groupOf(this.pendingLabel) === this.groupOf(label)) {
			this.pendingLabel = this.pendingLabel === label ? null : label;
			return;
		}
		const keep = this.groupOf(this.pendingLabel);
		const absorb = this.groupOf(label);
		this.groups = this.groups
			.map((group, i) => (i === keep ? [...group, ...this.groups[absorb]] : group))
			.filter((_, i) => i !== absorb);
		this.pendingLabel = null;
	}

	resetMerges() {
		this.groups = (this.image?.regions ?? []).map((r) => [r.label]);
		this.pendingLabel = null;
	}

	async extract(): Promise<MeshData[]> {
		const regions = this.image?.regions ?? [];
		const partOfLabel = new Int32Array(regions.length + 1).fill(NO_PART);
		this.groups.forEach((group, part) => group.forEach((label) => (partOfLabel[label] = part)));
		return this.engine.extractParts(this.sessionId, partOfLabel, this.groups.length);
	}

	async close() {
		this.latestRequest = null;
		await this.engine.closePartSplitter(this.sessionId);
	}
}
