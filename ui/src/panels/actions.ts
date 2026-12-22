// Panel actions (WP G). Exported for other packages: showFiles, showComputer, takeOver, setVmOs, openNativePanel.
// Each is a toggle when called without an argument, as the shell's riseFiles() and riseVM() are.
import { getVm, setVmControl } from '../api/endpoints';
import type { VmInfo } from '../api/types';
import { showToast } from '../components/Toast';
import { nativePanel, nativePanelClose } from '../bridge/native';
import { t } from '../i18n';
import { gState, type VmOs } from './state';
import { work } from '../state/work';

// Back to the composer when a panel closes (classic q.focus()).
function focusComposer(): void {
  document.querySelector<HTMLTextAreaElement>('form textarea')?.focus();
}

const NARROW = '(max-width: 900px)';   // BP_FULL_PANELS (theme/breakpoints.ts)

// The coding chat's work panel. Opening it closes the others.
export function showWork(on?: boolean): void {
  const open = on ?? !work.get().open;
  if (open) { closeNative(); gState.set({ filesOpen: false, vmOpen: false }); }
  work.set({ open });
  if (!open) focusComposer();
}

// folder: open there (a coding chat's project), else where Files was.
export function showFiles(on?: boolean, folder?: string): void {
  const open = on ?? !gState.get().filesOpen;
  if (!open) {
    gState.set({ filesOpen: false });
    focusComposer();
    return;
  }
  closeNative();
  work.set({ open: false });
  gState.set({ filesOpen: true, filesStarted: true, vmOpen: false, filesAt: folder ? { path: folder } : gState.get().filesAt });   // Files and Computer open one at a time
}

// Reads /api/vm. On failure the last known state stays (classic keeps the button hidden on a failed first read).
export async function refreshVm(): Promise<void> {
  let d: VmInfo;
  try {
    d = await getVm();
  } catch {
    return;
  }
  const mac = d.mac.available && d.mac.view ? d.mac.view : '';
  gState.set({ vmAvailable: !!d.available, vmLinux: d.linux !== false, vmLinuxOn: d.on !== false, vmUser: !!d.user, vmView: d.view ?? '', vmMac: mac, vmMacAvail: !!d.mac?.available });
}

export async function showComputer(on?: boolean): Promise<void> {
  const open = on ?? !gState.get().vmOpen;
  if (!open) {
    gState.set({ vmOpen: false });
    focusComposer();
    return;
  }
  closeNative();
  work.set({ open: false });
  gState.set({ vmOpen: true, vmStarted: true, filesOpen: false });
  await refreshVm();
  if (!gState.get().vmAvailable) gState.set({ vmOpen: false });
}

// Hand the computer to the user (on = true, shield off) or back to the agent (on = false). Opens the panel first when
// taking over, so the caller can use it for site logins (plugins page).
export async function takeOver(on: boolean): Promise<void> {
  if (on && !gState.get().vmOpen) await showComputer(true);
  let r: { user: boolean };
  try {
    r = await setVmControl(on);
  } catch {
    showToast(t('오류'));
    return;
  }
  gState.set({ vmUser: !!r.user });
  if (r.user) document.getElementById('rise-vm-frame')?.focus();
}

export function setVmOs(os: VmOs): void {
  try { localStorage.setItem('rise-vm-target', os); } catch { /* no storage */ }
  gState.set({ vmOs: os });
}

// After "Add to chat" in Files (riseAttachPath). The composer's attachment list (chat/composer/attachments.ts) adds the path;
// here: close Files on narrow screens and focus the composer (classic L2437-2441).
export function afterFilesAttach(): void {
  if (matchMedia(NARROW).matches) showFiles(false);
  focusComposer();
}

// Native browser and terminal (Mac app only). The Mac app toggles its own panel and reports back with risePanel.
export function openNativePanel(tab: 'browser' | 'terminal'): void {
  nativePanel(tab);
}

export function setNativePanel(tab: string, open: boolean): void {
  gState.set({ native: { tab, open }, ...(open ? { vmOpen: false, filesOpen: false } : {}) });
  if (open) work.set({ open: false });
}

// One side panel at a time, web (Files, Computer) or the Mac app's (browser, terminal): two at once leave the chat too narrow,
// and under 900 px a web panel then covers the chat. The Mac app closes its panel if one is open
// (asked every time: the page may not know, e.g. right after a reload). The Windows app has no such panels.
function closeNative(): void {
  nativePanelClose();
}
