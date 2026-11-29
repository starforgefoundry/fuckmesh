import { beforeAll, describe, expect, it } from 'vitest';
import createMeshModule, { type MeshModule } from './mesh.js';
import { boxSoup, concatSoups } from '../mesh/test-meshes';
import { cellCount, cellEdges, MAX_CELLS } from '../mesh/plate-grid';
import type { MeshData } from '../mesh/types';

let wasm: MeshModule;
const noProgress = () => {};
const PLANE_TOLERANCE_MM = 1e-3;

/** Area of the triangles lying in the plane x = planeX. */
function areaOnPlane({ vertices, indices }: MeshData, planeX: number): number {
	let area = 0;
	for (let t = 0; t < indices.length; t += 3) {
		const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]].map((i) => vertices.subarray(i * 3, i * 3 + 3));
		if (![a, b, c].every((p) => Math.abs(p[0] - planeX) < PLANE_TOLERANCE_MM)) continue;
		area += Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])) / 2;
	}
	return area;
}

beforeAll(async () => {
	wasm = await createMeshModule();
});

describe('indexSoup', () => {
	it('shares corners between triangles', () => {
		const mesh = wasm.indexSoup(boxSoup([0, 0, 0], [1, 1, 1]));
		expect(mesh.vertices.length / 3).toBe(8);
		expect(mesh.indices.length / 3).toBe(12);
	});
});

describe('inspect', () => {
	it('reports a closed box', () => {
		const info = wasm.inspect(wasm.indexSoup(boxSoup([0, 0, 0], [10, 20, 30])));
		expect(info.openEdges).toBe(0);
		expect(info.volume).toBeCloseTo(6000);
		expect(info.max).toEqual([10, 20, 30]);
	});
});

describe('repair', () => {
	it('closes a box missing its top', () => {
		const result = wasm.repair(wasm.indexSoup(boxSoup([0, 0, 0], [10, 10, 10], [2, 3])), noProgress);
		expect(result.ok).toBe(true);
		if (!result.ok) return;
		expect(result.stats.filledHoles).toBe(1);
		const info = wasm.inspect(result.mesh);
		expect(info.openEdges).toBe(0);
		expect(info.volume).toBeCloseTo(1000);
	});

	it('turns an inside-out box outward', () => {
		const inverted = wasm.indexSoup(boxSoup([0, 0, 0], [10, 10, 10]));
		inverted.indices.reverse();
		const result = wasm.repair(inverted, noProgress);
		expect(result.ok && wasm.inspect(result.mesh).volume).toBeCloseTo(1000);
	});

	it('leaves a valid mesh unmodified', () => {
		const result = wasm.repair(wasm.indexSoup(boxSoup([0, 0, 0], [1, 1, 1])), noProgress);
		expect(result.ok && result.stats.modified).toBe(false);
	});
});

describe('splitToPlate', () => {
	it('cuts into equal closed cells no larger than the plate', () => {
		const split = wasm.splitToPlate(wasm.indexSoup(boxSoup([0, 0, 0], [250, 100, 10])), 100, 100);
		expect([split.columns, split.rows]).toEqual([3, 1]);
		expect(split.cellX).toBeCloseTo(250 / 3);
		expect(split.chunks).toHaveLength(3);
		const infos = split.chunks.map((c) => wasm.inspect(c.mesh));
		expect(infos.every((i) => i.openEdges === 0)).toBe(true);
		expect(infos.reduce((sum, i) => sum + i.volume, 0)).toBeCloseTo(250_000, 0);
	});

	it('skips empty cells', () => {
		const lShape = concatSoups(boxSoup([0, 0, 0], [200, 90, 5]), boxSoup([0, 110, 0], [90, 200, 5]));
		const split = wasm.splitToPlate(wasm.indexSoup(lShape), 100, 100);
		expect(split.chunks.map((c) => [c.column, c.row])).toEqual([[0, 0], [0, 1], [1, 0]]);
	});

	it('cuts where the viewer preview draws its grid', () => {
		for (const [sizeX, sizeY, max] of [[250, 100, 100], [228.6, 228.6, 228.6], [1206, 401, 228.6], [10, 999, 0.5 * 999]]) {
			const split = wasm.splitToPlate(wasm.indexSoup(boxSoup([0, 0, 0], [sizeX, sizeY, 1])), max, max);
			expect([split.columns, split.rows]).toEqual([cellEdges(0, sizeX, max).length - 1, cellEdges(0, sizeY, max).length - 1]);
		}
	});

	it('caps a cut through a cavity as a ring, not two overlapping faces', () => {
		const cavity = boxSoup([10, 10, 10], [90, 90, 90]);
		const inward = new Float32Array(cavity.length);
		for (let t = 0; t < cavity.length; t += 9) inward.set([...cavity.slice(t, t + 3), ...cavity.slice(t + 6, t + 9), ...cavity.slice(t + 3, t + 6)], t);
		const hollow = wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [100, 100, 100]), inward));
		const split = wasm.splitToPlate(hollow, 60, 200);
		expect(split.chunks).toHaveLength(2);
		const cutX = split.cellX;
		for (const { mesh } of split.chunks) {
			expect(areaOnPlane(mesh, cutX)).toBeCloseTo(100 * 100 - 80 * 80, 0);
		}
	});

	it('agrees with the viewer that a stray far-away vertex makes too many cells', () => {
		const stray = wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [10, 10, 10]), boxSoup([1e9, 0, 0], [1e9 + 1, 1, 1])));
		const info = wasm.inspect(stray);
		expect(cellCount(info.min[0], info.max[0], 228.6)).toBeGreaterThan(MAX_CELLS);
		expect(() => cellEdges(info.min[0], info.max[0], 228.6)).toThrow(RangeError);
		expect(wasm.splitToPlate(stray, 228.6, 228.6).error).not.toBe('');
	});

	it('refuses chunk sizes it cannot use', () => {
		const box = wasm.indexSoup(boxSoup([0, 0, 0], [100, 100, 10]));
		for (const [maxX, maxY] of [[0, 100], [100, -1], [NaN, 100], [0.5, 100]]) {
			const split = wasm.splitToPlate(box, maxX, maxY);
			expect(split.error).not.toBe('');
			expect(split.chunks).toHaveLength(0);
		}
	});

	it('refuses a chunk size that would make too many cells', () => {
		const split = wasm.splitToPlate(wasm.indexSoup(boxSoup([0, 0, 0], [1000, 1000, 1])), 1, 1);
		expect(split.error).not.toBe('');
	});

	it('keeps a model that already fits whole', () => {
		const split = wasm.splitToPlate(wasm.indexSoup(boxSoup([0, 0, 0], [100, 100, 10])), 100, 100);
		expect(split.chunks).toHaveLength(1);
	});
});

describe('PartSplitter', () => {
	const twoParts = () => wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [40, 40, 5]), boxSoup([45, 0, 0], [85, 40, 5])));

	it('finds separate parts side by side', () => {
		const splitter = new wasm.PartSplitter(twoParts(), 0.5);
		const labels = splitter.label(0, 100);
		expect(labels.regions).toHaveLength(2);
		const parts = splitter.extract(new Int32Array([-1, 0, 1]), 2);
		expect(parts.map((p) => p.indices.length / 3)).toEqual([12, 12]);
		splitter.delete();
	});

	it('finds parts stacked above each other', () => {
		const stacked = wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [40, 40, 5]), boxSoup([0, 0, 10], [40, 40, 15])));
		const splitter = new wasm.PartSplitter(stacked, 0.5);
		const labels = splitter.label(0, 100);
		expect(labels.regions).toHaveLength(2);
		expect([...labels.triangleLabels.subarray(0, 12)].every((l) => l === labels.triangleLabels[0])).toBe(true);
		expect(labels.triangleLabels[12]).not.toBe(labels.triangleLabels[0]);
		const parts = splitter.extract(new Int32Array([-1, 0, 1]), 2);
		for (const part of parts) expect(wasm.inspect(part).volume).toBeCloseTo(8000);
		splitter.delete();
	});

	it('voxelizes a long flat triangle quickly', () => {
		const flat = wasm.indexSoup(new Float32Array([0, 0, 0, 300_000, 0, 0, 150_000, 0.001, 0]));
		const started = performance.now();
		const splitter = new wasm.PartSplitter(flat, 0.5);
		expect(performance.now() - started).toBeLessThan(5_000);
		splitter.delete();
	});

	it('coarsens voxels for a mesh whose fine grid has more voxels than 32 bits can count', () => {
		const splitter = new wasm.PartSplitter(wasm.indexSoup(boxSoup([0, 0, 0], [1022, 1022, 510])), 0.5);
		const labels = splitter.label(0, 100);
		expect(labels.resolution).toBeGreaterThan(0.5);
		expect(labels.regions).toHaveLength(1);
		splitter.delete();
	});

	it('gives every triangle a part, even in regions under the minimum volume', () => {
		const withSpeck = wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [40, 40, 5]), boxSoup([0, 0, 10], [1, 1, 11])));
		const splitter = new wasm.PartSplitter(withSpeck, 0.5);
		const labels = splitter.label(0, 100);
		expect(labels.regions).toHaveLength(1);
		expect(labels.triangleLabels.every((l) => l === labels.regions[0].label)).toBe(true);
		splitter.delete();
	});

	it('finds the erosion that separates parts joined by a thin bridge', () => {
		const bridged = concatSoups(
			boxSoup([0, 0, 0], [40, 40, 5]),
			boxSoup([40, 19, 0], [45, 21, 5]),
			boxSoup([45, 0, 0], [85, 40, 5])
		);
		const splitter = new wasm.PartSplitter(wasm.indexSoup(bridged), 0.5);
		expect(splitter.label(0, 100).regions).toHaveLength(1);
		const erosion = splitter.findErosion(2, 20, 100);
		expect(erosion).toBeGreaterThan(0);
		expect(splitter.label(erosion, 100).regions).toHaveLength(2);
		splitter.delete();
	});

	it('merges labels mapped to one part', () => {
		const splitter = new wasm.PartSplitter(twoParts(), 0.5);
		splitter.label(0, 100);
		const [merged] = splitter.extract(new Int32Array([-1, 0, 0]), 1);
		expect(merged.indices.length / 3).toBe(24);
		splitter.delete();
	});
});
