// The few settings the shell needs (names for greetings and the sidebar), and the language sync from classic L2049-2052:
// a browser with no language choice follows the saved setting; the saved setting follows the browser's choice.
// Loaded on connect and on focus (no timers).
import { createStore } from './store';
import { getSettings, patchSettings } from '../api/endpoints';
import type { Settings } from '../api/types';
import { LANG, saveLang } from '../i18n';
import { isLang } from '../config';

export const settings = createStore<{ data: Settings | null }>({ data: null });

export async function loadSettings(): Promise<void> {
  let st: Settings;
  try {
    st = await getSettings();
  } catch {
    return; // the brain is not up yet; the next focus tries again
  }
  settings.set({ data: st });
  let saved: string | null = null;
  try { saved = localStorage.getItem('rise-lang'); } catch { /* no storage */ }
  if (!saved && st.lang && st.lang !== LANG) {
    saveLang(isLang(st.lang) ? st.lang : 'en');
    location.reload();   // the page is drawn in the language the first time it is shown, so reload once
    return;
  }
  if (st.lang !== LANG) void patchSettings({ lang: LANG }).catch(() => undefined);
}
