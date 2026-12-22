// Registers the right-hand panels and their header buttons once, wires the shell globals (riseFiles, riseVM, riseAttachPath,
// risePanel) and asks /api/vm on load. Called from RightPanels (the slot). No timers: /api/vm is asked again when the panel opens.
import { useEffect } from 'react';
import { onShell } from '../bridge/bus';
import { registerHeaderAction } from '../shell/headerActions';
import type { RightPanelSpec } from './RightPanels';
import { FilesPanel } from './FilesPanel';
import { ComputerPanel } from './ComputerPanel';
import { ArtifactPanel } from './ArtifactPanel';
import { gState } from './state';
import { WorkPanel } from './WorkPanel';
import { work, refreshWork } from '../state/work';
import { chats, chatOf } from '../state/chats';
import { afterFilesAttach, refreshVm, setNativePanel, showComputer, showFiles, showWork } from './actions';
import { registerNativeHeader, syncNativeHeader } from './NativePanels';

export function usePanels(register: (spec: RightPanelSpec) => () => void): void {
  useEffect(() => {
    const offPanels = [
      register({ id: 'artifact', order: 0, render: () => <ArtifactPanel /> }),
      register({ id: 'work', order: 0, render: () => <WorkPanel /> }),
      register({ id: 'files', order: 1, render: () => <FilesPanel /> }),
      register({ id: 'computer', order: 2, render: () => <ComputerPanel /> }),
    ];
    const offNative = registerNativeHeader();
    registerHeaderAction('panelFiles', { run: () => showFiles() });
    registerHeaderAction('panelVM', { run: () => void showComputer() });
    registerHeaderAction('work', { run: () => showWork() });

    // Header pressed and visible state follows the panel state.
    const offSync = gState.subscribe(() => {
      const s = gState.get();
      registerHeaderAction('panelFiles', { pressed: s.filesOpen });
      registerHeaderAction('panelVM', { visible: s.vmAvailable, pressed: s.vmOpen });
    });
    // Work: only in a coding chat. The list is read again when a turn there ends (the chip shows the count with the panel closed).
    let was = { id: '', code: false, running: false, folder: '' };
    const syncWork = () => {
      const m = chats.get(), c = chatOf(m, m.current);
      const now = { id: m.current, code: c.kind === 'code', running: c.running, folder: c.folder ?? '' };
      registerWork(now.code);
      if (now.id !== was.id || now.folder !== was.folder || (was.running && !now.running)) void refreshWork();
      if (!now.code && work.get().open) work.set({ open: false });
      was = now;
    };
    let last = '';
    const registerWork = (code: boolean) => { const k = `${code}|${work.get().open}`; if (k !== last) { last = k; registerHeaderAction('work', { visible: code, pressed: work.get().open }); } };
    const offWork = [chats.subscribe(syncWork), work.subscribe(() => registerWork(chatOf(chats.get(), chats.get().current).kind === 'code'))];
    syncWork();
    syncNativeHeader();

    const offShell = [
      onShell('riseFiles', p => showFiles(p?.on)),          // no payload: toggle
      onShell('riseVM', p => void showComputer(p?.on)),     // no payload: toggle
      onShell('riseAttachPath', () => afterFilesAttach()),   // the path itself is added by the composer (B)
      onShell('risePanel', p => setNativePanel(p.tab, p.open), true),   // opening one closes Files and Computer; replay: the app may report before this mounts
    ];

    void refreshVm();

    return () => {
      offPanels.forEach(f => f());
      offNative();
      offSync();
      offWork.forEach(f => f());
      offShell.forEach(f => f());
    };
  }, [register]);
}
