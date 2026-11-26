import type { Vector3 } from './types';

const BOX_FACES: [number, number, number][] = [
	[0, 2, 1], [0, 3, 2], // bottom
	[4, 5, 6], [4, 6, 7], // top
	[0, 1, 5], [0, 5, 4], // front
	[1, 2, 6], [1, 6, 5], // right
	[2, 3, 7], [2, 7, 6], // back
	[3, 0, 4], [3, 4, 7] // left
];

/** Outward-facing triangle soup of an axis-aligned box, optionally without some of its 12 triangles. */
export function boxSoup(min: Vector3, max: Vector3, skipTriangles: number[] = []): Float32Array {
	const corners: Vector3[] = [
		[min[0], min[1], min[2]], [max[0], min[1], min[2]], [max[0], max[1], min[2]], [min[0], max[1], min[2]],
		[min[0], min[1], max[2]], [max[0], min[1], max[2]], [max[0], max[1], max[2]], [min[0], max[1], max[2]]
	];
	return new Float32Array(
		BOX_FACES.filter((_, i) => !skipTriangles.includes(i)).flatMap((face) => face.flatMap((corner) => corners[corner]))
	);
}

export function concatSoups(...soups: Float32Array[]): Float32Array {
	const out = new Float32Array(soups.reduce((n, s) => n + s.length, 0));
	let offset = 0;
	for (const soup of soups) {
		out.set(soup, offset);
		offset += soup.length;
	}
	return out;
}
