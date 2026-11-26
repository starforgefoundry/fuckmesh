import * as Comlink from 'comlink';
import type { EngineApi } from './engine.worker';

export type Engine = Comlink.Remote<EngineApi>;

export function createEngine(): Engine {
	const worker = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
	return Comlink.wrap<EngineApi>(worker);
}

export const progressCallback = (fn: (percent: number) => void) => Comlink.proxy(fn);
