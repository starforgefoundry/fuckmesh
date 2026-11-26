import { unzipSync } from 'fflate';
import { parseStl } from '../mesh/stl';
import { is3mfPackage, read3mf } from './three-mf';

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
const STL_EXTENSION = /\.stl$/i;
const THREE_MF_EXTENSION = /\.3mf$/i;
const MODEL_EXTENSION = /\.(stl|3mf)$/i;
/** Parts of a 3MF package that hold geometry or point to it. */
const THREE_MF_PART = /(\.model|\.rels)$/i;
const MAC_METADATA = /(^|\/)(__MACOSX|\._)/;

export const ACCEPTED_FILE_TYPES = '.stl,.3mf,.zip';

export interface LoadedModel {
	name: string;
	/** 9 floats per triangle */
	soup: Float32Array;
}

export class NoModelsError extends Error {
	constructor(source: string) {
		super(`No STL or 3MF models found in ${source}`);
	}
}

function isZip(bytes: Uint8Array): boolean {
	return ZIP_MAGIC.every((byte, i) => bytes[i] === byte);
}

function baseName(path: string): string {
	return path.split('/').pop()!.replace(MODEL_EXTENSION, '').replace(/\.zip$/i, '');
}

/** A single STL or 3MF, or every STL and 3MF inside a ZIP. */
export function readModels(name: string, buffer: ArrayBuffer): LoadedModel[] {
	const bytes = new Uint8Array(buffer);
	if (!isZip(bytes)) {
		return [{ name: baseName(name), soup: parseStl(buffer) }];
	}
	const entries = unzipSync(bytes, {
		filter: (file) => !MAC_METADATA.test(file.name) && (MODEL_EXTENSION.test(file.name) || THREE_MF_PART.test(file.name))
	});
	// A 3MF is itself a ZIP; it may also arrive from a link that doesn't say .3mf.
	if (THREE_MF_EXTENSION.test(name) || is3mfPackage(entries)) {
		return read3mf(baseName(name), entries);
	}
	const models = Object.entries(entries).flatMap(([path, data]) => {
		if (STL_EXTENSION.test(path)) return [{ name: baseName(path), soup: parseStl(data.slice().buffer) }];
		if (THREE_MF_EXTENSION.test(path)) return readModels(path, data.slice().buffer);
		return [];
	});
	if (models.length === 0) throw new NoModelsError(name);
	return models;
}

export async function readFiles(files: Iterable<File>): Promise<LoadedModel[]> {
	const loaded = await Promise.all([...files].map(async (file) => readModels(file.name, await file.arrayBuffer())));
	return loaded.flat();
}
