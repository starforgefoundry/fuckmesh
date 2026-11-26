import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { writeStl } from '../mesh/stl';
import { NoModelsError, readModels } from './model-files';

const CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const PRODUCTION = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

/** One triangle with corners at the origin and 1 along X and Y. */
const TRIANGLE_MESH = `<mesh><vertices>
  <vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
</vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>`;

function package3mf(parts: Record<string, string>): ArrayBuffer {
	const files = Object.fromEntries(Object.entries({ '_rels/.rels': RELS, ...parts }).map(([path, xml]) => [path, strToU8(xml)]));
	return zipSync(files).buffer as ArrayBuffer;
}

function corners(soup: Float32Array): number[][] {
	return Array.from({ length: soup.length / 3 }, (_, i) => [...soup.slice(i * 3, i * 3 + 3)].map((v) => Math.round(v * 1000) / 1000));
}

describe('readModels with 3MF', () => {
	it('reads a mesh placed by its build item, converting units to mm', () => {
		const buffer = package3mf({
			'3D/3dmodel.model': `<model unit="inch" xmlns="${CORE}"><resources>
				<object id="1" type="model" name="tri">${TRIANGLE_MESH}</object>
			</resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 10 0 0"/></build></model>`
		});
		const [model] = readModels('plate.3mf', buffer);
		expect(model.name).toBe('tri');
		expect(corners(model.soup)).toEqual([[254, 0, 0], [279.4, 0, 0], [254, 25.4, 0]]);
	});

	it('follows components into other model parts, as Bambu and Orca write them', () => {
		const buffer = package3mf({
			'3D/3dmodel.model': `<model unit="millimeter" xmlns="${CORE}" xmlns:p="${PRODUCTION}"><resources>
				<object id="2" type="model"><components>
					<component p:path="/3D/Objects/object_1.model" objectid="1" transform="2 0 0 0 2 0 0 0 2 0 0 5"/>
				</components></object>
			</resources><build>
				<item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 0 0"/>
				<item objectid="2" transform="0 1 0 -1 0 0 0 0 1 0 0 0"/>
			</build></model>`,
			'3D/Objects/object_1.model': `<model unit="millimeter" xmlns="${CORE}"><resources>
				<object id="1" type="model">${TRIANGLE_MESH}</object>
			</resources></model>`
		});
		const models = readModels('bambu.3mf', buffer);
		expect(models.map((m) => m.name)).toEqual(['bambu_1', 'bambu_2']);
		expect(corners(models[0].soup)).toEqual([[100, 0, 5], [102, 0, 5], [100, 2, 5]]);
		// Rotated 90° about Z: X runs along Y, and Y along -X.
		expect(corners(models[1].soup)).toEqual([[0, 0, 5], [0, 2, 5], [-2, 0, 5]]);
	});

	it('keeps faces pointing out when a transform mirrors the mesh', () => {
		const buffer = package3mf({
			'3D/3dmodel.model': `<model xmlns="${CORE}"><resources><object id="1">${TRIANGLE_MESH}</object></resources>
				<build><item objectid="1" transform="-1 0 0 0 1 0 0 0 1 0 0 0"/></build></model>`
		});
		const [model] = readModels('mirrored.3mf', buffer);
		// The triangle faces +Z before the mirror, so it must still face +Z after it.
		const [a, b, c] = corners(model.soup);
		const normalZ = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
		expect(normalZ).toBeGreaterThan(0);
	});

	it('skips support objects', () => {
		const buffer = package3mf({
			'3D/3dmodel.model': `<model xmlns="${CORE}"><resources>
				<object id="1" type="support">${TRIANGLE_MESH}</object>
				<object id="2" type="model">${TRIANGLE_MESH}</object>
			</resources><build><item objectid="1"/><item objectid="2"/></build></model>`
		});
		expect(readModels('s.3mf', buffer)).toHaveLength(1);
	});

	it('recognises a 3MF from a link without the extension', () => {
		const buffer = package3mf({
			'3D/3dmodel.model': `<model xmlns="${CORE}"><resources><object id="1">${TRIANGLE_MESH}</object></resources>
				<build><item objectid="1"/></build></model>`
		});
		expect(readModels('download', buffer)).toHaveLength(1);
	});

	it('reads STL and 3MF files from one ZIP', () => {
		const threeMf = new Uint8Array(
			package3mf({
				'3D/3dmodel.model': `<model xmlns="${CORE}"><resources><object id="1" name="a">${TRIANGLE_MESH}</object></resources>
					<build><item objectid="1"/></build></model>`
			})
		);
		const stl = writeStl({ vertices: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) });
		const zip = zipSync({ 'a.3mf': threeMf, 'parts/b.stl': stl, 'readme.txt': strToU8('hi') });
		expect(readModels('bundle.zip', zip.buffer as ArrayBuffer).map((m) => m.name).sort()).toEqual(['a', 'b']);
	});

	it('rejects a ZIP with no models', () => {
		const zip = zipSync({ 'readme.txt': strToU8('hi') });
		expect(() => readModels('empty.zip', zip.buffer as ArrayBuffer)).toThrow(NoModelsError);
	});
});
