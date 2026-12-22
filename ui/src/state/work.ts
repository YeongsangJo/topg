// The coding chat's work folder (brain work.py): files changed since the chat began, git state, undo, commit, push.
// Loaded when the panel or the chip shows, after a turn ends and after each action. No timer.
import { createStore } from './store';
import { chats, chatOf } from './chats';
import * as ep from '../api/endpoints';
import { ApiError } from '../api/client';
import { showToast } from '../components/Toast';
import { t } from '../i18n';

export interface WorkFile { path: string; status: 'A' | 'M' | 'D'; add?: number; del?: number; bin?: boolean }
export interface WorkGit { root: string; branch: string; remote: string; web: string; ahead: number; behind: number; upstream: boolean; files: WorkFile[] }
export interface Work { folder: string; changes: WorkFile[]; git: WorkGit | null; why: string; gitWhy: string; base: string }

export const work = createStore<{ open: boolean; id: string; data: Work | null; loading: boolean }>({ open: false, id: '', data: null, loading: false });

let seq = 0;
export async function refreshWork(): Promise<void> {
  const id = chats.get().current;
  const c = chatOf(chats.get(), id);
  if (c.kind !== 'code' || !c.folder) { seq++; work.set({ id, data: null, loading: false }); return; }
  const n = ++seq;
  work.set(s => ({ id, loading: true, ...(s.id === id ? {} : { data: null }) }));
  try {
    const d = await ep.getWork(id) as Work;
    if (n === seq) work.set({ data: d, loading: false });
  } catch {
    if (n === seq) work.set({ loading: false });
  }
}

export const reason = (e: unknown): string => t(e instanceof ApiError || e instanceof Error ? e.message : String(e));

// Runs one action and reloads the panel. Resolves to the brain's answer, or null when it failed (the reason was shown).
export async function workAct<T>(act: string, body: Record<string, unknown> = {}, quiet?: (why: string) => boolean): Promise<T | null> {
  const id = chats.get().current;
  try {
    return await ep.workAct(id, act, body) as T;
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    if (!quiet?.(raw)) showToast(reason(e));
    return null;
  } finally {
    if (act !== 'preview') void refreshWork();
  }
}
