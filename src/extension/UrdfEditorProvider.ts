import * as vscode from 'vscode';
import { getWebviewHtml } from './utils/html';
import { clearMeshCache, resolveMesh } from './utils/meshResolver';
import { HostCommand, HostToWebview, StlFile, WebviewToHost } from '../shared/messages';

/**
 * Provides the custom editor for `.urdf` files. Owns the webview lifecycle and
 * keeps the underlying text document synchronized with the visual editor.
 */
export class UrdfEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'urdfStudio.editor';

  private readonly panels = new Set<vscode.WebviewPanel>();

  constructor(private readonly context: vscode.ExtensionContext) {}

  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    const provider = new UrdfEditorProvider(context);
    const registration = vscode.window.registerCustomEditorProvider(
      UrdfEditorProvider.viewType,
      provider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false
      }
    );
    context.subscriptions.push(
      vscode.commands.registerCommand('urdfStudio.resetCamera', () =>
        provider.postCommandToActive('resetCamera')
      ),
      vscode.commands.registerCommand('urdfStudio.export', () =>
        provider.postCommandToActive('export')
      ),
      vscode.commands.registerCommand('urdfStudio.exportStlRobot', () =>
        provider.postCommandToActive('exportStlRobot')
      ),
      vscode.commands.registerCommand('urdfStudio.exportStlLinks', () =>
        provider.postCommandToActive('exportStlLinks')
      ),
      vscode.commands.registerCommand('urdfStudio.save', () =>
        vscode.commands.executeCommand('workbench.action.files.save')
      )
    );
    return registration;
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    this.panels.add(webviewPanel);

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview')]
    };
    webviewPanel.webview.html = getWebviewHtml(webviewPanel.webview, this.context.extensionUri);

    const post = (message: HostToWebview) => webviewPanel.webview.postMessage(message);

    // Push document changes originating outside the webview (e.g. text edits).
    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) {
        post({ type: 'documentChanged', text: e.document.getText() });
      }
    });

    webviewPanel.onDidDispose(() => {
      changeSub.dispose();
      this.panels.delete(webviewPanel);
    });

    webviewPanel.webview.onDidReceiveMessage(async (message: WebviewToHost) => {
      switch (message.type) {
        case 'ready':
          post({
            type: 'init',
            text: document.getText(),
            editable: true
          });
          break;
        case 'edit':
          await this.applyEdit(document, message.text);
          break;
        case 'export':
          await this.exportUrdf(message.text, document);
          break;
        case 'info':
          vscode.window.showInformationMessage(message.message);
          break;
        case 'error':
          vscode.window.showErrorMessage(message.message);
          break;
        case 'exportStl':
          await this.exportStl(message.scope, message.files, document);
          break;
        case 'resolveMesh':
          try {
            const mesh = await resolveMesh(message.filename, document.uri);
            post({
              type: 'meshData',
              requestId: message.requestId,
              ok: true,
              format: mesh.format,
              data: mesh.base64
            });
          } catch (err) {
            post({
              type: 'meshData',
              requestId: message.requestId,
              ok: false,
              error: err instanceof Error ? err.message : String(err)
            });
          }
          break;
      }
    });

    // Newly added/removed mesh packages should be picked up on next request.
    const watcher = vscode.workspace.createFileSystemWatcher('**/package.xml');
    watcher.onDidCreate(() => clearMeshCache());
    watcher.onDidDelete(() => clearMeshCache());
    webviewPanel.onDidDispose(() => watcher.dispose());
  }

  private postCommandToActive(command: HostCommand): void {
    for (const panel of this.panels) {
      if (panel.active) {
        panel.webview.postMessage({ type: 'command', command } as HostToWebview);
      }
    }
  }

  private async applyEdit(document: vscode.TextDocument, text: string): Promise<void> {
    if (document.getText() === text) {
      return;
    }
    const edit = new vscode.WorkspaceEdit();
    const fullRange = new vscode.Range(
      document.positionAt(0),
      document.positionAt(document.getText().length)
    );
    edit.replace(document.uri, fullRange, text);
    await vscode.workspace.applyEdit(edit);
  }

  private async exportUrdf(text: string, document: vscode.TextDocument): Promise<void> {
    const target = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(document.uri.fsPath.replace(/\.(urdf|xacro)$/i, '') + '.urdf'),
      filters: { URDF: ['urdf'], 'All files': ['*'] }
    });
    if (!target) {
      return;
    }
    await vscode.workspace.fs.writeFile(target, Buffer.from(text, 'utf8'));
    vscode.window.showInformationMessage(`Exported URDF to ${target.fsPath}`);
  }

  private async exportStl(
    scope: 'robot' | 'links',
    files: StlFile[],
    document: vscode.TextDocument
  ): Promise<void> {
    if (files.length === 0) {
      return;
    }
    const baseDir = vscode.Uri.file(document.uri.fsPath.replace(/[^/\\]+$/, '') || '.');

    if (scope === 'robot') {
      const file = files[0];
      const target = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.joinPath(baseDir, `${file.name}.stl`),
        filters: { 'STL mesh': ['stl'], 'All files': ['*'] }
      });
      if (!target) {
        return;
      }
      await vscode.workspace.fs.writeFile(target, Buffer.from(file.data, 'base64'));
      vscode.window.showInformationMessage(`Exported STL to ${target.fsPath}`);
      return;
    }

    // Per-link: pick a destination folder and write one file per link.
    const picked = await vscode.window.showOpenDialog({
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      defaultUri: baseDir,
      openLabel: 'Export STL files here'
    });
    if (!picked || picked.length === 0) {
      return;
    }
    const dir = picked[0];
    for (const file of files) {
      const target = vscode.Uri.joinPath(dir, `${file.name}.stl`);
      await vscode.workspace.fs.writeFile(target, Buffer.from(file.data, 'base64'));
    }
    vscode.window.showInformationMessage(
      `Exported ${files.length} STL file${files.length === 1 ? '' : 's'} to ${dir.fsPath}`
    );
  }
}
