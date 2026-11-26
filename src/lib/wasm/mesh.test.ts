import { beforeAll, describe, expect, it } from 'vitest';
import createMeshModule, { type MeshModule } from './mesh.js';
import { boxSoup, concatSoups } from '../mesh/test-meshes';
import { cellEdges } from '../mesh/plate-grid';

let wasm: MeshModule;
const noProgress = () => {};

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

	it('keeps a model that already fits whole', () => {
		const split = wasm.splitToPlate(wasm.indexSoup(boxSoup([0, 0, 0], [100, 100, 10])), 100, 100);
		expect(split.chunks).toHaveLength(1);
	});
});

describe('PartSplitter', () => {
	const twoParts = () => wasm.indexSoup(concatSoups(boxSoup([0, 0, 0], [40, 40, 5]), boxSoup([45, 0, 0], [85, 40, 5])));

	it('finds separate parts from above', () => {
		const splitter = new wasm.PartSplitter(twoParts(), 0.5);
		const image = splitter.label(0, 100);
		expect(image.regions).toHaveLength(2);
		const parts = splitter.extract(new Int32Array([-1, 0, 1]), 2);
		expect(parts.map((p) => p.indices.length / 3)).toEqual([12, 12]);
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
