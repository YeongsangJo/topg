// New versions (brain selfupdate.py and cli_upkeep). Read at start, when the brain says something changed, and while the
// About page is open and a download runs.
import { createStore } from './store';
import * as ep from '../api/endpoints';
import type { UpdateInfo } from '../api/endpoints';
import { onLive } from './live';
import { refreshAgents, refreshModels, refreshSettings } from './resources';
import { showToast } from '../components/Toast';
import { pickf } from '../i18n';
import { BRAND } from '../config';

export const update = createStore<{ info: UpdateInfo | null }>({ info: null });
export const working = (i: UpdateInfo | null): boolean => !!i && ['checking', 'downloading', 'unpacking', 'installing'].includes(i.state);

export async function refreshUpdate(): Promise<void> {
  try { update.set({ info: await ep.getUpdate() }); } catch { /* the brain is restarting: the last state stays */ }
}

export async function startUpdates(): Promise<void> {
  onLive('models', () => { void refreshUpdate(); void refreshModels(); void refreshAgents(); void refreshSettings(); });
  await refreshUpdate();
  const i = update.get().info;
  if (i?.updatedFrom) {   // opened again after an update
    showToast(pickf('{brand}가 {v}로 업데이트됐어요', '{brand} is now {v}', { brand: BRAND, v: i.version }));
    void ep.updateAct('seen').catch(() => undefined);
  }
}
