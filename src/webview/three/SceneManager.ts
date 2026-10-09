import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Robot } from '../../shared/types';
import {
  BuiltRobot,
  MeshProvider,
  buildRobot,
  MEASURE_HANDLE_COLOR,
  MEASURE_HANDLE_PICKED_COLOR
} from './buildRobot';
import { loadMeshObject } from './meshLoader';
import { linksToStl, robotToStl } from './stlExport';
import { StlFile } from '../../shared/messages';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface SceneOptions {
  showGrid: boolean;
  wireframe: boolean;
  showCollision: boolean;
  showFrames: boolean;
}

export interface SceneCallbacks {
  onSelectLink: (linkId: string | null) => void;
  onTransformEnd: (linkId: string, position: THREE.Vector3, quaternion: THREE.Quaternion) => void;
  onDraggingChanged: (dragging: boolean) => void;
  onMeasureChange: (result: MeasureResult | null) => void;
}

/** Result of the frame-to-frame measure tool; `toName`/`distance`/`delta` are
 * null while only the first frame has been picked. */
export interface MeasureResult {
  fromName: string;
  toName: string | null;
  distance: number | null;
  delta: { x: number; y: number; z: number } | null;
}

/**
 * Owns the Three.js render loop and all viewport interactions. Rebuilds the
 * robot scene graph whenever the model changes.
 */
export class SceneManager {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly orbit: OrbitControls;
  private readonly transform: TransformControls;
  private readonly grid: THREE.GridHelper;
  private readonly axes: THREE.AxesHelper;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();

  private built?: BuiltRobot;
  private selectionHelper?: THREE.BoxHelper;
  private selectedId: string | null = null;
  private options: SceneOptions;
  private frameId = 0;
  private disposed = false;
  private resizeObserver?: ResizeObserver;

  private measureActive = false;
  private measureLinkIds: string[] = [];
  private measureLine?: THREE.Line;

  private currentRobot?: Robot;
  private readonly meshCache = new Map<string, THREE.Object3D>();
  private readonly meshLoading = new Set<string>();
  private readonly meshFailed = new Set<string>();
  private readonly meshProvider: MeshProvider = {
    getMesh: (filename) => this.meshCache.get(filename) ?? null,
    ensure: (filename) => this.ensureMesh(filename)
  };

  constructor(
    private readonly container: HTMLElement,
    options: SceneOptions,
    private readonly callbacks: SceneCallbacks
  ) {
    this.options = options;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    this.scene.background = new THREE.Color(0x1e1e1e);

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.01, 1000);
    this.camera.up.set(0, 0, 1); // URDF Z-up.
    this.camera.position.set(1.2, -1.2, 1.0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;

    this.grid = new THREE.GridHelper(10, 40, 0x555555, 0x333333);
    this.grid.rotation.x = Math.PI / 2; // Lay grid in XY plane (Z-up world).
    this.grid.visible = options.showGrid;
    this.scene.add(this.grid);

    this.axes = new THREE.AxesHelper(0.5);
    this.scene.add(this.axes);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.1);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(2, -2, 4);
    this.scene.add(dir);

    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setMode('translate');
    this.transform.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as unknown as { value: boolean }).value);
      this.orbit.enabled = !dragging;
      this.callbacks.onDraggingChanged(dragging);
      if (!dragging) {
        this.emitTransform();
      }
    });
    this.scene.add(this.transform);

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('resize', this.handleResize);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.handleResize();
    this.animate();
  }

  private handleResize = (): void => {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handlePointerDown = (event: PointerEvent): void => {
    if (this.transform.dragging) {
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.measureActive) {
      const handles = this.built?.measureHandles ?? [];
      const hits = this.raycaster.intersectObjects(handles, false);
      const linkId = hits[0]?.object.userData.linkId as string | undefined;
      if (linkId) {
        this.pickMeasurePoint(linkId);
      }
      return;
    }

    const targets = this.built?.selectable ?? [];
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      const linkId = hits[0].object.userData.linkId as string | undefined;
      if (linkId) {
        this.callbacks.onSelectLink(linkId);
        return;
      }
    }
    this.callbacks.onSelectLink(null);
  };

  private emitTransform(): void {
    if (!this.selectedId || !this.built) {
      return;
    }
    const frame = this.built.linkFrames.get(this.selectedId);
    if (!frame) {
      return;
    }
    this.callbacks.onTransformEnd(
      this.selectedId,
      frame.position.clone(),
      frame.quaternion.clone()
    );
  }

  private animate = (): void => {
    if (this.disposed) {
      return;
    }
    this.frameId = requestAnimationFrame(this.animate);
    this.orbit.update();
    if (this.selectionHelper) {
      this.selectionHelper.update();
    }
    this.renderer.render(this.scene, this.camera);
  };

  public setOptions(options: SceneOptions): void {
    this.options = options;
    this.grid.visible = options.showGrid;
  }

  public updateRobot(robot: Robot): void {
    this.currentRobot = robot;
    this.rebuild();
  }

  private rebuild(): void {
    if (!this.currentRobot || this.disposed) {
      return;
    }
    if (this.built) {
      this.scene.remove(this.built.group);
      this.disposeGroup(this.built.group);
    }
    this.built = buildRobot(this.currentRobot, {
      showCollision: this.options.showCollision,
      wireframe: this.options.wireframe,
      meshProvider: this.meshProvider,
      showFrames: this.options.showFrames,
      measureActive: this.measureActive
    });
    this.scene.add(this.built.group);
    // Re-apply selection to the freshly built graph.
    this.applySelection(this.selectedId);
    // Drop picks for links that no longer exist, then redraw the measure line.
    this.measureLinkIds = this.measureLinkIds.filter((id) => this.built!.linkFrames.has(id));
    this.updateMeasureVisual();
  }

  private ensureMesh(filename: string): void {
    if (
      this.meshCache.has(filename) ||
      this.meshLoading.has(filename) ||
      this.meshFailed.has(filename)
    ) {
      return;
    }
    this.meshLoading.add(filename);
    loadMeshObject(filename)
      .then((object) => {
        this.meshLoading.delete(filename);
        if (this.disposed) {
          return;
        }
        this.meshCache.set(filename, object);
        this.rebuild();
      })
      .catch((err: Error) => {
        this.meshLoading.delete(filename);
        // Remember the failure so we don't spam the host with retries; the
        // placeholder box remains visible for this mesh.
        this.meshFailed.add(filename);
        // eslint-disable-next-line no-console
        console.warn(`URDF Studio: ${err.message}`);
      });
  }

  public setSelection(linkId: string | null): void {
    this.applySelection(linkId);
  }

  private applySelection(linkId: string | null): void {
    this.selectedId = linkId;
    if (this.selectionHelper) {
      this.scene.remove(this.selectionHelper);
      this.selectionHelper.geometry.dispose();
      this.selectionHelper = undefined;
    }
    this.transform.detach();

    if (!linkId || !this.built) {
      return;
    }
    const frame = this.built.linkFrames.get(linkId);
    if (!frame) {
      return;
    }
    this.selectionHelper = new THREE.BoxHelper(frame, 0xffb300);
    this.scene.add(this.selectionHelper);
    this.transform.attach(frame);
  }

  public setTransformMode(mode: TransformMode): void {
    this.transform.setMode(mode);
  }

  public setTransformEnabled(enabled: boolean): void {
    this.transform.enabled = enabled;
    this.transform.visible = enabled && this.selectedId !== null;
  }

  /** Enable/disable the click-two-frames measure tool; disables the transform gizmo while active. */
  public setMeasureActive(active: boolean): void {
    if (this.measureActive === active) {
      return;
    }
    this.measureActive = active;
    this.setTransformEnabled(!active);
    if (!active) {
      this.measureLinkIds = [];
    }
    this.rebuild();
  }

  /** Clear the current measure-tool picks without leaving measure mode. */
  public clearMeasurement(): void {
    this.measureLinkIds = [];
    this.updateMeasureVisual();
  }

  private pickMeasurePoint(linkId: string): void {
    if (this.measureLinkIds.length >= 2) {
      this.measureLinkIds = [];
    }
    if (this.measureLinkIds[0] === linkId) {
      return;
    }
    this.measureLinkIds = [...this.measureLinkIds, linkId];
    this.updateMeasureVisual();
  }

  private updateMeasureVisual(): void {
    if (this.measureLine) {
      this.scene.remove(this.measureLine);
      this.measureLine.geometry.dispose();
      (this.measureLine.material as THREE.Material).dispose();
      this.measureLine = undefined;
    }

    for (const handle of this.built?.measureHandles ?? []) {
      const material = (handle as THREE.Mesh).material as THREE.MeshBasicMaterial;
      const picked = this.measureLinkIds.includes(handle.userData.linkId as string);
      material.color.set(picked ? MEASURE_HANDLE_PICKED_COLOR : MEASURE_HANDLE_COLOR);
    }

    if (this.measureLinkIds.length === 2 && this.built) {
      const a = this.built.linkFrames.get(this.measureLinkIds[0])?.getWorldPosition(new THREE.Vector3());
      const b = this.built.linkFrames.get(this.measureLinkIds[1])?.getWorldPosition(new THREE.Vector3());
      if (a && b) {
        const geometry = new THREE.BufferGeometry().setFromPoints([a, b]);
        const material = new THREE.LineDashedMaterial({
          color: MEASURE_HANDLE_PICKED_COLOR,
          dashSize: 0.03,
          gapSize: 0.02,
          depthTest: false
        });
        const line = new THREE.Line(geometry, material);
        line.computeLineDistances();
        line.renderOrder = 999;
        this.scene.add(line);
        this.measureLine = line;
      }
    }

    this.emitMeasure();
  }

  private emitMeasure(): void {
    if (this.measureLinkIds.length === 0 || !this.currentRobot) {
      this.callbacks.onMeasureChange(null);
      return;
    }
    const nameOf = (id: string): string =>
      this.currentRobot!.links.find((l) => l.id === id)?.name ?? id;

    if (this.measureLinkIds.length === 1) {
      this.callbacks.onMeasureChange({
        fromName: nameOf(this.measureLinkIds[0]),
        toName: null,
        distance: null,
        delta: null
      });
      return;
    }

    const a = this.built?.linkFrames.get(this.measureLinkIds[0])?.getWorldPosition(new THREE.Vector3());
    const b = this.built?.linkFrames.get(this.measureLinkIds[1])?.getWorldPosition(new THREE.Vector3());
    if (!a || !b) {
      this.callbacks.onMeasureChange(null);
      return;
    }
    this.callbacks.onMeasureChange({
      fromName: nameOf(this.measureLinkIds[0]),
      toName: nameOf(this.measureLinkIds[1]),
      distance: a.distanceTo(b),
      delta: { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
    });
  }

  public resetCamera(): void {
    this.camera.position.set(1.2, -1.2, 1.0);
    this.orbit.target.set(0, 0, 0);
    this.orbit.update();
  }

  public fitCamera(): void {
    if (!this.built) {
      return;
    }
    const box = new THREE.Box3().setFromObject(this.built.group);
    if (box.isEmpty()) {
      this.resetCamera();
      return;
    }
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.1);
    const distance = maxDim * 2.2;
    this.camera.position.set(center.x + distance, center.y - distance, center.z + distance * 0.8);
    this.orbit.target.copy(center);
    this.orbit.update();
  }

  /** Export the whole robot as a single STL (null if nothing to export). */
  public exportRobotStl(): StlFile | null {
    if (!this.currentRobot) {
      return null;
    }
    return robotToStl(this.currentRobot, this.meshProvider);
  }

  /** Export one STL per link (only links with exportable geometry). */
  public exportLinkStls(): StlFile[] {
    if (!this.currentRobot) {
      return [];
    }
    return linksToStl(this.currentRobot, this.meshProvider);
  }

  private disposeGroup(group: THREE.Object3D): void {
    group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      // Geometry cloned from the mesh cache is shared; disposing it would
      // corrupt cached meshes reused on the next rebuild.
      if (mesh.geometry && !mesh.userData.sharedGeometry) {
        mesh.geometry.dispose();
      }
      const material = mesh.material;
      if (Array.isArray(material)) {
        material.forEach((m) => m.dispose());
      } else if (material) {
        material.dispose();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.transform.dispose();
    this.orbit.dispose();
    if (this.measureLine) {
      this.scene.remove(this.measureLine);
      this.measureLine.geometry.dispose();
      (this.measureLine.material as THREE.Material).dispose();
    }
    if (this.built) {
      this.disposeGroup(this.built.group);
    }
    for (const cached of this.meshCache.values()) {
      cached.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) {
          mesh.geometry.dispose();
        }
      });
    }
    this.meshCache.clear();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
