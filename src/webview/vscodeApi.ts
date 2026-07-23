import { WebviewToHost } from '../shared/messages';

interface VsCodeApi {
  postMessage(message: WebviewToHost): void;
  getState<T>(): T | undefined;
  setState<T>(state: T): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

let api: VsCodeApi | undefined;

/** Returns the (singleton) VS Code webview API, mocking it outside VS Code. */
export function getVsCodeApi(): VsCodeApi {
  if (api) {
    return api;
  }
  if (typeof acquireVsCodeApi === 'function') {
    api = acquireVsCodeApi();
  } else {
    // Fallback for running the webview in a plain browser during development.
    api = {
      postMessage: (message) => console.log('[postMessage]', message),
      getState: () => undefined,
      setState: () => undefined
    };
  }
  return api;
}
