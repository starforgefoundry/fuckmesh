import * as THREE from 'three';
import type { MeshData } from '../mesh/types';
import { OrbitScene } from './orbit-scene';

const CORNERS = 3;
const AXES = 3;
const CHANNELS = 3;
const MAX_CHANNEL = 255;
const NO_LABEL = 0;

/** Shows one mesh colored by region and reports the region under a click. */
export class PartViewManager {
	private view: OrbitScene;
	private object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
	private colors: THREE.BufferAttribute;
	private triangleLabels: Int32Array = new Int32Array();

	constructor(container: HTMLElement, mesh: MeshData, onPick: (label: number) => void) {
		this.view = new OrbitScene(container, (raycaster) => {
			const triangle = raycaster.intersectObject(this.object)[0]?.faceIndex;
			onPick(triangle === undefined || triangle === null ? NO_LABEL : (this.triangleLabels[triangle] ?? NO_LABEL));
		});
		// Corners are not shared, so each triangle can take its region's color.
		const triangles = mesh.indices.length / CORNERS;
		const positions = new Float32Array(triangles * CORNERS * AXES);
		for (let corner = 0; corner < mesh.indices.length; corner++)
			for (let axis = 0; axis < AXES; axis++) positions[corner * AXES + axis] = mesh.vertices[mesh.indices[corner] * AXES + axis];
		this.colors = new THREE.BufferAttribute(new Uint8Array(triangles * CORNERS * CHANNELS), CHANNELS, true);
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.BufferAttribute(positions, AXES));
		geometry.setAttribute('color', this.colors);
		geometry.computeBoundingBox();
		geometry.computeBoundingSphere();
		const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide, metalness: 0, roughness: 0.7 });
		this.object = new THREE.Mesh(geometry, material);
		this.view.scene.add(this.object);
		this.view.fit(geometry.boundingBox!);
	}

	setColors(triangleLabels: Int32Array, colorOf: (label: number) => number) {
		this.triangleLabels = triangleLabels;
		const rgbOfLabel = new Map<number, number[]>();
		const rgb = (label: number) => {
			let value = rgbOfLabel.get(label);
			if (!value) {
				const color = new THREE.Color(colorOf(label));
				value = [color.r, color.g, color.b].map((c) => Math.round(c * MAX_CHANNEL));
				rgbOfLabel.set(label, value);
			}
			return value;
		};
		const array = this.colors.array as Uint8Array;
		triangleLabels.forEach((label, triangle) => {
			const color = rgb(label);
			for (let corner = 0; corner < CORNERS; corner++) array.set(color, (triangle * CORNERS + corner) * CHANNELS);
		});
		this.colors.needsUpdate = true;
	}

	destroy() {
		this.object.geometry.dispose();
		this.object.material.dispose();
		this.view.destroy();
	}
}
