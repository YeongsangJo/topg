// Mac-only tool passthrough (S6): the brain sends `mac`, `browser` and `codex` events for tool calls only the native
// app can run (screen control, the in-app browser, War Room GPT). The native app runs them and posts the result back
// with POST /api/mac-result. The web page answers with an error. Classic: macRun (index.html L2214-2218).
import { isNativeApp } from '../config';
import { postNative } from './native';
import * as ep from '../api/endpoints';

export type MacRunEvent = { type: 'mac' | 'browser' | 'codex'; id: string; args: unknown };

export function macRun(e: MacRunEvent): void {
  if (isNativeApp) {
    postNative({ kind: e.type, id: e.id, args: e.args });
    return;
  }
  void ep.macResult(e.id, 'RISE 앱(Mac·Windows)에서만 돼요.', true).catch(() => undefined);
}
