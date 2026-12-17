// Light / dark / system (classic settings › General). Persisted as localStorage `rise-theme`; default light.
// The colours live in theme/riseTheme.ts; this only chooses the mode passed to <Theme mode>.
import { createStore } from '../state/store';
import { nativeSetTheme } from '../bridge/native';

export type ThemeMode = 'light' | 'dark' | 'system';

function readMode(): ThemeMode {
  let v: string | null = null;
  try { v = localStorage.getItem('rise-theme'); } catch { /* no storage */ }
  return v === 'dark' || v === 'system' ? v : 'light';
}

export const themeMode = createStore<{ mode: ThemeMode }>({ mode: readMode() });

export function setThemeMode(mode: ThemeMode): void {
  try { localStorage.setItem('rise-theme', mode); } catch { /* no storage */ }
  themeMode.set({ mode });
  nativeSetTheme(mode);   // the Mac/Windows app paints its browser and terminal panels in the same colours
}
