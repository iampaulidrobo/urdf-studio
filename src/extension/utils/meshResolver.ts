import * as vscode from 'vscode';
import * as path from 'path';
import { MeshFormat } from '../../shared/messages';

export interface ResolvedMesh {
  format: MeshFormat;
  /** Base64-encoded file contents. */
  base64: string;
  /** Absolute path the mesh was loaded from (for diagnostics). */
  path: string;
}

function formatFor(p: string): MeshFormat | null {
  switch (path.extname(p).toLowerCase()) {
    case '.stl':
      return 'stl';
    case '.obj':
      return 'obj';
    case '.dae':
      return 'dae';
    default:
      return null;
  }
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return stat.type === vscode.FileType.File;
  } catch {
    return false;
  }
}

// Cache of ROS package name -> directory, discovered from package.xml files in
// the workspace. Refreshed lazily and cleared when documents change on disk.
let packageCache: Map<string, string> | null = null;

async function packageMap(): Promise<Map<string, string>> {
  if (packageCache) {
    return packageCache;
  }
  const map = new Map<string, string>();
  try {
    const files = await vscode.workspace.findFiles('**/package.xml', '**/node_modules/**', 500);
    for (const file of files) {
      try {
        const bytes = await vscode.workspace.fs.readFile(file);
        const text = Buffer.from(bytes).toString('utf8');
        const match = text.match(/<name>\s*([^<\s]+)\s*<\/name>/);
        if (match) {
          map.set(match[1], path.dirname(file.fsPath));
        }
      } catch {
        // Ignore unreadable package.xml files.
      }
    }
  } catch {
    // No workspace or search failed; fall back to relative resolution only.
  }
  packageCache = map;
  return map;
}

/** Invalidate the discovered package map (e.g. when files change on disk). */
export function clearMeshCache(): void {
  packageCache = null;
}

/**
 * Build an ordered list of candidate absolute paths for a URDF mesh reference.
 * Handles `package://pkg/rel`, `file://abs`, absolute paths, and paths relative
 * to the URDF document — all without requiring a ROS installation.
 */
async function candidatePaths(filename: string, documentUri: vscode.Uri): Promise<string[]> {
  const docDir = path.dirname(documentUri.fsPath);
  const folders = vscode.workspace.workspaceFolders ?? [];
  const out: string[] = [];

  if (filename.startsWith('package://')) {
    const rest = filename.slice('package://'.length);
    const slash = rest.indexOf('/');
    const pkg = slash >= 0 ? rest.slice(0, slash) : rest;
    const rel = slash >= 0 ? rest.slice(slash + 1) : '';

    const pkgDir = (await packageMap()).get(pkg);
    if (pkgDir) {
      out.push(path.join(pkgDir, rel));
    }
    // Common layouts when the package can't be found via package.xml.
    out.push(path.join(docDir, rel));
    out.push(path.join(docDir, '..', rel));
    out.push(path.join(docDir, pkg, rel));
    out.push(path.join(docDir, '..', pkg, rel));
    for (const folder of folders) {
      out.push(path.join(folder.uri.fsPath, pkg, rel));
      out.push(path.join(folder.uri.fsPath, rel));
    }
  } else if (filename.startsWith('file://')) {
    out.push(vscode.Uri.parse(filename).fsPath);
  } else if (path.isAbsolute(filename)) {
    out.push(filename);
  } else {
    out.push(path.join(docDir, filename));
    for (const folder of folders) {
      out.push(path.join(folder.uri.fsPath, filename));
    }
  }

  // De-duplicate while preserving order.
  return [...new Set(out.map((p) => path.normalize(p)))];
}

/**
 * Resolve a URDF mesh reference to file bytes. Throws with a descriptive
 * message (including tried locations) when the mesh cannot be found.
 */
export async function resolveMesh(
  filename: string,
  documentUri: vscode.Uri
): Promise<ResolvedMesh> {
  const format = formatFor(filename);
  if (!format) {
    throw new Error(
      `Unsupported mesh format "${path.extname(filename) || filename}" (supported: .stl, .obj, .dae).`
    );
  }

  const candidates = await candidatePaths(filename, documentUri);
  for (const candidate of candidates) {
    const uri = vscode.Uri.file(candidate);
    if (await exists(uri)) {
      const bytes = await vscode.workspace.fs.readFile(uri);
      return {
        format,
        base64: Buffer.from(bytes).toString('base64'),
        path: candidate
      };
    }
  }

  throw new Error(`Mesh not found: "${filename}". Tried:\n  ${candidates.join('\n  ')}`);
}
