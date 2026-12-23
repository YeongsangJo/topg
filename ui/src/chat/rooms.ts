// War Room, Council and Coding in the list on the left are places: a click goes back to the room you were in there, with everything that
// happened in it. (Each click used to make a new empty room, so coming back looked as if all the work was gone.) The + beside the name
// starts a new one.
import { chats, chatOf, type ChatsModel } from '../state/chats';
import type { ChatKind } from '../api/types';

export type RoomKind = Exclude<ChatKind, 'chat'>;
const KEY = 'rise-last-room';
const read = (): Partial<Record<RoomKind, string>> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<Record<RoomKind, string>>; } catch { return {}; } };
let last = read();

chats.subscribe(() => {
  const s = chats.get(), c = chatOf(s, s.current);
  if (!c.loaded || c.kind === 'chat' || last[c.kind] === s.current) return;
  last = { ...last, [c.kind]: s.current };
  try { localStorage.setItem(KEY, JSON.stringify(last)); } catch { /* no storage */ }
});

// The room a click goes to: the one last open here, or else the newest of that kind. '' = there is none yet.
export function lastRoom(s: ChatsModel, kind: RoomKind): string {
  const id = last[kind];
  if (id && (s.cache[id]?.kind === kind || s.list.some(x => x.id === id && x.kind === kind))) return id;
  return s.list.find(x => x.kind === kind && !x.origin)?.id ?? '';
}
