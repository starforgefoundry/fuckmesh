import { describe, expect, it } from 'vitest';
import { parseStl, StlParseError, writeStl } from './stl';
import { boxSoup } from './test-meshes';

describe('stl', () => {
	it('round-trips binary STL', () => {
		const soup = boxSoup([0, 0, 0], [1, 2, 3]);
		const indices = Uint32Array.from(soup.keys()).filter((i) => i % 3 === 0).map((i) => i / 3);
		const bytes = writeStl({ vertices: soup, indices });
		expect(parseStl(bytes.buffer)).toEqual(soup);
	});

	it('reads ASCII STL', () => {
		const text = `solid t
facet normal 0 0 1
outer loop
vertex 0 0 0
vertex 1 0 0
vertex 0 1 0
endloop
endfacet
endsolid t`;
		expect([...parseStl(new TextEncoder().encode(text).buffer)]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0]);
	});

	it('rejects other files', () => {
		expect(() => parseStl(new TextEncoder().encode('hello').buffer)).toThrow(StlParseError);
	});
});
