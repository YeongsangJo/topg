// Installs every window.riseX global that the native shells call, or that the classic page exposed (the bridge check
// compares these names with the shell sources and with brain/topg/index.html). Import this module first (main.tsx).
import { emitShell } from './bus';

const w = window as unknown as Record<string, (...args: unknown[]) => void>;

// Voice hotkey label: the Windows shell assigns window.riseHotkey (and calls riseHotkeyChanged); read it with nativeHotkeyLabel().
let hotkeyLabel = typeof window.riseHotkey === 'string' ? window.riseHotkey : '';
Object.defineProperty(window, 'riseHotkey', { configurable: true, get: () => hotkeyLabel, set: (v: unknown) => { hotkeyLabel = String(v ?? ''); } });

w.riseKey = (k: unknown) => emitShell('riseKey', String(k));
w.riseVoiceLevel = (v: unknown) => emitShell('riseVoiceLevel', Number(v));
w.riseVoiceState = (s: unknown) => emitShell('riseVoiceState', s as 'idle' | 'listening' | 'transcribing');
w.riseDictation = (text: unknown, sendNow: unknown) => emitShell('riseDictation', { text: String(text), sendNow: !!sendNow });
w.riseVoice = (text: unknown) => emitShell('riseVoice', String(text));
w.riseEndTalk = () => emitShell('riseEndTalk', undefined);
w.riseMacPerm = (v: unknown) => emitShell('riseMacPerm', !!v);
w.riseNocaPerm = (v: unknown) => emitShell('riseNocaPerm', v as { screen: boolean; access: boolean });
w.riseBar = (on: unknown) => emitShell('riseBar', !!on);
w.riseGo = (route: unknown) => emitShell('riseGo', String(route ?? ''));
w.riseMyPhone = (number: unknown, ok: unknown = true) => emitShell('riseMyPhone', { number: String(number ?? ''), ok: ok !== false });
w.riseCodexUsage = (r: unknown) => emitShell('riseCodexUsage', r);
w.risePanel = (tab: unknown, open: unknown) => emitShell('risePanel', { tab: String(tab ?? ''), open: !!open });
w.riseHotkeyChanged = (label: unknown) => emitShell('riseHotkeyChanged', String(label));
w.riseToast = (msg: unknown) => emitShell('riseToast', String(msg));
w.riseVM = (on?: unknown) => emitShell('riseVM', on === undefined ? undefined : { on: !!on });
w.riseFiles = (on?: unknown) => emitShell('riseFiles', on === undefined ? undefined : { on: !!on });
w.riseFolderPicked = (p: unknown) => emitShell('riseFolderPicked', String(p ?? ''));
w.riseUninstall = (v: unknown) => emitShell('riseUninstall', (v ?? {}) as never);
w.risePlace = (v: unknown) => emitShell('risePlace', (v ?? {}) as never);
w.riseAttachPath = (p: unknown) => emitShell('riseAttachPath', p as { name: string; path: string });
w.riseMacVM = (step: unknown, pct: unknown) => emitShell('riseMacVM', { step: String(step ?? ''), pct: Number(pct) || 0 });
w.riseMacState = (installed: unknown, partial: unknown) => emitShell('riseMacState', { installed: !!installed, partial: !!partial });
w.riseVmPower = (v: unknown) => emitShell('riseVmPower', v as { target: string; on?: boolean; ack?: boolean; error?: string });
w.riseCookies = (v: unknown) => emitShell('riseCookies', (v ?? {}) as never);
w.riseCookiesDone = (v: unknown) => emitShell('riseCookiesDone', (v ?? {}) as never);
w.riseLogins = (v: unknown) => emitShell('riseLogins', (v ?? {}) as never);
