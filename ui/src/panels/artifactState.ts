// Side panel for an artifact (answer viewer). It shares the right-hand slot with Files and Computer: opening one closes the other.
import { createStore } from '../state/store';
import { gState } from './state';
import { isWinApp } from '../config';
import { nativePanelClose } from '../bridge/native';

export const artifactUi = createStore({ open: false, key: '', msg: -1 });   // msg: the answer shown (-1 = newest)

// The agent's Share folder has two names: /home/agent/Share/… on the computer and the brain's own path. Same file, one key.
export function pathKey(p: string): string {
  if (p.startsWith('/home/agent/Share/')) return 'share:' + p.slice('/home/agent/Share/'.length);
  const i = p.indexOf('/share/');
  return i >= 0 ? 'share:' + p.slice(i + 7) : p;
}

// Keys: a file path (normalised by pathKey) or 'code:<hash>'. Media.tsx and Markdown.tsx pass the raw path or code key.
export function openArtifact(key: string): void {
  artifactUi.set({ open: true, key: key.startsWith('code:') ? key : pathKey(key), msg: -1 });
  gState.set({ filesOpen: false, vmOpen: false });
  if (!isWinApp) nativePanelClose();   // one right-hand panel at a time: the Mac app's own browser/terminal panel closes too
}

export function closeArtifact(): void {
  artifactUi.set({ open: false });
}
