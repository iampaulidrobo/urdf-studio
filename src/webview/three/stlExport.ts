import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { Robot } from '../../shared/types';
import { StlFile } from '../../shared/messages';
import { BuildOptions, MeshProvider, buildLinkObject, buildRobot } from './buildRobot';

function sanitize(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'link';
}

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function exportObject(object: THREE.Object3D): ArrayBuffer {
  object.updateMatrixWorld(true);
  // Binary STL is returned as a DataView.
  const result = new STLExporter().parse(object, { binary: true }) as unknown as DataView;
  return result.buffer as ArrayBuffer;
}

function hasVisualGeometry(object: THREE.Object3D): boolean {
  let found = false;
  object.traverse((child) => {
    if ((child as unknown as { isMesh?: boolean }).isMesh) {
      found = true;
    }
  });
  return found;
}

const EXPORT_OPTIONS: BuildOptions = {
  showCollision: false,
  wireframe: false,
  skipUnresolvedMeshes: true
};

/**
 * Export the entire robot as a single binary STL, baking the current
 * forward-kinematics pose into world space. Returns null if there is no
 * exportable geometry (e.g. only unresolved meshes).
 */
export function robotToStl(robot: Robot, meshProvider: MeshProvider): StlFile | null {
  const { group } = buildRobot(robot, { ...EXPORT_OPTIONS, meshProvider });
  if (!hasVisualGeometry(group)) {
    return null;
  }
  return { name: sanitize(robot.name || 'robot'), data: toBase64(exportObject(group)) };
}

/**
 * Export each link's visual geometry as its own binary STL in the link's local
 * frame. Links without exportable geometry are skipped.
 */
export function linksToStl(robot: Robot, meshProvider: MeshProvider): StlFile[] {
  const files: StlFile[] = [];
  for (const link of robot.links) {
    const object = buildLinkObject(link, { ...EXPORT_OPTIONS, meshProvider });
    if (!hasVisualGeometry(object)) {
      continue;
    }
    files.push({ name: sanitize(link.name), data: toBase64(exportObject(object)) });
  }
  return files;
}
