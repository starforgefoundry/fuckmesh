import * as THREE from 'three';
import type { MeshData } from '../mesh/types';
import { cellCount, cellEdges, MAX_CELLS } from '../mesh/plate-grid';
import { OrbitScene } from './orbit-scene';
import { BROKEN_COLOR, CUT_LINE_COLOR, modelColor } from './palette';

export interface ViewerModel {
	id: string;
	mesh: MeshData;
	selected: boolean;
	broken: boolean;
}

const SELECTED_EMISSIVE = 0x333333;
const FLOOR_SIZE_MM = 2000;
const FLOOR_DIVISIONS = 40;

interface Entry {
	object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
	source: MeshData;
}

/** Renders the workspace and reports clicks on models. */
export class ViewerManager {
	private view: OrbitScene;
	private entries = new Map<string, Entry>();
	private cutLines = new THREE.Group();
	private cutLineMaterial = new THREE.LineBasicMaterial({ color: CUT_LINE_COLOR });
	private hasFitted = false;

	constructor(container: HTMLElement, onPick: (id: string | null, additive: boolean) => void) {
		this.view = new OrbitScene(container, (raycaster, event) => {
			const hit = raycaster.intersectObjects([...this.entries.values()].map((e) => e.object))[0];
			onPick(hit ? (hit.object.userData.id as string) : null, event.shiftKey || event.metaKey || event.ctrlKey);
		});
		const floor = new THREE.GridHelper(FLOOR_SIZE_MM, FLOOR_DIVISIONS, 0x888888, 0x444444);
		floor.rotation.x = Math.PI / 2;
		(floor.material as THREE.Material).opacity = 0.35;
		(floor.material as THREE.Material).transparent = true;
		this.view.scene.add(floor, this.cutLines);
	}

	setModels(models: ViewerModel[]) {
		const ids = new Set(models.map((m) => m.id));
		for (const [id, entry] of this.entries) {
			if (!ids.has(id)) {
				this.view.scene.remove(entry.object);
				entry.object.geometry.dispose();
				entry.object.material.dispose();
				this.entries.delete(id);
			}
		}
		models.forEach((model, index) => {
			let entry = this.entries.get(model.id);
			if (entry && entry.source !== model.mesh) {
				entry.object.geometry.dispose();
				entry.object.geometry = this.geometryOf(model.mesh);
				entry.source = model.mesh;
			}
			if (!entry) {
				const material = new THREE.MeshStandardMaterial({ flatShading: true, side: THREE.DoubleSide, metalness: 0, roughness: 0.7 });
				const object = new THREE.Mesh(this.geometryOf(model.mesh), material);
				object.userData.id = model.id;
				this.view.scene.add(object);
				entry = { object, source: model.mesh };
				this.entries.set(model.id, entry);
			}
			entry.object.material.color.setHex(model.broken ? BROKEN_COLOR : modelColor(index));
			entry.object.material.emissive.setHex(model.selected ? SELECTED_EMISSIVE : 0);
			entry.object.material.opacity = models.some((m) => m.selected) && !model.selected ? 0.35 : 1;
			entry.object.material.transparent = entry.object.material.opacity < 1;
		});
		if (!this.hasFitted && models.length > 0) {
			this.fit();
			this.hasFitted = true;
		}
		if (models.length === 0) this.hasFitted = false;
	}

	/** Draws where a plate split would cut each listed model. */
	showCuts(bounds: { min: number[]; max: number[] }[], maxX: number, maxY: number) {
		this.clearCuts();
		const material = this.cutLineMaterial;
		for (const { min, max } of bounds) {
			if (!(cellCount(min[0], max[0], maxX) * cellCount(min[1], max[1], maxY) <= MAX_CELLS)) continue;
			const xs = cellEdges(min[0], max[0], maxX);
			const ys = cellEdges(min[1], max[1], maxY);
			const z = min[2];
			const points: THREE.Vector3[] = [];
			for (const x of xs) points.push(new THREE.Vector3(x, ys[0], z), new THREE.Vector3(x, ys[ys.length - 1], z));
			for (const y of ys) points.push(new THREE.Vector3(xs[0], y, z), new THREE.Vector3(xs[xs.length - 1], y, z));
			this.cutLines.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material));
		}
	}

	fit() {
		const box = new THREE.Box3();
		for (const { object } of this.entries.values()) box.expandByObject(object);
		this.view.fit(box);
	}

	destroy() {
		this.setModels([]);
		this.clearCuts();
		this.cutLineMaterial.dispose();
		this.view.destroy();
	}

	private clearCuts() {
		for (const line of this.cutLines.children as THREE.LineSegments[]) line.geometry.dispose();
		this.cutLines.clear();
	}

	private geometryOf(mesh: MeshData): THREE.BufferGeometry {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.BufferAttribute(mesh.vertices, 3));
		geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
		geometry.computeBoundingSphere();
		return geometry;
	}
}
