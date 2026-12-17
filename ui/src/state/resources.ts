// Shared read-only resources (PARITY 1.7, S1): plugins, brains, models, agents, chats, settings.
// Each hook loads on first use and returns a refresh() to call on demand (a click, a send, a connect).
// Nothing here refreshes on a timer. Consumers never fetch these lists privately.
import { useEffect } from 'react';
import { createStore, type Store } from './store';
import * as ep from '../api/endpoints';
import { chats, refreshList } from './chats';
import { loadSettings, settings } from './settings';
import type { ChatListItem, Settings } from '../api/types';

export interface Resource<T> {
  data: T;
  loaded: boolean;   // fetched at least once without error
  loading: boolean;
  error?: string;    // last failure; data keeps the previous value
}

function makeResource<T>(initial: T, fetcher: () => Promise<T>) {
  const store: Store<Resource<T>> = createStore<Resource<T>>({ data: initial, loaded: false, loading: false });
  let inFlight: Promise<void> | null = null;
  let next: Promise<void> | null = null;
  const refresh = (): Promise<void> => {
    // One request at a time. A call made while one runs asks again once it ends (several such calls share that one):
    // joining the running request would hand back an answer from before, say, a login that just finished.
    if (inFlight) return (next ??= inFlight.then(() => { next = null; return refresh(); }));
    store.set({ loading: true });
    inFlight = fetcher()
      .then(data => store.set({ data, loaded: true, loading: false, error: undefined }))
      .catch(e => store.set({ loading: false, error: e instanceof Error ? e.message : String(e) }))
      .finally(() => { inFlight = null; });
    return inFlight;
  };
  // Loads when a screen first asks for it. Selectors read primitives or existing references only (state/store.ts).
  const use = () => {
    const data = store.useStore(s => s.data);
    const loaded = store.useStore(s => s.loaded);
    const loading = store.useStore(s => s.loading);
    const error = store.useStore(s => s.error);
    useEffect(() => { if (!store.get().loaded && !store.get().loading) void refresh(); }, []);
    return { data, loaded, loading, error, refresh };
  };
  return { refresh, use };
}

// ---- plugins (classic `plugins`, L1315). Shape: owner WP D types it in api/types.ts. ----
const plugins = makeResource<unknown[]>([], () => ep.listPlugins());
export const refreshPlugins = plugins.refresh;
export const usePlugins = plugins.use;

// ---- brains (classic L1882-1883) ----
const brains = makeResource<Array<{ id: string; name: string; loggedIn: boolean; [k: string]: unknown }>>([], () => ep.getBrains());
export const refreshBrains = brains.refresh;
// The user finished Google's account check for Gemini: ask the brain to try Gemini again, then redraw.
export async function recheckGemini(): Promise<void> {
  await ep.getBrains('gemini').catch(() => undefined);
  await brains.refresh();
}
export const useBrains = brains.use;

// ---- models (classic L1249-1250) ----
let freshModels = false;   // true once after a brain login: the brain asks the CLIs again for this account's list
const models = makeResource<Awaited<ReturnType<typeof ep.getModels>>>({}, () => ep.getModels(freshModels));
export const refreshModels = (fresh = false): Promise<void> => {
  freshModels = fresh;
  return models.refresh().finally(() => { freshModels = false; });
};
export const useModels = models.use;

// ---- agents (classic L1186) ----
const agents = makeResource<Awaited<ReturnType<typeof ep.getAgents>>>([], () => ep.getAgents());
export const refreshAgents = agents.refresh;
export const useAgents = agents.use;

// ---- chats: the sidebar list (state/chats.ts owns the data; these are the shared names) ----
export const refreshChats = (): Promise<void> => refreshList();
export function useChats(): { list: ChatListItem[]; loaded: boolean; refresh: () => Promise<void> } {
  const list = chats.useStore(s => s.list);
  const loaded = chats.useStore(s => s.listLoaded);
  useEffect(() => { if (!chats.get().listLoaded) void refreshList(); }, []);
  return { list, loaded, refresh: refreshChats };
}

// ---- settings (state/settings.ts owns the data and the language sync) ----
export const refreshSettings = (): Promise<void> => loadSettings();
export function useSettings(): { data: Settings | null; refresh: () => Promise<void> } {
  const data = settings.useStore(s => s.data);
  useEffect(() => { if (!settings.get().data) void loadSettings(); }, []);
  return { data, refresh: refreshSettings };
}

// After a brain login (settings and onboarding): which brains are connected, the models and effort levels this account
// has, and the defaults that follow from them, in that order (the brain picks defaults from connected brains).
export async function refreshAfterLogin(): Promise<void> {
  await ep.getBrains('fresh').catch(() => undefined);   // the brain reuses its last answer for 20 s; right after a login, look again
  await refreshBrains();
  await Promise.all([refreshModels(true), refreshAgents()]);
  await refreshSettings();
}
