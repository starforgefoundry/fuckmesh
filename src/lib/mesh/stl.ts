import type { MeshData } from './types';

const HEADER_BYTES = 80;
const COUNT_BYTES = 4;
const FACET_BYTES = 50;
const FLOAT_BYTES = 4;
const NORMAL_FLOATS = 3;
const FLOATS_PER_TRIANGLE = 9;
const VERTEX_PATTERN = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;

export class StlParseError extends Error {}

function isBinary(view: DataView): boolean {
	if (view.byteLength < HEADER_BYTES + COUNT_BYTES) return false;
	const count = view.getUint32(HEADER_BYTES, true);
	return view.byteLength === HEADER_BYTES + COUNT_BYTES + count * FACET_BYTES;
}

function parseBinary(view: DataView): Float32Array {
	const count = view.getUint32(HEADER_BYTES, true);
	const soup = new Float32Array(count * FLOATS_PER_TRIANGLE);
	for (let t = 0; t < count; t++) {
		const corners = HEADER_BYTES + COUNT_BYTES + t * FACET_BYTES + NORMAL_FLOATS * FLOAT_BYTES;
		for (let k = 0; k < FLOATS_PER_TRIANGLE; k++) {
			soup[t * FLOATS_PER_TRIANGLE + k] = view.getFloat32(corners + k * FLOAT_BYTES, true);
		}
	}
	return soup;
}

function parseAscii(buffer: ArrayBuffer): Float32Array {
	const text = new TextDecoder().decode(buffer);
	const values: number[] = [];
	for (const match of text.matchAll(VERTEX_PATTERN)) {
		values.push(Number(match[1]), Number(match[2]), Number(match[3]));
	}
	if (values.length === 0 || values.length % FLOATS_PER_TRIANGLE !== 0) {
		throw new StlParseError('Not an STL file');
	}
	return new Float32Array(values);
}

/** Triangle soup: 9 floats per triangle. */
export function parseStl(buffer: ArrayBuffer): Float32Array {
	const view = new DataView(buffer);
	return isBinary(view) ? parseBinary(view) : parseAscii(buffer);
}

export function writeStl(mesh: MeshData): Uint8Array<ArrayBuffer> {
	const count = mesh.indices.length / 3;
	const bytes = new Uint8Array(HEADER_BYTES + COUNT_BYTES + count * FACET_BYTES);
	const view = new DataView(bytes.buffer);
	view.setUint32(HEADER_BYTES, count, true);
	const v = mesh.vertices;
	for (let t = 0; t < count; t++) {
		const a = mesh.indices[t * 3] * 3;
		const b = mesh.indices[t * 3 + 1] * 3;
		const c = mesh.indices[t * 3 + 2] * 3;
		const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
		const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
		let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
		const length = Math.hypot(nx, ny, nz) || 1;
		nx /= length;
		ny /= length;
		nz /= length;
		let offset = HEADER_BYTES + COUNT_BYTES + t * FACET_BYTES;
		for (const value of [nx, ny, nz, v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[c], v[c + 1], v[c + 2]]) {
			view.setFloat32(offset, value, true);
			offset += FLOAT_BYTES;
		}
	}
	return bytes;
}
