import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { getVsCodeApi } from '../vscodeApi';
import { HostToWebview, MeshFormat, WebviewToHost } from '../../shared/messages';

interface Pending {
  resolve: (object: THREE.Object3D) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const pending = new Map<string, Pending>();
let listenerAttached = false;
let counter = 0;

function ensureListener(): void {
  if (listenerAttached) {
    return;
  }
  listenerAttached = true;
  window.addEventListener('message', (event: MessageEvent) => {
    const message = event.data as HostToWebview;
    if (!message || message.type !== 'meshData') {
      return;
    }
    const entry = pending.get(message.requestId);
    if (!entry) {
      return;
    }
    pending.delete(message.requestId);
    clearTimeout(entry.timer);
    if (!message.ok) {
      entry.reject(new Error(message.error));
      return;
    }
    try {
      entry.resolve(parseMesh(message.format, message.data));
    } catch (err) {
      entry.reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/** Parse raw file bytes into an Object3D. Materials are applied by the caller. */
function parseMesh(format: MeshFormat, base64: string): THREE.Object3D {
  const buffer = base64ToArrayBuffer(base64);
  if (format === 'stl') {
    const geometry = new STLLoader().parse(buffer);
    if (!geometry.getAttribute('normal')) {
      geometry.computeVertexNormals();
    }
    return new THREE.Mesh(geometry);
  }
  const text = new TextDecoder().decode(buffer);
  if (format === 'obj') {
    return new OBJLoader().parse(text);
  }
  // Collada (.dae). External textures won't resolve in the webview, but the
  // geometry loads; the caller overrides materials with the URDF material.
  const collada = new ColladaLoader().parse(text, '');
  return collada.scene;
}

/**
 * Request a mesh file from the extension host and parse it into an Object3D.
 * Rejects if the host cannot find the file or parsing fails.
 */
export function loadMeshObject(filename: string): Promise<THREE.Object3D> {
  ensureListener();
  const vscode = getVsCodeApi();
  const requestId = `mesh-${Date.now()}-${counter++}`;
  return new Promise<THREE.Object3D>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pending.delete(requestId)) {
        reject(new Error(`Timed out loading mesh "${filename}".`));
      }
    }, 20000);
    pending.set(requestId, { resolve, reject, timer });
    const message: WebviewToHost = { type: 'resolveMesh', requestId, filename };
    vscode.postMessage(message);
  });
}
