import { zipSync } from 'fflate';
import { writeStl } from '../mesh/stl';
import type { MeshData } from '../mesh/types';

export interface NamedMesh {
	name: string;
	mesh: MeshData;
}

const FALLBACK_FILE_STEM = 'model';
const FALLBACK_ARCHIVE_NAME = 'fuckmesh';
const NAMED_SOURCES = 2;
// eslint-disable-next-line no-control-regex
const UNSAFE_FILE_CHARACTERS = /[\\/:*?"<>|\u0000-\u001f]/g;
/** Leading dots hide files or climb directories; trailing dots and spaces are dropped by Windows. */
const UNSAFE_ENDS = /^[.\s]+|[.\s]+$/g;

/**
 * A model name as a single file name with no directory part. Names come from the files people load,
 * including 3MF object names, so a name like "../../x" must not become a path inside the zip.
 */
export function safeFileStem(name: string): string {
	return name.replace(UNSAFE_FILE_CHARACTERS, '_').replace(UNSAFE_ENDS, '') || FALLBACK_FILE_STEM;
}

function download(blob: Blob, fileName: string) {
	const url = URL.createObjectURL(blob);
	const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadStl({ name, mesh }: NamedMesh) {
	download(new Blob([writeStl(mesh)], { type: 'model/stl' }), `${safeFileStem(name)}.stl`);
}

/** File names inside the zip, made safe and unique by suffixing repeats. */
export function uniqueFileNames(names: string[]): string[] {
	const taken = new Set<string>();
	return names.map((name) => {
		const stem = safeFileStem(name);
		let fileName = `${stem}.stl`;
		for (let copy = 2; taken.has(fileName.toLowerCase()); copy++) fileName = `${stem}-${copy}.stl`;
		taken.add(fileName.toLowerCase());
		return fileName;
	});
}

/** Names the archive after the models its files came from. */
export function archiveName(sources: string[]): string {
	const unique = [...new Set(sources.map((s) => s.replace(UNSAFE_FILE_CHARACTERS, '_').replace(UNSAFE_ENDS, '')).filter(Boolean))];
	if (unique.length === 0) return FALLBACK_ARCHIVE_NAME;
	const named = unique.slice(0, NAMED_SOURCES).join('+');
	const rest = unique.length - NAMED_SOURCES;
	return rest > 0 ? `${named}+${rest}-more` : named;
}

export function downloadZip(meshes: NamedMesh[], zipName: string) {
	const fileNames = uniqueFileNames(meshes.map((m) => m.name));
	const files = Object.fromEntries(meshes.map((m, i) => [fileNames[i], writeStl(m.mesh)]));
	const zipped = zipSync(files, { level: 6 });
	download(new Blob([zipped], { type: 'application/zip' }), `${zipName}.zip`);
}
