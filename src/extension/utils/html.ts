import * as vscode from 'vscode';
import * as fs from 'fs';

function getNonce(): string {
  let text = '';
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

/**
 * Reads the Vite-built index.html and rewrites asset references to
 * webview-safe URIs, injecting a CSP with a per-load nonce.
 */
export function getWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const webviewDist = vscode.Uri.joinPath(extensionUri, 'dist', 'webview');
  const indexPath = vscode.Uri.joinPath(webviewDist, 'index.html');

  let html = fs.readFileSync(indexPath.fsPath, 'utf8');
  const nonce = getNonce();

  // `crossorigin` on module scripts can break loading from the webview origin.
  html = html.replace(/\s+crossorigin/g, '');

  // Rewrite root-relative asset references (/assets/...) to webview URIs.
  html = html.replace(/(src|href)="(\/?assets\/[^"]+)"/g, (_m, attr, path) => {
    const clean = path.replace(/^\//, '');
    const uri = webview.asWebviewUri(vscode.Uri.joinPath(webviewDist, clean));
    return `${attr}="${uri}"`;
  });

  // Add nonce to every script tag.
  html = html.replace(/<script /g, `<script nonce="${nonce}" `);

  const csp = [
    `default-src 'none'`,
    `img-src ${webview.cspSource} data: blob:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `font-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
    `connect-src ${webview.cspSource}`
  ].join('; ');

  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${csp}">`;
  html = html.replace('</head>', `${cspTag}</head>`);

  return html;
}
