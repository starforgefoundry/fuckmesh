import * as Comlink from 'comlink';
import createMeshModule, { type PartSplitterHandle } from '../wasm/mesh.js';
import wasmUrl from '../wasm/mesh.wasm?url';
import type { MeshData, PartLabels, PlateSplit, RepairResult } from '../mesh/types';

const meshModule = createMeshModule({ locateFile: () => wasmUrl });
const splitters = new Map<string, PartSplitterHandle>();

function buffersOf(meshes: MeshData[]): ArrayBuffer[] {
	return meshes.flatMap((m) => [m.vertices.buffer as ArrayBuffer, m.indices.buffer as ArrayBuffer]);
}

function splitter(id: string): PartSplitterHandle {
	const handle = splitters.get(id);
	if (!handle) throw new Error(`Part split session ${id} is closed`);
	return handle;
}

const api = {
	async indexSoup(soup: Float32Array): Promise<MeshData> {
		const mesh = (await meshModule).indexSoup(soup);
		return Comlink.transfer(mesh, buffersOf([mesh]));
	},

	async inspect(mesh: MeshData) {
		return (await meshModule).inspect(mesh);
	},

	async repair(mesh: MeshData, onProgress: (percent: number) => void): Promise<RepairResult> {
		const result = (await meshModule).repair(mesh, onProgress);
		return result.ok ? Comlink.transfer(result, buffersOf([result.mesh])) : result;
	},

	async splitToPlate(mesh: MeshData, maxX: number, maxY: number): Promise<PlateSplit> {
		const split = (await meshModule).splitToPlate(mesh, maxX, maxY);
		return Comlink.transfer(split, buffersOf(split.chunks.map((c) => c.mesh)));
	},

	async translate(mesh: MeshData, x: number, y: number, z: number): Promise<MeshData> {
		const moved = (await meshModule).translate(mesh, x, y, z);
		return Comlink.transfer(moved, buffersOf([moved]));
	},

	async openPartSplitter(mesh: MeshData, resolutionMm: number): Promise<string> {
		const { PartSplitter } = await meshModule;
		const id = crypto.randomUUID();
		splitters.set(id, new PartSplitter(mesh, resolutionMm));
		return id;
	},

	labelParts(id: string, erosionVoxels: number, minVolumeMm3: number): PartLabels {
		const labels = splitter(id).label(erosionVoxels, minVolumeMm3);
		return Comlink.transfer(labels, [labels.triangleLabels.buffer as ArrayBuffer]);
	},

	findErosion(id: string, expectedParts: number, maxErosionVoxels: number, minVolumeMm3: number): number {
		return splitter(id).findErosion(expectedParts, maxErosionVoxels, minVolumeMm3);
	},

	extractParts(id: string, partOfLabel: Int32Array, partCount: number): MeshData[] {
		const parts = splitter(id).extract(partOfLabel, partCount);
		return Comlink.transfer(parts, buffersOf(parts));
	},

	closePartSplitter(id: string) {
		splitters.get(id)?.delete();
		splitters.delete(id);
	}
};

export type EngineApi = typeof api;

Comlink.expose(api);
