import type { LoadedModel } from './model-files';

const ROOT_RELATIONSHIPS = '_rels/.rels';
const MODEL_RELATIONSHIP_TYPE = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
const DEFAULT_ROOT_MODEL = '3D/3dmodel.model';
const MODEL_PART = /\.model$/i;
const NON_PRINTING_TYPES = new Set(['support', 'solidsupport']);
const MM_PER_UNIT: Record<string, number> = {
	micron: 0.001,
	millimeter: 1,
	centimeter: 10,
	inch: 25.4,
	foot: 304.8,
	meter: 1000
};

const TAG = /<(\/?)([A-Za-z_][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
const ATTRIBUTE = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * A 3MF affine transform: 12 numbers, row-major 4×3, applied to row vectors as [x y z 1] · M.
 * See the 3MF core specification, section 3.3.
 */
type Transform = number[];
const IDENTITY: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

interface Reference {
	objectId: string;
	/** Model part holding the object, without a leading slash. */
	path: string;
	transform: Transform;
}

interface ObjectDef {
	name?: string;
	type: string;
	vertices: number[];
	triangles: number[];
	components: Reference[];
}

interface ModelPart {
	mmPerUnit: number;
	objects: Map<string, ObjectDef>;
	build: Reference[];
}

export class ThreeMfError extends Error {}

export function is3mfPackage(entries: Record<string, Uint8Array>): boolean {
	return Object.keys(entries).some((path) => MODEL_PART.test(path));
}

function localName(qualified: string): string {
	return qualified.slice(qualified.indexOf(':') + 1);
}

function attributesOf(source: string): Map<string, string> {
	const attributes = new Map<string, string>();
	for (const match of source.matchAll(ATTRIBUTE)) attributes.set(localName(match[1]), match[2] ?? match[3]);
	return attributes;
}

function normalizePath(path: string): string {
	return decodeURIComponent(path.replace(/^\//, ''));
}

function parseTransform(value: string | undefined): Transform {
	if (!value) return IDENTITY;
	const numbers = value.trim().split(/\s+/).map(Number);
	return numbers.length === IDENTITY.length && numbers.every(Number.isFinite) ? numbers : IDENTITY;
}

/** The transform that applies `first`, then `second`. */
function compose(first: Transform, second: Transform): Transform {
	const out = new Array<number>(IDENTITY.length);
	for (let row = 0; row < 4; row++) {
		for (let column = 0; column < 3; column++) {
			let sum = row === 3 ? second[9 + column] : 0;
			for (let k = 0; k < 3; k++) sum += first[row * 3 + k] * second[k * 3 + column];
			out[row * 3 + column] = sum;
		}
	}
	return out;
}

function parseModelPart(xml: string, path: string): ModelPart {
	const part: ModelPart = { mmPerUnit: 1, objects: new Map(), build: [] };
	let object: ObjectDef | null = null;
	let objectId = '';
	let inBuild = false;
	for (const [, closing, qualified, attributeSource, selfClosing] of xml.matchAll(TAG)) {
		const tag = localName(qualified);
		if (closing) {
			if (tag === 'object' && object) {
				part.objects.set(objectId, object);
				object = null;
			} else if (tag === 'build') inBuild = false;
			continue;
		}
		const attributes = attributesOf(attributeSource);
		switch (tag) {
			case 'model':
				part.mmPerUnit = MM_PER_UNIT[attributes.get('unit') ?? 'millimeter'] ?? 1;
				break;
			case 'object':
				objectId = attributes.get('id') ?? '';
				object = { name: attributes.get('name'), type: attributes.get('type') ?? 'model', vertices: [], triangles: [], components: [] };
				if (selfClosing) {
					part.objects.set(objectId, object);
					object = null;
				}
				break;
			case 'vertex':
				object?.vertices.push(Number(attributes.get('x')), Number(attributes.get('y')), Number(attributes.get('z')));
				break;
			case 'triangle':
				object?.triangles.push(Number(attributes.get('v1')), Number(attributes.get('v2')), Number(attributes.get('v3')));
				break;
			case 'component':
				object?.components.push({
					objectId: attributes.get('objectid') ?? '',
					path: attributes.has('path') ? normalizePath(attributes.get('path')!) : path,
					transform: parseTransform(attributes.get('transform'))
				});
				break;
			case 'build':
				inBuild = !selfClosing;
				break;
			case 'item':
				if (inBuild) {
					part.build.push({
						objectId: attributes.get('objectid') ?? '',
						path: attributes.has('path') ? normalizePath(attributes.get('path')!) : path,
						transform: parseTransform(attributes.get('transform'))
					});
				}
				break;
		}
	}
	return part;
}

function rootModelPath(entries: Record<string, Uint8Array>, decoder: TextDecoder): string {
	const relationships = entries[ROOT_RELATIONSHIPS];
	if (relationships) {
		for (const [, , qualified, attributeSource] of decoder.decode(relationships).matchAll(TAG)) {
			const attributes = attributesOf(attributeSource);
			if (localName(qualified) === 'Relationship' && attributes.get('Type') === MODEL_RELATIONSHIP_TYPE) {
				return normalizePath(attributes.get('Target') ?? DEFAULT_ROOT_MODEL);
			}
		}
	}
	return DEFAULT_ROOT_MODEL;
}

/** Walks an object and its components; `visit` gets each mesh object with its accumulated transform. */
function walk(
	parts: Map<string, ModelPart>,
	reference: Reference,
	transform: Transform,
	visit: (object: ObjectDef, transform: Transform) => void,
	ancestors: Set<string>
) {
	const key = `${reference.path}#${reference.objectId}`;
	const object = parts.get(reference.path)?.objects.get(reference.objectId);
	if (!object || ancestors.has(key) || NON_PRINTING_TYPES.has(object.type)) return;
	if (object.triangles.length > 0) visit(object, transform);
	ancestors.add(key);
	for (const component of object.components) walk(parts, component, compose(component.transform, transform), visit, ancestors);
	ancestors.delete(key);
}

const CORNERS = [0, 1, 2];
const MIRRORED_CORNERS = [0, 2, 1];

function mirrors(m: Transform): boolean {
	const determinant = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
	return determinant < 0;
}

function soupOf(parts: Map<string, ModelPart>, item: Reference, mmPerUnit: number): Float32Array {
	let triangleCount = 0;
	walk(parts, item, item.transform, (object) => (triangleCount += object.triangles.length / 3), new Set());
	const soup = new Float32Array(triangleCount * 9);
	let offset = 0;
	walk(
		parts,
		item,
		item.transform,
		({ vertices, triangles }, m) => {
			// A mirroring transform turns faces inside out unless each triangle's winding is reversed too.
			const corners = mirrors(m) ? MIRRORED_CORNERS : CORNERS;
			for (let t = 0; t < triangles.length; t += 3) {
				for (const corner of corners) {
					const index = triangles[t + corner];
					const x = vertices[index * 3], y = vertices[index * 3 + 1], z = vertices[index * 3 + 2];
					soup[offset++] = (x * m[0] + y * m[3] + z * m[6] + m[9]) * mmPerUnit;
					soup[offset++] = (x * m[1] + y * m[4] + z * m[7] + m[10]) * mmPerUnit;
					soup[offset++] = (x * m[2] + y * m[5] + z * m[8] + m[11]) * mmPerUnit;
				}
			}
		},
		new Set()
	);
	return soup;
}

/** One model per build item, placed as the 3MF places it, in mm. */
export function read3mf(name: string, entries: Record<string, Uint8Array>): LoadedModel[] {
	const decoder = new TextDecoder();
	const parts = new Map<string, ModelPart>();
	for (const [path, data] of Object.entries(entries)) {
		if (MODEL_PART.test(path)) parts.set(path, parseModelPart(decoder.decode(data), path));
	}
	const root = parts.get(rootModelPath(entries, decoder));
	if (!root) throw new ThreeMfError(`${name} has no 3D model part`);

	const items = root.build.length > 0 ? root.build : [];
	const models = items
		.map((item, i) => ({
			name: parts.get(item.path)?.objects.get(item.objectId)?.name || (items.length === 1 ? name : `${name}_${i + 1}`),
			soup: soupOf(parts, item, root.mmPerUnit)
		}))
		.filter((model) => model.soup.length > 0);
	if (models.length === 0) throw new ThreeMfError(`${name} has no printable meshes`);
	return models;
}
