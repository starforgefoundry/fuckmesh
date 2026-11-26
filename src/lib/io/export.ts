import { zipSync } from 'fflate';
import { writeStl } from '../mesh/stl';
import type { MeshData } from '../mesh/types';

export interface NamedMesh {
	name: string;
	mesh: MeshData;
}

function download(blob: Blob, fileName: string) {
	const url = URL.createObjectURL(blob);
	const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadStl({ name, mesh }: NamedMesh) {
	download(new Blob([writeStl(mesh)], { type: 'model/stl' }), `${name}.stl`);
}

/** File names inside the zip, made unique by suffixing repeats. */
export function uniqueFileNames(names: string[]): string[] {
	const seen = new Map<string, number>();
	return names.map((name) => {
		const repeats = seen.get(name) ?? 0;
		seen.set(name, repeats + 1);
		return repeats === 0 ? `${name}.stl` : `${name}-${repeats + 1}.stl`;
	});
}

const FALLBACK_ARCHIVE_NAME = 'fuckmesh';
const NAMED_SOURCES = 2;
const UNSAFE_FILE_CHARACTERS = /[\\/:*?"<>|]/g;

/** Names the archive after the models its files came from. */
export function archiveName(sources: string[]): string {
	const unique = [...new Set(sources.map((s) => s.replace(UNSAFE_FILE_CHARACTERS, '_').trim()).filter(Boolean))];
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
