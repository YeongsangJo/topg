// Chat state: the sidebar list, one cached state per chat room, the current room, and the live turn.
// Port of classic index.html: refreshList (1072), syncChat (1085), subscribe/onEvent (2137-2174), start (2221),
// form submit stop (2463). Rule: a room keeps receiving progress while another room is on screen.
import { createStore } from './store';
import * as ep from '../api/endpoints';
import { ApiError } from '../api/client';
import { isStreaming, subscribe } from '../api/events';
import type { ChatDetail, ChatEvent, ChatKind, ChatListItem, ChatMessage, LoopAt, QueueItem, QueueState, WarAgent } from '../api/types';
import { BOOT, isNativeApp } from '../config';
import { pick } from '../i18n';
import { postNative, nativeNotify, nativeKeepAwake } from '../bridge/native';
import { settings } from './settings';
import { macRun } from '../bridge/macRun';
import { notifyApproval } from '../chat/ApprovalCard';
import { draft } from './draft';
import { hasDrafts } from '../lib/kept';

export interface ChatState {
  messages: ChatMessage[];
  events: ChatEvent[];   // progress of the running turn. After its end they stay until the saved messages are here
  running: boolean;
  voice: boolean;        // asked by voice: the answer is read aloud in the native app
  kind: ChatKind;
  agents: WarAgent[];
  full: boolean;         // "allow everything" for this room
  model?: string;
  effort?: string;
  error?: string;        // last connection error for this room
  project?: string;      // project id ('' or missing = none), see projects.py
  projectName?: string;
  loaded: boolean;       // detail fetched at least once
  queue?: QueueItem[];   // follow-ups waiting for this turn to end (Codex queue), sent one per turn by the brain
  origin?: ChatDetail['origin'];   // imported from another AI
  queuePaused?: boolean; // stopped while messages were queued: they wait for Resume
  plan?: boolean;        // coding chat: plan mode (read only)
  rounds?: number;       // coding loop: at most this many rounds (0 = until the goal is reached)
  at?: LoopAt;           // coding loop: the step it is at, or stopped at
  folder?: string;       // coding chat: the folder it works in
}

// Stable references: selectors must not build new objects (see state/store.ts).
const EMPTY_CHAT: ChatState = Object.freeze({
  messages: [], events: [], running: false, voice: false, kind: 'chat', agents: [], full: false, loaded: false, project: '', projectName: '',
  queue: [], queuePaused: false,
}) as ChatState;

export interface ChatsModel {
  list: ChatListItem[];
  listLoaded: boolean;
  cache: Record<string, ChatState>;
  current: string;
  missCount: number;     // consecutive failed list fetches (native app: reload after 2)
}

function initialCurrent(): string {
  let v: string | null = null;
  try { v = localStorage.getItem('rise-chat'); } catch { /* no storage */ }
  return v || crypto.randomUUID();
}

export const chats = createStore<ChatsModel>({
  list: [],
  listLoaded: false,
  cache: {},
  current: initialCurrent(),
  missCount: 0,
});

export function chatOf(model: ChatsModel, id: string): ChatState {
  return model.cache[id] ?? EMPTY_CHAT;
}

function patchChat(id: string, patch: Partial<ChatState>): void {
  chats.set(s => ({ cache: { ...s.cache, [id]: { ...(s.cache[id] ?? EMPTY_CHAT), ...patch } } }));
}

export function setCurrent(id: string): void {
  try { localStorage.setItem('rise-chat', id); } catch { /* no storage */ }
  chats.set({ current: id });
}

// Approvals waiting in a room (classic pendingOf, L1033).
export function pendingApprovals(c: ChatState): number {
  const decided = new Set(c.events.filter(e => e.type === 'decided').map(e => (e as { id: string }).id));
  return c.events.filter(e => e.type === 'approve' && !decided.has((e as { id: string }).id)).length;
}

// The sidebar list. Load on connect and whenever something changed. No timers.
let listSeq = 0;   // the newest request wins: an older list answering late must not overwrite a newer one
export async function refreshList(): Promise<void> {
  const n = ++listSeq;
  let res: Response;
  try {
    res = await fetch('/api/chats');
    chats.set({ missCount: 0 });
  } catch {
    // The brain is down. In the native app, reload after two misses (the shell restarts Docker and the brain).
    const misses = chats.get().missCount + 1;
    chats.set({ missCount: misses });
    if (misses >= 2 && isNativeApp && !draft.text.trim()) location.reload();
    return;
  }
  // A brain restart changes BOOT: this page is stale, so reload (unless something is typed).
  if (BOOT && BOOT !== '__BOOT__' && res.headers.get('X-Rise-Boot') !== BOOT && !draft.text.trim() && !hasDrafts()) {
    location.reload();
    return;
  }
  const list = (await res.json()) as ChatListItem[];
  if (n !== listSeq) return;
  chats.set({ list, listLoaded: true });
  // Rooms started elsewhere (browser, phone) keep running: follow them.
  for (const it of list) if (it.running && !isStreaming(it.id)) void syncRunning(it.id);
}

// A room that is running on the brain but not streamed here yet: take its state and follow it.
async function syncRunning(id: string): Promise<void> {
  try {
    const d = await ep.getChat(id);
    if (!d.running || isStreaming(id)) return;
    patchChat(id, { ...detailFields(d), events: d.events, running: true, loaded: true });
    subscribeChat(id, d.events.length);
  } catch { /* try again on the next list refresh */ }
}

function detailFields(d: ChatDetail): Partial<ChatState> {
  return { messages: d.messages, kind: d.kind, agents: d.agents, full: d.full, model: d.model, effort: d.effort, project: d.project ?? '', projectName: d.projectName ?? '', origin: d.origin,
           queue: d.queue ?? [], queuePaused: !!d.queuePaused, plan: !!d.plan, rounds: d.rounds, at: d.at, folder: d.folder ?? '' };
}

// Open a room: fetch its detail (unless it is streaming here already) and follow it if it is running.
export async function loadChat(id: string): Promise<void> {
  if (isStreaming(id) && chatOf(chats.get(), id).loaded) return;
  try {
    const d = await ep.getChat(id);
    if (isStreaming(id)) {
      patchChat(id, { ...detailFields(d), loaded: true });
      return;
    }
    patchChat(id, { ...detailFields(d), running: d.running, events: d.events ?? [], loaded: true, error: undefined });
    if (d.running) subscribeChat(id, (d.events ?? []).length);
  } catch (err) {
    // A room that has not been sent yet does not exist on the brain: an empty room is correct.
    patchChat(id, { loaded: true, ...(err instanceof ApiError && err.status === 404 ? {} : { error: String((err as Error).message) }) });
  }
}

// One stream per room. When it ends while the room still thinks it is running, the room is not running any more.
export function subscribeChat(id: string, from: number): void {
  void subscribe(
    id,
    from,
    e => onEvent(id, e),
    () => {
      if (!chatOf(chats.get(), id).running) return;
      // The stream dropped while the room still runs here: ask the brain. Still running → follow it again (the answer so
      // far stays); finished → show the saved answer. Only when the brain cannot be reached does the room stop here.
      void ep.getChat(id).then(d => {
        if (d.running && !isStreaming(id)) {
          patchChat(id, { ...detailFields(d), events: d.events ?? [], running: true });
          setTimeout(() => { if (!isStreaming(id)) subscribeChat(id, (d.events ?? []).length); }, 1000);   // a second apart: no tight loop if it keeps dropping
        } else if (!d.running) patchChat(id, { ...detailFields(d), events: [], running: false });
      }, () => patchChat(id, { running: false })).finally(() => void refreshList());
    },
  );
}

// Text of queued messages that were not taken before a stop; the Composer puts it back in the input.
export const unsent = createStore<{ text: string; n: number }>({ text: '', n: 0 });

function onEvent(id: string, e: ChatEvent): void {
  // Live only (a replay of a finished chat has running false): give the text back to the composer of the open room.
  if (e.type === 'unsent' && id === chats.get().current && chatOf(chats.get(), id).running) unsent.set({ text: e.v, n: unsent.get().n + 1 });
  if (e.type === 'mac' || e.type === 'browser' || e.type === 'codex') return macRun(e);   // the Mac/Windows app only
  // The agent hands its computer to the user (CAPTCHA, login): open the panel on that computer in take-over mode. It waits for Hand back.
  if (e.type === 'vmhelp' && chatOf(chats.get(), id).running) {
    void import('../panels/actions').then(async a => { a.setVmOs(e.target === 'mac' ? 'mac' : 'linux'); await a.showComputer(true); await a.takeOver(true); });
    if (isNativeApp) postNative({ kind: 'notify', title: pick('컴퓨터: 직접 처리 필요', 'Computer: your turn'), body: e.v });
  }
  if (e.type === 'decided' && e.v === 'always') patchChat(id, { full: true });
  if (e.type === 'queue') { patchChat(id, { queue: e.items, queuePaused: e.paused }); return; }   // another window changed the queue
  if (e.type === 'done') {
    void finishTurn(id, e.answer);
    return;
  }
  const c = chatOf(chats.get(), id);
  patchChat(id, { events: [...c.events, e] });
  if (e.type === 'approve' && id !== chats.get().current) notifyApproval(e.id, e.tool, e.input, id);
  if (e.type === 'approve' || e.type === 'decided') void refreshList();
}

// The turn is over: keep the rest of the room, reload its messages (tool records included), refresh the list.
// Turn-completion notification (Codex Settings > Notifications): by default only when the window is not in front, so a
// finished answer reaches you while you work elsewhere. Clicking it brings the app forward (native) or the tab (web).
function notifyDone(id: string, answer?: string): void {
  const mode = settings.get().data?.notify ?? 'unfocused';
  if (mode === 'never') return;
  const away = typeof document !== 'undefined' && (document.hidden || !document.hasFocus());
  if (mode === 'unfocused' && !away && id === chats.get().current) return;
  const title = chats.get().list.find(x => x.id === id)?.title || (settings.get().data?.assistant ?? '');
  const head = `${settings.get().data?.assistant || ''}${title ? ` · ${title}` : ''}`.replace(/^ · /, '');
  const body = (answer ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) || pick('답변 완료', 'Answer ready');
  if (isNativeApp) { nativeNotify(head || pick('답변 완료', 'Answer ready'), body); return; }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const n = new Notification(head || pick('답변 완료', 'Answer ready'), { body });
    n.onclick = () => { window.focus(); n.close(); };
  }
}

// Prevent sleep while any answer runs (setting keepAwake, Mac and Windows apps): tell the app when that changes.
let awake = false;
function syncKeepAwake(): void {
  if (!isNativeApp) return;
  const want = !!settings.get().data?.keepAwake && Object.values(chats.get().cache).some(c => c.running);
  if (want !== awake) { awake = want; nativeKeepAwake(want); }
}
setTimeout(() => { chats.subscribe(syncKeepAwake); settings.subscribe(syncKeepAwake); }, 0);

async function finishTurn(id: string, answer?: string): Promise<void> {
  const c = chatOf(chats.get(), id);
  notifyDone(id, answer);
  patchChat(id, { running: false, voice: false });   // the progress stays on screen until the saved messages replace it
  if (c.voice && isNativeApp) postNative({ kind: 'speak', text: answer ?? '' });
  try {
    const d = await ep.getChat(id);
    if (chatOf(chats.get(), id).running) return;   // a new turn started meanwhile: its messages are newer than this answer
    if (d.running) {   // the brain went straight on with the next queued message (or continued after a plugin connect): follow it
      patchChat(id, { ...detailFields(d), running: true, events: d.events ?? [] });
      subscribeChat(id, (d.events ?? []).length);
      void refreshList();
      return;
    }
    patchChat(id, { ...detailFields(d), events: [] });
  } catch { /* keep the local messages */ }
  void refreshList();
}

// Send a turn. `send` is the endpoint call (send, retry or edit); `userText` is shown at once when given.
export async function startTurn(send: () => Promise<unknown>, userText: string | null, voice = false): Promise<void> {
  const id = chats.get().current;
  const c = chatOf(chats.get(), id);
  if (c.running) return;
  // Classic start() (L2227): the first send in a browser asks once for notification permission (no prompt in the apps).
  if (!isNativeApp && typeof Notification !== 'undefined' && Notification.permission === 'default') {
    void Notification.requestPermission();
  }
  const mine = userText != null ? { role: 'user' as const, content: userText } : null;
  const messages = mine ? [...c.messages, mine] : c.messages;
  patchChat(id, { messages, events: [], running: true, voice, error: undefined });
  try {
    await send();
    subscribeChat(id, 0);
    void refreshList();
  } catch (err) {
    // The brain never took the message: remove the bubble shown ahead of time and hand the text back to the input
    // (it used to stay as an "interrupted" message whose retry failed, because the brain had no such message).
    const now = chatOf(chats.get(), id).messages;
    const shown = !!mine && now[now.length - 1] === mine;
    patchChat(id, {
      running: false,
      ...(shown ? { messages: now.slice(0, -1) } : {}),
      error: pick('연결 오류: ', 'Connection error: ') + (err as Error).message,
    });
    if (shown && id === chats.get().current) unsent.set(u => ({ text: userText ?? '', n: u.n + 1 }));
  }
}

// "Continue": the brain goes on from exactly where it stopped (coding loop: the same step), so the room is read from there.
export async function continueTurn(): Promise<void> {
  const id = chats.get().current;
  if (chatOf(chats.get(), id).running) return;
  try {
    await ep.continueChat(id);
    await loadChat(id);
    void refreshList();
  } catch (err) {
    patchChat(id, { error: pick('연결 오류: ', 'Connection error: ') + (err as Error).message });
  }
}

export function sendText(text: string, voice = false): Promise<void> {
  const id = chats.get().current;
  return startTurn(() => ep.sendChat(id, text, voice), text, voice);
}

// Send while a turn runs: the brain queues it and the agent takes it at its next step (the event stream then shows it).
// A 409 means the turn has just ended: the text goes as a new turn.
export async function injectText(text: string): Promise<void> {
  const id = chats.get().current;
  try {
    await ep.injectChat(id, text);
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      // The turn has just ended on the brain but this window has not seen "done" yet: wait for it (5 s at most), then
      // send as a new turn. Without the wait sendText saw "running" and dropped the text.
      await new Promise<void>(resolve => {
        const end = () => { clearTimeout(timer); off(); resolve(); };
        const off = chats.subscribe(() => { if (!chatOf(chats.get(), id).running) end(); });
        const timer = setTimeout(end, 5000);
        if (!chatOf(chats.get(), id).running) end();
      });
      if (chatOf(chats.get(), id).running) { unsent.set(u => ({ text, n: u.n + 1 })); return; }   // still busy: back into the input
      return sendText(text);
    }
    patchChat(id, { error: pick('연결 오류: ', 'Connection error: ') + (err as Error).message });
  }
}

// ---- Follow-up queue (Codex "Follow-up behavior": Queue) ----
const setQueue = (id: string, q: QueueState) => patchChat(id, { queue: q.queue, queuePaused: q.queuePaused });

// Sent while a turn runs, in Queue mode: waits above the composer and goes as its own turn when this one ends.
export async function queueText(text: string): Promise<void> {
  const id = chats.get().current;
  try {
    const r = await ep.queueAdd(id, text);
    setQueue(id, r);
    if (r.started) { patchChat(id, { messages: [...chatOf(chats.get(), id).messages, { role: 'user', content: text }], running: true, events: [] }); subscribeChat(id, 0); }
  } catch (err) {
    unsent.set(u => ({ text, n: u.n + 1 }));   // not queued: the text goes back into the input
    patchChat(id, { error: pick('연결 오류: ', 'Connection error: ') + (err as Error).message });
  }
}

// Delete, or take it out to edit (the text comes back). Null when it was already sent.
export async function unqueue(qid: string): Promise<string | null> {
  const id = chats.get().current;
  try {
    const r = await ep.queueRemove(id, qid);
    setQueue(id, r);
    return r.text;
  } catch {
    void loadChat(id);
    return null;
  }
}

// "Steer": into the running turn now, without stopping it (or as a new turn when nothing runs).
export async function steerQueued(qid: string): Promise<void> {
  const id = chats.get().current;
  const was = chatOf(chats.get(), id).running;
  const item = (chatOf(chats.get(), id).queue ?? []).find(q => q.id === qid);
  try {
    setQueue(id, await ep.queueSteer(id, qid));
    if (!was && item) { patchChat(id, { messages: [...chatOf(chats.get(), id).messages, { role: 'user', content: item.text }], running: true, events: [] }); subscribeChat(id, 0); }
  } catch { void loadChat(id); }
}

export async function reorderQueue(ids: string[]): Promise<void> {
  const id = chats.get().current;
  const c = chatOf(chats.get(), id);
  patchChat(id, { queue: ids.map(q => (c.queue ?? []).find(x => x.id === q)).filter((x): x is QueueItem => !!x) });   // at once, then the brain's order
  try { setQueue(id, await ep.queueOrder(id, ids)); } catch { void loadChat(id); }
}

export async function resumeQueue(): Promise<void> {
  const id = chats.get().current;
  try {
    const r = await ep.queueResume(id);
    setQueue(id, r);
    if (r.running && !chatOf(chats.get(), id).running) void loadChat(id);   // the first queued message started
  } catch { void loadChat(id); }
}

export async function stopTurn(): Promise<void> {
  try {
    await ep.stopChat(chats.get().current);
  } catch { /* the stream reports the stop */ }
}

// A new room: a fresh id (the brain creates it on the first send).
export function newChatId(): string {
  const id = crypto.randomUUID();
  setCurrent(id);
  return id;
}

export async function renameChat(id: string, title: string): Promise<void> {
  await ep.renameChat(id, title);
  void refreshList();
}

export async function deleteChat(id: string): Promise<void> {
  await ep.deleteChat(id);
  chats.set(s => {
    const cache = { ...s.cache };
    delete cache[id];
    return { cache };
  });
  void refreshList();
}
