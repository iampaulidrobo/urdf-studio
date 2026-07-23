import * as vscode from 'vscode';
import { UrdfEditorProvider } from './UrdfEditorProvider';
import { newRobotTemplate } from './commands/newRobot';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(UrdfEditorProvider.register(context));

  context.subscriptions.push(
    vscode.commands.registerCommand('urdfStudio.newRobot', async () => {
      const doc = await vscode.workspace.openTextDocument({
        language: 'xml',
        content: newRobotTemplate('my_robot')
      });
      // Reopen the untitled doc inside the custom editor.
      await vscode.window.showTextDocument(doc);
      await vscode.commands.executeCommand('vscode.openWith', doc.uri, UrdfEditorProvider.viewType);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('urdfStudio.openUrdf', async () => {
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: { URDF: ['urdf', 'xacro'], 'All files': ['*'] }
      });
      if (!picked || picked.length === 0) {
        return;
      }
      await vscode.commands.executeCommand(
        'vscode.openWith',
        picked[0],
        UrdfEditorProvider.viewType
      );
    })
  );
}

export function deactivate(): void {
  // Nothing to clean up: disposables are handled via context.subscriptions.
}
