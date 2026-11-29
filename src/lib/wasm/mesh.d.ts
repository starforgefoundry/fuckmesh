import type { MeshData, MeshInfo, PartLabels, PlateSplit, RepairResult } from '../mesh/types';

export interface PartSplitterHandle {
	label(erosionVoxels: number, minVolumeMm3: number): PartLabels;
	findErosion(expectedParts: number, maxErosionVoxels: number, minVolumeMm3: number): number;
	extract(partOfLabel: Int32Array, partCount: number): MeshData[];
	delete(): void;
}

export interface MeshModule {
	indexSoup(soup: Float32Array): MeshData;
	inspect(mesh: MeshData): MeshInfo;
	repair(mesh: MeshData, onProgress: (percent: number) => void): RepairResult;
	splitToPlate(mesh: MeshData, maxX: number, maxY: number): PlateSplit;
	translate(mesh: MeshData, x: number, y: number, z: number): MeshData;
	PartSplitter: new (mesh: MeshData, resolutionMm: number) => PartSplitterHandle;
}

export default function createMeshModule(options?: { locateFile?: (path: string) => string }): Promise<MeshModule>;
