// Native browser and terminal buttons (PARITY G9). The Mac app draws these panels; the web only posts the request and shows
// the active state that risePanel(tab, open) reports. Hidden on the web and on Windows (headerActions defaults).
import { registerHeaderAction } from '../shell/headerActions';
import { gState } from './state';
import { openNativePanel } from './actions';

// Header buttons: click posts {kind: 'panel', tab}; pressed follows the Mac app's state.
export function registerNativeHeader(): () => void {
  registerHeaderAction('panelBrowser', { run: () => openNativePanel('browser') });
  registerHeaderAction('panelTerminal', { run: () => openNativePanel('terminal') });
  return gState.subscribe(() => syncNativeHeader());
}

export function syncNativeHeader(): void {
  const { native } = gState.get();
  registerHeaderAction('panelBrowser', { pressed: native.open && native.tab === 'browser' });
  registerHeaderAction('panelTerminal', { pressed: native.open && native.tab === 'terminal' });
}
