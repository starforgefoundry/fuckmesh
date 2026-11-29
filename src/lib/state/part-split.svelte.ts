import type { Engine } from '../engine/engine';
import type { MeshData, PartLabels } from '../mesh/types';

const RESOLUTION_MM = 0.5;
const DEFAULT_MIN_VOLUME_MM3 = 1000;
export const MAX_EROSION_VOXELS = 60;
const NO_PART = -1;

/** Labels of one part; the first label stands for the group. */
type Group = number[];

/**
 * Finds the parts in a mesh and lets the user merge regions that belong together.
 * See native/src/part_split.hpp for how regions are found.
 */
export class PartSplitManager {
	labels = $state.raw<PartLabels | null>(null);
	erosionVoxels = $state(0);
	minVolumeMm3 = $state(DEFAULT_MIN_VOLUME_MM3);
	expectedParts = $state<number | null>(null);
	groups = $state.raw<Group[]>([]);
	/** Region clicked first, waiting for the region to merge it with. */
	pendingLabel = $state<number | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	resolution = $derived(this.labels?.resolution ?? RESOLUTION_MM);
	erosionMm = $derived(this.erosionVoxels * this.resolution);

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
		const labels = await this.engine.labelParts(this.sessionId, this.erosionVoxels, this.minVolumeMm3);
		if (this.latestRequest !== request) return;
		this.labels = labels;
		this.groups = labels.regions.map((r) => [r.label]);
		this.pendingLabel = null;
		this.busy = false;
	}

	async setErosion(erosionVoxels: number) {
		this.erosionVoxels = erosionVoxels;
		await this.relabel();
	}

	async setMinVolume(minVolumeMm3: number) {
		this.minVolumeMm3 = minVolumeMm3;
		await this.relabel();
	}

	/** Shrinks the solid just enough to give the expected number of parts. */
	async findExpected() {
		if (!this.expectedParts) return;
		this.error = null;
		this.busy = true;
		const erosion = await this.engine.findErosion(this.sessionId, this.expectedParts, MAX_EROSION_VOXELS, this.minVolumeMm3);
		if (erosion < 0) {
			this.error = `No shrink up to ${(MAX_EROSION_VOXELS * this.resolution).toFixed(0)} mm separates ${this.expectedParts} parts. Lower the minimum volume, or merge regions by hand.`;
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
		this.groups = (this.labels?.regions ?? []).map((r) => [r.label]);
		this.pendingLabel = null;
	}

	async extract(): Promise<MeshData[]> {
		const regions = this.labels?.regions ?? [];
		const partOfLabel = new Int32Array(regions.length + 1).fill(NO_PART);
		this.groups.forEach((group, part) => group.forEach((label) => (partOfLabel[label] = part)));
		return this.engine.extractParts(this.sessionId, partOfLabel, this.groups.length);
	}

	async close() {
		this.latestRequest = null;
		await this.engine.closePartSplitter(this.sessionId);
	}
}
