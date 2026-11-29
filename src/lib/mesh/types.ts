export type Vector3 = [number, number, number];

export interface MeshData {
	/** xyz per vertex, in mm */
	vertices: Float32Array;
	/** 3 vertex indices per triangle */
	indices: Uint32Array;
}

export interface MeshInfo {
	triangles: number;
	min: Vector3;
	max: Vector3;
	openEdges: number;
	nonManifoldEdges: number;
	volume: number;
}

export interface RepairStats {
	weldedVertices: number;
	removedTriangles: number;
	reversedShells: number;
	filledHoles: number;
	removedShells: number;
	selfIntersections: number;
	modified: boolean;
}

export type RepairResult =
	| { ok: true; error: string; stats: RepairStats; mesh: MeshData }
	| { ok: false; error: string };

export interface PlateChunk {
	column: number;
	row: number;
	mesh: MeshData;
}

export interface PlateSplit {
	columns: number;
	rows: number;
	cellX: number;
	cellY: number;
	/** false when a chunk's cut could not be closed */
	capped: boolean;
	/** true when the input was not a closed manifold and was repaired before cutting */
	repaired: boolean;
	/** Set when the chunk size can't be used; there are no chunks then. */
	error: string;
	chunks: PlateChunk[];
}

export interface Region {
	label: number;
	volumeMm3: number;
	centroid: Vector3;
}

export interface PartLabels {
	/** mm per voxel side */
	resolution: number;
	/** one per triangle, 0 when no region reached it */
	triangleLabels: Int32Array;
	regions: Region[];
}
