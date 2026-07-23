/**
 * Message protocol between the extension host and the webview.
 */

/** Supported mesh file formats that the webview can parse. */
export type MeshFormat = 'stl' | 'obj' | 'dae';

/** Messages sent from the extension host to the webview. */
export type HostToWebview =
  | { type: 'init'; text: string; editable: boolean }
  | { type: 'documentChanged'; text: string }
  | { type: 'command'; command: HostCommand }
  | { type: 'getContentResponse'; requestId: string; text: string }
  | {
      type: 'meshData';
      requestId: string;
      ok: true;
      format: MeshFormat;
      /** Base64-encoded file contents. */
      data: string;
    }
  | { type: 'meshData'; requestId: string; ok: false; error: string };

export type HostCommand =
  'resetCamera' | 'fitCamera' | 'export' | 'exportStlRobot' | 'exportStlLinks';

/** A single STL file to be written to disk. */
export interface StlFile {
  /** Base name without extension (e.g. link name or robot name). */
  name: string;
  /** Base64-encoded binary STL contents. */
  data: string;
}

/** Messages sent from the webview to the extension host. */
export type WebviewToHost =
  | { type: 'ready' }
  | { type: 'edit'; text: string }
  | { type: 'export'; text: string }
  | { type: 'info'; message: string }
  | { type: 'error'; message: string }
  | { type: 'resolveMesh'; requestId: string; filename: string }
  | { type: 'exportStl'; scope: 'robot'; files: StlFile[] }
  | { type: 'exportStl'; scope: 'links'; files: StlFile[] };
