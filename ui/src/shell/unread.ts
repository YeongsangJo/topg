// Unread chats (Codex "Mark as unread" and the unread dot): a chat whose answer finished while you were in another chat
// gets a dot in the sidebar until you open it. Kept per browser (localStorage): the last `updated` you have seen per chat.
// Chats never seen before count as read, so the first load does not light up the whole list.
import { createStore } from '../state/store';
import type { ChatListItem } from '../api/types';

const KEY = 'rise-seen';
function load(): Record<string, number> {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export const seen = createStore<{ map: Record<string, number> }>({ map: load() });
function save(map: Record<string, number>) {
  seen.set({ map });
  try { localStorage.setItem(KEY, JSON.stringify(map)); } catch { /* no storage */ }
}

// Read: remember this chat's time. Unread (from the menu): forget it, so the dot shows until you open it again.
export function markRead(id: string, updated: number): void {
  const m = seen.get().map;
  if ((m[id] ?? -1) >= updated) return;
  save({ ...m, [id]: updated });
}
export function markUnread(id: string): void { save({ ...seen.get().map, [id]: 0 }); }

// New chats in the list start as read; call with each list load.
export function adopt(list: ChatListItem[]): void {
  const m = seen.get().map;
  const add = list.filter(r => m[r.id] === undefined);
  if (add.length) save({ ...m, ...Object.fromEntries(add.map(r => [r.id, r.updated])) });
}

export function isUnread(map: Record<string, number>, r: ChatListItem, current: string): boolean {
  return r.id !== current && !r.running && map[r.id] !== undefined && r.updated > map[r.id] + 1;
}
