import { describe, expect, it } from 'vitest';
import type { Engine } from '../engine/engine';
import { writeStl } from '../mesh/stl';
import type { MeshData, MeshInfo, RepairResult, Vector3 } from '../mesh/types';
import { WorkspaceManager, type Notifier } from './workspace.svelte';

const REPAIRED_X_OFFSET = 100;

function inspect({ vertices, indices }: MeshData): MeshInfo {
	const min: Vector3 = [Infinity, Infinity, Infinity];
	const max: Vector3 = [-Infinity, -Infinity, -Infinity];
	vertices.forEach((value, i) => {
		min[i % 3] = Math.min(min[i % 3], value);
		max[i % 3] = Math.max(max[i % 3], value);
	});
	return { triangles: indices.length / 3, min, max, openEdges: 0, nonManifoldEdges: 0, volume: 1 };
}

function shifted(mesh: MeshData, offset: Vector3): MeshData {
	return { vertices: mesh.vertices.map((v, i) => v + offset[i % 3]), indices: mesh.indices };
}

/** An engine whose repair waits until the test lets it finish. */
function fakeEngine() {
	let finishRepair: () => void = () => {};
	const released = new Promise<void>((resolve) => (finishRepair = resolve));
	const engine = {
		indexSoup: async (soup: Float32Array) => ({ vertices: soup, indices: Uint32Array.from(soup.keys()).filter((i) => i % 3 === 0).map((i) => i / 3) }),
		inspect: async (mesh: MeshData) => inspect(mesh),
		translate: async (mesh: MeshData, x: number, y: number, z: number) => shifted(mesh, [x, y, z]),
		repair: async (mesh: MeshData): Promise<RepairResult> => {
			await released;
			return {
				ok: true,
				error: '',
				mesh: shifted(mesh, [REPAIRED_X_OFFSET, 0, 0]),
				stats: { weldedVertices: 0, removedTriangles: 0, reversedShells: 0, filledHoles: 1, removedShells: 0, selfIntersections: 0, modified: true }
			};
		}
	};
	return { engine: engine as unknown as Engine, finishRepair };
}

function floatingTriangleFile(z: number): File {
	const stl = writeStl({ vertices: new Float32Array([0, 0, z, 1, 0, z, 0, 1, z]), indices: new Uint32Array([0, 1, 2]) });
	return new File([stl], 'floating.stl');
}

describe('WorkspaceManager', () => {
	it('runs operations one at a time on the latest mesh, staying busy until all finish', async () => {
		const { engine, finishRepair } = fakeEngine();
		const errors: string[] = [];
		const notifier: Notifier = { error: (message) => errors.push(message), success: () => {} };
		const workspace = new WorkspaceManager(engine, notifier);
		await workspace.loadFiles([floatingTriangleFile(5)]);
		const [original] = workspace.models;

		const repairing = workspace.repair([original]);
		const failedLoad = workspace.loadFiles([new File(['not a model'], 'bad.stl')]);
		const placing = workspace.placeOnBed([original]);
		expect(workspace.busy).toBe(true);

		finishRepair();
		await Promise.all([repairing, failedLoad, placing]);

		const [model] = workspace.models;
		expect(model.info.min[0]).toBe(REPAIRED_X_OFFSET);
		expect(model.info.min[2]).toBe(0);
		expect(model.repairStats?.modified).toBe(true);
		expect(errors).toEqual(['Not an STL file']);
		expect(workspace.busy).toBe(false);
	});

	it('keeps a rename made while a repair runs', async () => {
		const { engine, finishRepair } = fakeEngine();
		const workspace = new WorkspaceManager(engine, { error: () => {}, success: () => {} });
		await workspace.loadFiles([floatingTriangleFile(0)]);
		const [model] = workspace.models;

		const repairing = workspace.repair([model]);
		await Promise.resolve();
		workspace.rename(model.id, 'renamed');
		finishRepair();
		await repairing;

		expect(workspace.models[0].name).toBe('renamed');
	});
});
