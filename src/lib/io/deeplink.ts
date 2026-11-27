import { readModels, type LoadedModel } from './model-files';

export const DEEPLINK_PARAM = 'url';

/** The fetch was refused before any response, which for a cross-origin URL almost always means CORS. */
export class CrossOriginBlockedError extends Error {
	constructor(readonly url: string) {
		super(`${new URL(url).host} does not allow loading this file from another site.`);
	}
}

export class DownloadFailedError extends Error {
	constructor(
		readonly url: string,
		status: number
	) {
		super(`Download failed with HTTP ${status}.`);
	}
}

function fileNameOf(url: URL, response: Response): string {
	const disposition = response.headers.get('content-disposition');
	const quoted = disposition?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)?.[1];
	if (quoted) return decodeURIComponent(quoted);
	return decodeURIComponent(url.pathname.split('/').pop() || 'model.stl');
}

/** Reads the response body, reporting percent done when the server sent a length. */
export async function readBody(response: Response, onProgress: (percent: number) => void): Promise<ArrayBuffer> {
	const total = Number(response.headers.get('content-length'));
	if (!response.body || !total) return response.arrayBuffer();

	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let received = 0;
	for await (const chunk of response.body) {
		chunks.push(chunk);
		received += chunk.byteLength;
		onProgress(Math.min(100, (received / total) * 100));
	}
	return new Blob(chunks).arrayBuffer();
}

export async function fetchModels(
	address: string,
	onProgress: (percent: number) => void = () => {},
	base = globalThis.location?.href
): Promise<LoadedModel[]> {
	const url = new URL(address, base);
	let response: Response;
	try {
		response = await fetch(url, { mode: 'cors' });
	} catch {
		throw new CrossOriginBlockedError(url.href);
	}
	if (!response.ok) throw new DownloadFailedError(url.href, response.status);
	return readModels(fileNameOf(url, response), await readBody(response, onProgress));
}
