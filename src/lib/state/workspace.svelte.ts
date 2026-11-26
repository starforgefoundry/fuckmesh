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

export function isBroken(info: MeshInfo): boolean {
	return info.openEdges > 0 || info.nonManifoldEdges > 0;
}

export function badEdges(info: MeshInfo): number {
	return info.openEdges + info.nonManifoldEdges;
}

export class WorkspaceManager {
	models = $state.raw<ModelEntry[]>([]);
	selectedIds = new SvelteSet<string>();
	task = $state<Task | null>(null);
	activeTool = $state<Tool | null>(Tool.REPAIR);
	partSplit = $state.raw<{ manager: PartSplitManager; model: ModelEntry } | null>(null);
	readonly plate = new PlateSettings();

	selected = $derived(this.models.filter((m) => this.selectedIds.has(m.id)));
	/** Tools apply to the selection, or to every model when nothing is selected. */
	targets = $derived(this.selected.length > 0 ? this.selected : this.models);
	busy = $derived(this.task !== null);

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
				this.add(await fetchModels(url));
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
		for (const [i, model] of models.entries()) {
			await this.run(`Repairing ${model.name} (${i + 1}/${models.length})`, async () => {
				const result = await this.engine.repair(model.mesh, progressCallback((percent) => this.setProgress(percent)));
				if (!result.ok) {
					failed.push(model.name);
					this.replace(model, [{ ...model, repairError: result.error }]);
					return;
				}
				const info = await this.engine.inspect(result.mesh);
				this.replace(model, [{ ...model, mesh: result.mesh, info, repairStats: result.stats, repairError: undefined }]);
			});
		}
		if (failed.length > 0) {
			this.notify.error(`Orca couldn't repair ${failed.join(', ')}. Try Formware's online fixer.`, {
				url: FORMWARE_FIXER_URL,
				label: 'Open Formware'
			});
		}
	}

	async splitToPlate(models: ModelEntry[]) {
		const { widthMm, depthMm } = this.plate;
		for (const [i, model] of models.entries()) {
			await this.run(`Cutting ${model.name} (${i + 1}/${models.length})`, async () => {
				const split = await this.engine.splitToPlate(model.mesh, widthMm, depthMm);
				if (!split.capped) this.notify.error(`Some cuts in ${model.name} could not be closed. Repair it and cut again.`);
				const chunks =
					split.chunks.length === 1
						? [{ name: model.name, mesh: split.chunks[0].mesh }]
						: split.chunks.map((c) => ({ name: `${model.name}_x${c.column}_y${c.row}`, mesh: c.mesh }));
				this.replace(model, await this.entries(chunks, model.source));
			});
		}
	}

	async placeOnBed(models: ModelEntry[]) {
		await this.run('Placing on bed', async () => {
			for (const model of models) {
				const mesh = await this.engine.translate(model.mesh, 0, 0, -model.info.min[2]);
				this.replace(model, [{ ...model, mesh, info: await this.engine.inspect(mesh) }]);
			}
		});
	}

	async openPartSplit(model: ModelEntry) {
		await this.run(`Finding parts in ${model.name}`, async () => {
			this.partSplit = { manager: await PartSplitManager.open(this.engine, model.mesh), model };
		});
	}

	async applyPartSplit() {
		if (!this.partSplit) return;
		const { manager, model } = this.partSplit;
		await this.run(`Splitting ${model.name}`, async () => {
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

	private setProgress(percent: number) {
		if (this.task) this.task = { ...this.task, progress: percent };
	}

	private async run(label: string, work: () => Promise<void>) {
		this.task = { label, progress: null };
		try {
			await work();
		} catch (error) {
			this.notify.error(error instanceof Error ? error.message : String(error));
		} finally {
			this.task = null;
		}
	}
}
