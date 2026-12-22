// Sidebar order, shared by the list (Sidebar.tsx) and the previous / next chat keys (shortcuts.ts).
// War Rooms first, then Today and Past (classic groupOf L1028-1033: 오늘 / 이전, nothing finer). A chat that is open but
// not saved yet (it has messages, the brain has no row) is listed at the top (classic L1034-1044).
import type { ChatListItem, ChatMessage } from '../api/types';

// Fixed groups use their English key (t() translates it); a project group's key is "p:<id>" and its label the project name.
export type GroupKey = string;

export interface SideGroup {
  key: GroupKey;
  label: string;
  fixed: boolean;   // a fixed group's label goes through t()
  items: ChatListItem[];
  origin?: string;  // chats imported from another AI (claude | codex | gemini | antigravity): a folder that starts closed
}

const ORIGINS: Record<string, string> = { claude: 'Claude Chat', codex: 'Codex Chat', gemini: 'Gemini Chat', antigravity: 'Antigravity Chat' };

export function sidebarGroups(
  list: ChatListItem[],
  current: string,
  first: ChatMessage | undefined,
  now: Date = new Date(),
): SideGroup[] {
  const rows = [...list];
  if (first && !rows.some(r => r.id === current)) {
    const title = first.content.split('\n')[0].slice(0, 40);
    rows.unshift({ id: current, title, updated: Date.now() / 1000, running: false, pending: 0, kind: 'chat' });
  }

  // War Rooms, Council, Coding, one group per project (like Claude and Codex), then Today and Past.
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  const head: Record<string, ChatListItem[]> = { 'War Rooms': [], Council: [], Coding: [] };
  const tail: Record<string, ChatListItem[]> = { Today: [], Past: [] };
  const projects = new Map<string, SideGroup>();
  const from: Record<string, ChatListItem[]> = { claude: [], codex: [], gemini: [], antigravity: [] };
  for (const it of rows) {
    if (it.origin && from[it.origin]) from[it.origin].push(it);   // until it is continued here
    else if (it.project) {
      const k = `p:${it.project}`;
      if (!projects.has(k)) projects.set(k, { key: k, label: it.projectName || it.project, fixed: false, items: [] });
      projects.get(k)!.items.push(it);
    } else if (it.kind === 'war') head['War Rooms'].push(it);
    else if (it.kind === 'council') head.Council.push(it);
    else if (it.kind === 'code') head.Coding.push(it);
    else if (it.updated >= start) tail.Today.push(it);
    else tail.Past.push(it);
  }
  const fixed = (g: Record<string, ChatListItem[]>) =>
    Object.keys(g).filter(k => g[k].length > 0).map(k => ({ key: k, label: k, fixed: true, items: g[k] }));
  // Pinned chats (Codex "Pin chat") sit above everything, taken out of their usual group.
  const pinned = rows.filter(r => r.pinned);
  const strip = (g: SideGroup): SideGroup => ({ ...g, items: g.items.filter(r => !r.pinned) });
  const imported = Object.keys(from).map((k): SideGroup => ({ key: `from:${k}`, label: ORIGINS[k], fixed: false, items: from[k], origin: k }));
  const rest = [...fixed(head), ...projects.values(), ...fixed(tail), ...imported].map(strip).filter(g => g.items.length > 0);
  return [...(pinned.length ? [{ key: 'Pinned', label: 'Pinned', fixed: true, items: pinned }] : []), ...rest];
}
