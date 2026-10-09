import * as THREE from 'three';
import { Geometry, Link, Origin, Robot, Vec3 } from '../../shared/types';

export interface BuiltRobot {
  group: THREE.Group;
  /** Maps link id -> the Object3D representing that link's frame. */
  linkFrames: Map<string, THREE.Object3D>;
  /** All selectable meshes, tagged with userData.linkId. */
  selectable: THREE.Object3D[];
  /** Clickable frame-origin markers used by the measure tool, tagged with userData.linkId. */
  measureHandles: THREE.Object3D[];
}

/**
 * Supplies loaded mesh geometry to the builder. `getMesh` returns a cached,
 * clone-able Object3D (or null if not yet loaded); `ensure` triggers an
 * asynchronous load for a mesh that is not cached yet.
 */
export interface MeshProvider {
  getMesh(filename: string): THREE.Object3D | null;
  ensure(filename: string): void;
}

function applyOrigin(obj: THREE.Object3D, origin: Origin): void {
  obj.position.set(origin.xyz[0], origin.xyz[1], origin.xyz[2]);
  // URDF fixed-axis roll/pitch/yaw -> three.js Euler order 'ZYX'.
  obj.rotation.set(origin.rpy[0], origin.rpy[1], origin.rpy[2], 'ZYX');
}

function makePrimitive(geometry: Geometry): THREE.BufferGeometry {
  switch (geometry.type) {
    case 'box':
      return new THREE.BoxGeometry(geometry.size[0], geometry.size[1], geometry.size[2]);
    case 'cylinder': {
      const geo = new THREE.CylinderGeometry(geometry.radius, geometry.radius, geometry.length, 48);
      // URDF cylinder axis is +Z; three.js default is +Y.
      geo.rotateX(Math.PI / 2);
      return geo;
    }
    case 'sphere':
      return new THREE.SphereGeometry(geometry.radius, 48, 32);
    case 'mesh': {
      // Placeholder used only until the real mesh file has loaded.
      const s = geometry.scale;
      return new THREE.BoxGeometry(0.1 * s[0], 0.1 * s[1], 0.1 * s[2]);
    }
  }
}

function materialColor(rgba: Vec3 | number[]): THREE.Color {
  return new THREE.Color(rgba[0], rgba[1], rgba[2]);
}

interface BuildOptions {
  showCollision: boolean;
  wireframe: boolean;
  meshProvider?: MeshProvider;
  /**
   * When true, mesh geometry that is not yet cached is omitted entirely (no
   * placeholder box, no load request). Used for STL export so placeholders and
   * async side effects never leak into exported geometry.
   */
  skipUnresolvedMeshes?: boolean;
  /** When true, draw an RGB axes gizmo at every link's frame (TF-style display). */
  showFrames?: boolean;
  /** When true, add a clickable marker at every link's frame origin for the measure tool. */
  measureActive?: boolean;
}

/** Size (metres) of the per-link axes gizmo drawn when `showFrames` is enabled. */
const FRAME_AXES_SIZE = 0.08;

/** Radius (metres) of the clickable frame-origin marker used by the measure tool. */
const MEASURE_HANDLE_RADIUS = 0.02;
export const MEASURE_HANDLE_COLOR = 0xffcc00;
export const MEASURE_HANDLE_PICKED_COLOR = 0x22ff88;

function makeMeasureHandle(linkId: string): THREE.Mesh {
  const geo = new THREE.SphereGeometry(MEASURE_HANDLE_RADIUS, 16, 12);
  const mat = new THREE.MeshBasicMaterial({
    color: MEASURE_HANDLE_COLOR,
    transparent: true,
    opacity: 0.9,
    depthTest: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 998;
  mesh.userData.linkId = linkId;
  mesh.userData.isMeasureHandle = true;
  return mesh;
}

interface Appearance {
  color: THREE.Color;
  alpha: number;
  transparent: boolean;
  opacity: number;
  wireframe: boolean;
}

function appearanceFor(
  material: { rgba: Vec3 | number[] } | undefined,
  options: BuildOptions,
  isPlaceholder: boolean
): Appearance {
  const color = material ? materialColor(material.rgba) : new THREE.Color(0.5, 0.7, 0.9);
  const alpha = material ? material.rgba[3] : 1;
  const transparent = options.showCollision || alpha < 1 || isPlaceholder;
  const opacity = options.showCollision ? 0.45 : isPlaceholder ? 0.4 : alpha;
  return { color, alpha, transparent, opacity, wireframe: options.wireframe };
}

function makeMaterial(a: Appearance): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: a.color,
    metalness: 0.1,
    roughness: 0.75,
    transparent: a.transparent,
    opacity: a.opacity,
    wireframe: a.wireframe
  });
}

function buildLinkContent(
  link: Link,
  frame: THREE.Object3D,
  selectable: THREE.Object3D[],
  options: BuildOptions
): void {
  const visualSources = link.visuals.map((v) => ({ origin: v.origin, geometry: v.geometry, material: v.material }));
  const collisionSources = link.collisions.map((c) => ({ origin: c.origin, geometry: c.geometry, material: undefined }));
  const sources = options.showCollision
    ? collisionSources
    : visualSources.length > 0
    ? visualSources
    : collisionSources;

  for (const source of sources) {
    if (source.geometry.type === 'mesh') {
      const cached = options.meshProvider?.getMesh(source.geometry.filename) ?? null;
      if (cached) {
        addMeshInstance(
          link,
          frame,
          selectable,
          source.origin,
          source.geometry.scale,
          cached,
          options,
          source.material
        );
        continue;
      }
      if (options.skipUnresolvedMeshes) {
        // Omit unloaded meshes rather than exporting a placeholder box.
        continue;
      }
      options.meshProvider?.ensure(source.geometry.filename);
      // Fall through to a placeholder until the file loads.
    }

    const geo = makePrimitive(source.geometry);
    const appearance = appearanceFor(source.material, options, source.geometry.type === 'mesh');
    const mesh = new THREE.Mesh(geo, makeMaterial(appearance));
    applyOrigin(mesh, source.origin);
    mesh.userData.linkId = link.id;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    frame.add(mesh);
    selectable.push(mesh);
  }
}

function addMeshInstance(
  link: Link,
  frame: THREE.Object3D,
  selectable: THREE.Object3D[],
  origin: Origin,
  scale: Vec3,
  cached: THREE.Object3D,
  options: BuildOptions,
  material: { rgba: Vec3 | number[] } | undefined
): void {
  const wrapper = new THREE.Group();
  applyOrigin(wrapper, origin);
  wrapper.scale.set(scale[0], scale[1], scale[2]);

  const instance = cached.clone(true);
  const appearance = appearanceFor(material, options, false);
  instance.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) {
      return;
    }
    mesh.material = makeMaterial(appearance);
    mesh.userData.linkId = link.id;
    // Geometry is shared with the cache; must not be disposed on rebuild.
    mesh.userData.sharedGeometry = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    selectable.push(mesh);
  });

  wrapper.add(instance);
  frame.add(wrapper);
}

export type { BuildOptions };

/**
 * Build a single link's visual (or collision) geometry in the link's own local
 * frame — no joint transforms applied. Used for per-link STL export.
 */
export function buildLinkObject(link: Link, options: BuildOptions): THREE.Group {
  const group = new THREE.Group();
  group.name = link.name;
  buildLinkContent(link, group, [], options);
  return group;
}

/**
 * Build the robot scene graph. Root links (never a joint child) are attached to
 * the returned group; child links are nested under their parent frame with the
 * joint origin applied, producing correct forward kinematics.
 */
export function buildRobot(robot: Robot, options: BuildOptions): BuiltRobot {
  const group = new THREE.Group();
  const linkFrames = new Map<string, THREE.Object3D>();
  const selectable: THREE.Object3D[] = [];
  const measureHandles: THREE.Object3D[] = [];

  const linkByName = new Map(robot.links.map((l) => [l.name, l]));
  const childNames = new Set(robot.joints.map((j) => j.child));

  // Create a frame object for each link.
  for (const link of robot.links) {
    const frame = new THREE.Object3D();
    frame.name = link.name;
    frame.userData.linkId = link.id;
    linkFrames.set(link.id, frame);
    buildLinkContent(link, frame, selectable, options);
    if (options.showFrames) {
      frame.add(new THREE.AxesHelper(FRAME_AXES_SIZE));
    }
    if (options.measureActive) {
      const handle = makeMeasureHandle(link.id);
      frame.add(handle);
      measureHandles.push(handle);
    }
  }

  // Nest child frames under their parent according to joints.
  for (const joint of robot.joints) {
    const parent = linkByName.get(joint.parent);
    const child = linkByName.get(joint.child);
    if (!parent || !child) {
      continue;
    }
    const parentFrame = linkFrames.get(parent.id);
    const childFrame = linkFrames.get(child.id);
    if (!parentFrame || !childFrame) {
      continue;
    }
    applyOrigin(childFrame, joint.origin);
    parentFrame.add(childFrame);
  }

  // Attach root links (not a child of any joint) to the top-level group.
  for (const link of robot.links) {
    if (!childNames.has(link.name)) {
      const frame = linkFrames.get(link.id);
      if (frame) {
        group.add(frame);
      }
    }
  }

  return { group, linkFrames, selectable, measureHandles };
}
