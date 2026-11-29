import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const FIT_MARGIN = 1.4;
const CLICK_SLOP_PX = 4;
const FIT_DIRECTION = new THREE.Vector3(0.6, -1, 0.8).normalize();

/** A lit scene with orbit controls, Z up as in slicers, that reports clicks but not drags. */
export class OrbitScene {
	readonly scene = new THREE.Scene();
	private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100_000);
	private renderer: THREE.WebGLRenderer;
	private controls: OrbitControls;
	private resizeObserver: ResizeObserver;
	private pointerDown = new THREE.Vector2();
	private frame = 0;

	constructor(
		private container: HTMLElement,
		private onClick: (raycaster: THREE.Raycaster, event: PointerEvent) => void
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

		this.camera.position.set(300, -400, 300);
		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
		this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
		this.resize();
		this.animate();
	}

	fit(box: THREE.Box3) {
		if (box.isEmpty()) return;
		const center = box.getCenter(new THREE.Vector3());
		const radius = box.getSize(new THREE.Vector3()).length() / 2;
		const distance = (radius * FIT_MARGIN) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2));
		this.camera.position.copy(center).addScaledVector(FIT_DIRECTION, distance);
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
		this.renderer.dispose();
		this.renderer.domElement.remove();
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
		this.onClick(raycaster, event);
	};
}
