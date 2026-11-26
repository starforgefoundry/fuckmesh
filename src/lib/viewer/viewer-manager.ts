import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { MeshData } from '../mesh/types';
import { cellCount, cellEdges, MAX_CELLS } from '../mesh/plate-grid';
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
const FIT_MARGIN = 1.4;
const CLICK_SLOP_PX = 4;

interface Entry {
	object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
	source: MeshData;
}

/** Renders the workspace and reports clicks on models. Z is up, as in slicers. */
export class ViewerManager {
	private renderer: THREE.WebGLRenderer;
	private scene = new THREE.Scene();
	private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100_000);
	private controls: OrbitControls;
	private entries = new Map<string, Entry>();
	private cutLines = new THREE.Group();
	private cutLineMaterial = new THREE.LineBasicMaterial({ color: CUT_LINE_COLOR });
	private resizeObserver: ResizeObserver;
	private pointerDown = new THREE.Vector2();
	private frame = 0;
	private hasFitted = false;

	constructor(
		private container: HTMLElement,
		private onPick: (id: string | null, additive: boolean) => void
	) {
		THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
		this.camera.up.set(0, 0, 1);
		this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
		this.renderer.setPixelRatio(window.devicePixelRatio);
		container.appendChild(this.renderer.domElement);

		this.controls = new OrbitControls(this.camera, this.renderer.domElement);
		this.controls.enableDamping = true;

		this.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2));
		const sun = new THREE.DirectionalLight(0xffffff, 1.5);
		sun.position.set(1, -1, 2);
		this.scene.add(sun);
		const floor = new THREE.GridHelper(FLOOR_SIZE_MM, FLOOR_DIVISIONS, 0x888888, 0x444444);
		floor.rotation.x = Math.PI / 2;
		(floor.material as THREE.Material).opacity = 0.35;
		(floor.material as THREE.Material).transparent = true;
		this.scene.add(floor, this.cutLines);

		this.camera.position.set(300, -400, 300);
		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
		this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
		this.resize();
		this.animate();
	}

	setModels(models: ViewerModel[]) {
		const ids = new Set(models.map((m) => m.id));
		for (const [id, entry] of this.entries) {
			if (!ids.has(id)) {
				this.scene.remove(entry.object);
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
				this.scene.add(object);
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
		if (box.isEmpty()) return;
		const center = box.getCenter(new THREE.Vector3());
		const radius = box.getSize(new THREE.Vector3()).length() / 2;
		const distance = (radius * FIT_MARGIN) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
		const direction = new THREE.Vector3(0.6, -1, 0.8).normalize();
		this.camera.position.copy(center).addScaledVector(direction, distance);
		this.camera.near = distance / 1000;
		this.camera.far = distance * 100;
		this.camera.updateProjectionMatrix();
		this.controls.target.copy(center);
		this.controls.update();
	}

	destroy() {
		cancelAnimationFrame(this.frame);
		this.resizeObserver.disconnect();
		this.controls.dispose();
		this.setModels([]);
		this.clearCuts();
		this.cutLineMaterial.dispose();
		this.renderer.dispose();
		this.renderer.domElement.remove();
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

	private resize() {
		const { clientWidth, clientHeight } = this.container;
		this.renderer.setSize(clientWidth, clientHeight);
		this.camera.aspect = clientWidth / Math.max(clientHeight, 1);
		this.camera.updateProjectionMatrix();
	}

	private animate = () => {
		this.frame = requestAnimationFrame(this.animate);
		this.controls.update();
		this.renderer.render(this.scene, this.camera);
	};

	private handlePointerDown = (event: PointerEvent) => {
		this.pointerDown.set(event.clientX, event.clientY);
	};

	private handlePointerUp = (event: PointerEvent) => {
		if (this.pointerDown.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > CLICK_SLOP_PX) return;
		const rect = this.renderer.domElement.getBoundingClientRect();
		const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
		const raycaster = new THREE.Raycaster();
		raycaster.setFromCamera(pointer, this.camera);
		const hit = raycaster.intersectObjects([...this.entries.values()].map((e) => e.object))[0];
		this.onPick(hit ? (hit.object.userData.id as string) : null, event.shiftKey || event.metaKey || event.ctrlKey);
	};
}
