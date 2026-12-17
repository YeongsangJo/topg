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
import { afterFilesAttach, refreshVm, setNativePanel, showComputer, showFiles } from './actions';
import { registerNativeHeader, syncNativeHeader } from './NativePanels';

export function usePanels(register: (spec: RightPanelSpec) => () => void): void {
  useEffect(() => {
    const offPanels = [
      register({ id: 'artifact', order: 0, render: () => <ArtifactPanel /> }),
      register({ id: 'files', order: 1, render: () => <FilesPanel /> }),
      register({ id: 'computer', order: 2, render: () => <ComputerPanel /> }),
    ];
    const offNative = registerNativeHeader();
    registerHeaderAction('panelFiles', { run: () => showFiles() });
    registerHeaderAction('panelVM', { run: () => void showComputer() });

    // Header pressed and visible state follows the panel state.
    const offSync = gState.subscribe(() => {
      const s = gState.get();
      registerHeaderAction('panelFiles', { pressed: s.filesOpen });
      registerHeaderAction('panelVM', { visible: s.vmAvailable, pressed: s.vmOpen });
    });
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
      offShell.forEach(f => f());
    };
  }, [register]);
}
