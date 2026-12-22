// Page -> native shell. Every message the page may send is in PageMessage below (the bridge check fails on any other kind).
// Mac app: window.webkit.messageHandlers.rise.postMessage(obj). Windows app: the same name, shimmed onto WebView2.
// Outside the native apps nothing is sent (postNative returns false).

import type { Lang } from '../config';

export type VoiceAction = 'start' | 'done' | 'cancel';

export type PageMessage =
  | { kind: 'speak'; text: string }
  | { kind: 'notify'; title: string; body: string }
  | { kind: 'keepAwake'; on: boolean }   // prevent system sleep while an answer runs (setting keepAwake)
  | { kind: 'mac' | 'browser' | 'codex'; id: string; args: unknown }   // result comes back via POST /api/mac-result
  | { kind: 'obsidian'; path: string }
  | { kind: 'lang'; value: Lang }
  | { kind: 'theme'; value: 'light' | 'dark' | 'system' }
  | { kind: 'hotkey'; index: number }
  | { kind: 'macPerm'; action: 'open' | 'check' }
  | { kind: 'myPhone' }
  | { kind: 'call'; text: string }
  | { kind: 'panel'; tab: 'browser' | 'terminal'; cwd?: string; url?: string }   // cwd: a terminal in that folder; url: a preview of this computer's address
  | { kind: 'remount' }
  | { kind: 'pickFolder' }   // the native folder picker (Finder / File Explorer, can make a new folder); answer: riseFolderPicked      // reconnect the brain so a picked project folder can be changed (Mac and Windows apps)
  | { kind: 'panelClose' }   // close the Mac app's browser/terminal panel if it is open
  | { kind: 'place'; action: 'status' | 'home' | 'vault' }   // onboarding: where the app folder and the Obsidian vault live; change one (folder picker, move, restart); answer: risePlace
  | { kind: 'uninstall'; action: 'status' | 'run'; data?: boolean }   // Settings > Data: delete the app (data: also the TOP G folder); answer: riseUninstall
  | { kind: 'voice'; action: VoiceAction }
  | { kind: 'macvm' }
  | { kind: 'reveal'; path: string }
  | { kind: 'vm'; target: 'linux' | 'mac'; action: 'start' | 'stop' | 'cancel' | 'delete' | 'reinstall' | 'status' }   // an agent computer: on, off, cancel a Mac VM download or install, delete the Mac VM
  | { kind: 'logins'; action: 'list' | 'copy' | 'delete' | 'unblock'; host?: string; user?: string }   // saved passwords (names only come back)
  | { kind: 'cookies'; action: 'list' | 'import' | 'settings'; browser?: string; profile?: string; hosts?: string[]; targets?: string[] };   // import logins from the user's Chrome   // open a folder in Finder / File Explorer (Settings > Data, storage locations)   // Mac app: install (first time) and start the macOS VM; progress comes back via riseMacVM

export function postNative(message: PageMessage): boolean {
  const handler = window.webkit?.messageHandlers?.rise;
  if (!handler) return false;
  handler.postMessage(message);
  return true;
}

// Typed helpers. Screens call these, not postNative, so each message has one place to change.
export const nativeSpeak = (text: string) => postNative({ kind: 'speak', text });
export const nativeNotify = (title: string, body: string) => postNative({ kind: 'notify', title, body });
export const nativeKeepAwake = (on: boolean) => postNative({ kind: 'keepAwake', on });
export const nativeOpenObsidian = (path: string) => postNative({ kind: 'obsidian', path });
export const nativeSetLang = (value: Lang) => postNative({ kind: 'lang', value });
export const nativeSetTheme = (value: 'light' | 'dark' | 'system') => postNative({ kind: 'theme', value });
export const nativeSetHotkey = (index: number) => postNative({ kind: 'hotkey', index });
export const nativeMacPerm = (action: 'open' | 'check') => postNative({ kind: 'macPerm', action });
export const nativeAskMyPhone = () => postNative({ kind: 'myPhone' });
export const nativeCall = (text: string) => postNative({ kind: 'call', text });
export const nativePanel = (tab: 'browser' | 'terminal') => postNative({ kind: 'panel', tab });
export const nativePanelAt = (cwd: string) => postNative({ kind: 'panel', tab: 'terminal', cwd });
export const nativePreview = (url: string) => postNative({ kind: 'panel', tab: 'browser', url });
export const nativePanelClose = () => postNative({ kind: 'panelClose' });
export const nativeRemount = () => postNative({ kind: 'remount' });
export const nativePickFolder = () => postNative({ kind: 'pickFolder' });
export const nativePlace = (action: 'status' | 'home' | 'vault') => postNative({ kind: 'place', action });
export const nativeUninstall = (action: 'status' | 'run', data = false) => postNative({ kind: 'uninstall', action, data });
export const nativeMacVM = () => postNative({ kind: 'macvm' });
export const nativeVmPower = (target: 'linux' | 'mac', action: 'start' | 'stop' | 'cancel' | 'delete' | 'reinstall' | 'status') => postNative({ kind: 'vm', target, action });
export const nativeReveal = (path: string) => postNative({ kind: 'reveal', path });
export const nativeVoice = (action: VoiceAction) => postNative({ kind: 'voice', action });

// Current voice hotkey label (window.riseHotkey, set by the Windows shell and by riseHotkeyChanged).
export function nativeHotkeyLabel(): string {
  return window.riseHotkey ?? '';
}

// Hotkey list the shell provides (Windows and Mac set window.riseHotkeys before the page runs). Empty outside the apps.
export function nativeHotkeys(): string[] {
  return Array.isArray(window.riseHotkeys) ? window.riseHotkeys : [];
}
