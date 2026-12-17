// Projects list (PARITY-free, Claude-style Projects). Loaded when the projects page opens and after each change. No timers.
import { createStore } from './store';
import { listProjects } from '../api/endpoints';
import type { ProjectListItem } from '../api/types';

export const projectList = createStore<{ list: ProjectListItem[]; loaded: boolean }>({ list: [], loaded: false });

export async function refreshProjects(): Promise<void> {
  try {
    projectList.set({ list: await listProjects(), loaded: true });
  } catch {
    projectList.set({ loaded: true });
  }
}
