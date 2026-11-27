import { describe, expect, it } from 'vitest';
import { readBody } from './deeplink';

function streamOf(...chunks: number[][]): ReadableStream<Uint8Array> {
	return new ReadableStream({
		start(controller) {
			chunks.forEach((chunk) => controller.enqueue(new Uint8Array(chunk)));
			controller.close();
		}
	});
}

describe('readBody', () => {
	it('reports percent done against the content length', async () => {
		const response = new Response(streamOf([1, 2], [3, 4]), { headers: { 'content-length': '4' } });
		const reported: number[] = [];

		const body = await readBody(response, (percent) => reported.push(percent));

		expect(reported).toEqual([50, 100]);
		expect([...new Uint8Array(body)]).toEqual([1, 2, 3, 4]);
	});

	it('reports nothing when the length is unknown', async () => {
		const response = new Response(streamOf([1, 2]));
		const reported: number[] = [];

		const body = await readBody(response, (percent) => reported.push(percent));

		expect(reported).toEqual([]);
		expect(body.byteLength).toBe(2);
	});

	it('caps progress when more bytes arrive than the length says', async () => {
		const response = new Response(streamOf([1, 2, 3]), { headers: { 'content-length': '2' } });
		const reported: number[] = [];

		await readBody(response, (percent) => reported.push(percent));

		expect(reported).toEqual([100]);
	});
});
