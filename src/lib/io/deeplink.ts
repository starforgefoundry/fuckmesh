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

export async function fetchModels(address: string, base = globalThis.location?.href): Promise<LoadedModel[]> {
	const url = new URL(address, base);
	let response: Response;
	try {
		response = await fetch(url, { mode: 'cors' });
	} catch {
		throw new CrossOriginBlockedError(url.href);
	}
	if (!response.ok) throw new DownloadFailedError(url.href, response.status);
	return readModels(fileNameOf(url, response), await response.arrayBuffer());
}
