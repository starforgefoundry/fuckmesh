import { describe, expect, it } from 'vitest';
import { archiveName, uniqueFileNames } from './export';

describe('archiveName', () => {
	it('uses the one source every file came from', () => {
		expect(archiveName(['Untitled', 'Untitled', 'Untitled'])).toBe('Untitled');
	});

	it('joins two sources', () => {
		expect(archiveName(['bracket', 'lid', 'bracket'])).toBe('bracket+lid');
	});

	it('counts sources past the second', () => {
		expect(archiveName(['a', 'b', 'c', 'd'])).toBe('a+b+2-more');
	});

	it('replaces characters file systems reject', () => {
		expect(archiveName(['top/bottom: v2'])).toBe('top_bottom_ v2');
	});

	it('falls back when there are no sources', () => {
		expect(archiveName([])).toBe('fuckmesh');
	});
});

describe('uniqueFileNames', () => {
	it('suffixes repeated names', () => {
		expect(uniqueFileNames(['a', 'b', 'a'])).toEqual(['a.stl', 'b.stl', 'a-2.stl']);
	});

	it('never reuses a name a suffix already produced', () => {
		expect(uniqueFileNames(['a', 'a', 'a-2'])).toEqual(['a.stl', 'a-2.stl', 'a-2-2.stl']);
	});

	it('keeps every name a single file in the zip root', () => {
		expect(uniqueFileNames(['../../outside', 'a/b\\c', '..', '.hidden', 'tab\there'])).toEqual([
			'_.._outside.stl',
			'a_b_c.stl',
			'model.stl',
			'hidden.stl',
			'tab_here.stl'
		]);
	});

	it('treats names differing only in case as the same, as macOS and Windows do', () => {
		expect(uniqueFileNames(['Part', 'part'])).toEqual(['Part.stl', 'part-2.stl']);
	});
});
