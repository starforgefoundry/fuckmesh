import { SvelteSet } from 'svelte/reactivity';
import { progressCallback, type Engine } from '../engine/engine';
import { CrossOriginBlockedError, DownloadFailedError, fetchModels } from '../io/deeplink';
import { archiveName, downloadStl, downloadZip } from '../io/export';
import { readFiles, type LoadedModel } from '../io/model-files';
import type { MeshData, MeshInfo, RepairStats } from '../mesh/types';
import { PartSplitManager } from './part-split.svelte';
import { PlateSettings } from './plate-settings.svelte';

export const FORMWARE_FIXER_URL = 'https://fixer.formware.co/';

export enum Tool {
	REPAIR = 'repair',
	PARTS = 'parts',
	CUT = 'cut',
	PLACE = 'place',
	EXPORT = 'export'
}

export interface ModelEntry {
	id: string;
	name: string;
	/** Name of the loaded model this one came from, kept through repairs, part splits and cuts. */
	source: string;
	mesh: MeshData;
	info: MeshInfo;
	repairStats?: RepairStats;
	/** Orca's repair could not build a solid; Formware is the fallback. */
	repairError?: string;
}

export interface Task {
	id: string;
	label: string;
	progress: number | null;
}

/** A link the user can open to work around a problem by hand. */
export interface NoticeLink {
	url: string;
	label: string;
}

export interface Notifier {
	error(message: string, link?: NoticeLink): void;
	success(message: string): void;
}

/** What inspection can see wrong with a mesh, or null. Self-intersections need a repair run to find. */
export function defectOf(info: MeshInfo): string | null {
	const badEdges = info.openEdges + info.nonManifoldEdges;
	if (badEdges > 0) return `${badEdges.toLocaleString()} bad edges`;
	if (info.volume < 0) return 'Inside out';
	return null;
}

export function isBroken(info: MeshInfo): boolean {
	return defectOf(info) !== null;
}

export class WorkspaceManager {
	models = $state.raw<ModelEntry[]>([]);
	selectedIds = new SvelteSet<string>();
	/** Operations asked for and not finished yet; the first one is running. */
	pending = $state.raw<Task[]>([]);
	activeTool = $state<Tool | null>(Tool.REPAIR);
	partSplit = $state.raw<{ manager: PartSplitManager; model: ModelEntry } | null>(null);
	readonly plate = new PlateSettings();

	selected = $derived(this.models.filter((m) => this.selectedIds.has(m.id)));
	/** Tools apply to the selection, or to every model when nothing is selected. */
	targets = $derived(this.selected.length > 0 ? this.selected : this.models);
	task = $derived<Task | null>(this.pending[0] ?? null);
	busy = $derived(this.pending.length > 0);

	private queue: Promise<void> = Promise.resolve();

	constructor(
		private engine: Engine,
		private notify: Notifier
	) {}

	async loadFiles(files: Iterable<File>) {
		await this.run('Loading', async () => this.add(await readFiles(files)));
	}

	async loadUrl(url: string) {
		await this.run(`Downloading ${url}`, async () => {
			try {
				await this.add(await fetchModels(url, (percent) => this.setProgress(percent)));
			} catch (error) {
				if (error instanceof CrossOriginBlockedError || error instanceof DownloadFailedError) {
					this.notify.error(`${error.message} Download it yourself, then drop it here.`, { url: error.url, label: 'Download file' });
					return;
				}
				throw error;
			}
		});
	}

	select(id: string | null, additive: boolean) {
		if (!additive) this.selectedIds.clear();
		if (id === null) return;
		if (additive && this.selectedIds.has(id)) this.selectedIds.delete(id);
		else this.selectedIds.add(id);
	}

	selectAll() {
		this.models.forEach((m) => this.selectedIds.add(m.id));
	}

	rename(id: string, name: string) {
		this.models = this.models.map((m) => (m.id === id ? { ...m, name } : m));
	}

	remove(models: ModelEntry[]) {
		const ids = new Set(models.map((m) => m.id));
		this.models = this.models.filter((m) => !ids.has(m.id));
		ids.forEach((id) => this.selectedIds.delete(id));
	}

	async repair(models: ModelEntry[]) {
		const failed: string[] = [];
		await Promise.all(
			models.map((target, i) =>
				this.runOn(target, `Repairing ${target.name} (${i + 1}/${models.length})`, async (model) => {
					const result = await this.engine.repair(model.mesh, progressCallback((percent) => this.setProgress(percent)));
					if (!result.ok) {
						failed.push(model.name);
						this.update(model, { repairError: result.error });
						return;
					}
					const info = await this.engine.inspect(result.mesh);
					this.update(model, { mesh: result.mesh, info, repairStats: result.stats, repairError: undefined });
				})
			)
		);
		if (failed.length > 0) {
			this.notify.error(`Orca couldn't repair ${failed.join(', ')}. Try Formware's online fixer.`, {
				url: FORMWARE_FIXER_URL,
				label: 'Open Formware'
			});
		}
	}

	async splitToPlate(models: ModelEntry[]) {
		const { widthMm, depthMm } = this.plate;
		await Promise.all(
			models.map((target, i) =>
				this.runOn(target, `Cutting ${target.name} (${i + 1}/${models.length})`, async (model) => {
					const split = await this.engine.splitToPlate(model.mesh, widthMm, depthMm);
					if (split.error) {
						this.notify.error(`${model.name}: ${split.error}`);
						return;
					}
					if (!split.capped) this.notify.error(`Some cuts in ${model.name} could not be closed. Repair it and cut again.`);
					const chunks =
						split.chunks.length === 1
							? [{ name: model.name, mesh: split.chunks[0].mesh }]
							: split.chunks.map((c) => ({ name: `${model.name}_x${c.column}_y${c.row}`, mesh: c.mesh }));
					this.replace(model, await this.entries(chunks, model.source));
				})
			)
		);
	}

	async placeOnBed(models: ModelEntry[]) {
		await Promise.all(
			models.map((target) =>
				this.runOn(target, `Placing ${target.name} on the bed`, async (model) => {
					const mesh = await this.engine.translate(model.mesh, 0, 0, -model.info.min[2]);
					this.update(model, { mesh, info: await this.engine.inspect(mesh) });
				})
			)
		);
	}

	async openPartSplit(target: ModelEntry) {
		await this.runOn(target, `Finding parts in ${target.name}`, async (model) => {
			this.partSplit = { manager: await PartSplitManager.open(this.engine, model.mesh), model };
		});
	}

	async applyPartSplit() {
		if (!this.partSplit) return;
		const { manager, model: target } = this.partSplit;
		await this.runOn(target, `Splitting ${target.name}`, async (model) => {
			if (model.mesh !== target.mesh) {
				this.notify.error(`${model.name} changed while you were splitting it. Find its parts again.`);
				return;
			}
			const parts = await manager.extract();
			const named = parts.map((mesh, i) => ({ name: `${model.name}_part${i + 1}`, mesh }));
			this.replace(model, await this.entries(named, model.source));
		});
		await this.closePartSplit();
	}

	async closePartSplit() {
		await this.partSplit?.manager.close();
		this.partSplit = null;
	}

	downloadStls(models: ModelEntry[]) {
		models.forEach(downloadStl);
	}

	downloadZip(models: ModelEntry[]) {
		downloadZip(models, archiveName(models.map((m) => m.source)));
	}

	private async add(loaded: LoadedModel[]) {
		const added = await Promise.all(
			loaded.map(async ({ name, soup }) => (await this.entries([{ name, mesh: await this.engine.indexSoup(soup) }], name))[0])
		);
		this.models = [...this.models, ...added];
	}

	private async entries(meshes: { name: string; mesh: MeshData }[], source: string): Promise<ModelEntry[]> {
		return Promise.all(
			meshes.map(async ({ name, mesh }) => ({ id: crypto.randomUUID(), name, source, mesh, info: await this.engine.inspect(mesh) }))
		);
	}

	/** Puts the replacements where the model was in the list, carrying its selection over. */
	private replace(model: ModelEntry, replacements: ModelEntry[]) {
		const index = this.models.findIndex((m) => m.id === model.id);
		if (index < 0) return;
		this.models = [...this.models.slice(0, index), ...replacements, ...this.models.slice(index + 1)];
		if (this.selectedIds.delete(model.id)) replacements.forEach((r) => this.selectedIds.add(r.id));
	}

	/** Changes fields of a model as it is now, so a rename made meanwhile is kept. */
	private update(model: ModelEntry, changes: Partial<ModelEntry>) {
		this.models = this.models.map((m) => (m.id === model.id ? { ...m, ...changes } : m));
	}

	private setProgress(percent: number) {
		const [running, ...waiting] = this.pending;
		if (running) this.pending = [{ ...running, progress: percent }, ...waiting];
	}

	/** Like run(), but works on the model as it is when its turn comes, and skips it if it was removed. */
	private runOn(target: ModelEntry, label: string, work: (model: ModelEntry) => Promise<void>): Promise<void> {
		return this.run(label, async () => {
			const model = this.models.find((m) => m.id === target.id);
			if (model) await work(model);
		});
	}

	/**
	 * Runs one operation at a time, in the order they were asked for. Each reads the models when it starts,
	 * so a queued operation never works on, or writes back, a mesh another one has already replaced.
	 */
	private run(label: string, work: () => Promise<void>): Promise<void> {
		const task: Task = { id: crypto.randomUUID(), label, progress: null };
		this.pending = [...this.pending, task];
		const execution = this.queue.then(async () => {
			try {
				await work();
			} catch (error) {
				this.notify.error(error instanceof Error ? error.message : String(error));
			} finally {
				this.pending = this.pending.filter((t) => t.id !== task.id);
			}
		});
		this.queue = execution;
		return execution;
	}
}
