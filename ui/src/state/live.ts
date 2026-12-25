// Live push channel client. GET /api/live is a Server-Sent Events stream (lead's backend, not yet confirmed):
//   {"type":"chats"} -> the chat list changed: refreshChats()
//   {"type":"ring"}  -> a phone ring is waiting: listeners fetch GET /api/phone/rings
// No polling. Reconnects with a short backoff (5 tries), resyncs the list when the stream opens, and refreshes the
// list on window focus as a fallback. Several callers may connect: the stream closes when the last one leaves.
import { useEffect, useRef } from 'react';
import { refreshList, chats } from './chats';
import { settings } from './settings';
import { isNativeApp } from '../config';
import { nativeNotify } from '../bridge/native';
import { pick } from '../i18n';

export type LiveType = 'chats' | 'ring' | 'task' | 'models' | 'noca' | 'talk';
type Listener = () => void;

const listeners: Record<LiveType, Set<Listener>> = { chats: new Set(), ring: new Set(), task: new Set(), models: new Set(), noca: new Set(), talk: new Set() };
const RETRY_MS = [1000, 2000, 4000, 8000, 16000];

let source: EventSource | null = null;
let refs = 0;
let retryAt = 0;          // index into RETRY_MS
let retryTimer: ReturnType<typeof setTimeout> | undefined;

// Subscribe to one live message type. Returns the unsubscribe function.
export function onLive(type: LiveType, fn: Listener): () => void {
  listeners[type].add(fn);
  return () => { listeners[type].delete(fn); };
}

function emit(type: LiveType): void {
  for (const fn of listeners[type]) fn();
}

function open(): void {
  if (source || typeof EventSource === 'undefined') return;
  const es = new EventSource('/api/live');
  source = es;
  es.onopen = () => {
    retryAt = 0;
    void refreshList();   // anything missed while the stream was down
    emit('ring');         // the ring queue may hold calls from that gap (fetch it on use)
    emit('noca');
    emit('talk');
  };
  es.onmessage = ev => {
    let msg: { type?: string };
    try { msg = JSON.parse(ev.data) as { type?: string }; } catch { return; }
    if (msg.type === 'chats') void refreshList();
    else if (msg.type === 'ring') emit('ring');
    else if (msg.type === 'noca' || msg.type === 'talk') emit(msg.type);   // an optional part was installed, turned on or off
    else if (msg.type === 'models') emit('models');   // a company's program or the model list changed, or a new TOP G was looked for
    else if (msg.type === 'task') { emit('task'); void refreshList(); taskDone(msg as { name?: string; chat?: string }); }
  };
  es.onerror = () => {
    // EventSource retries by itself while CONNECTING. CLOSED means the server refused (for example 404 before the
    // endpoint exists): close, then retry a few times with a backoff. Focus reopens it after that.
    if (es.readyState !== EventSource.CLOSED) return;
    es.close();
    source = null;
    if (refs === 0 || retryAt >= RETRY_MS.length) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(open, RETRY_MS[retryAt++]);
  };
}

function close(): void {
  clearTimeout(retryTimer);
  source?.close();
  source = null;
  retryAt = 0;
}

const onFocus = () => {
  if (!source && refs > 0) { retryAt = 0; open(); }   // the stream is down: try again on focus
  void refreshList();                                 // fallback: the list is fresh when the window comes back
};

// Start the stream for one consumer. Returns the cleanup (call it when the consumer unmounts).
export function connectLive(): () => void {
  refs++;
  if (refs === 1) {
    open();
    window.addEventListener('focus', onFocus);
  }
  return () => {
    refs--;
    if (refs === 0) {
      window.removeEventListener('focus', onFocus);
      close();
    }
  };
}

// React: subscribe to a live type. The latest fn is always called (no resubscribe on each render).
export function useLiveEvent(type: LiveType, fn: Listener): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => onLive(type, () => ref.current()), [type]);
}

// A scheduled task finished (tasks.py): notify like a finished answer (Settings > Notifications), unless it is the chat on screen.
function taskDone(m: { name?: string; chat?: string }): void {
  if (m.chat && chats.get().cache[m.chat]) return;   // this window followed that chat: its own turn notice already went out
  const mode = settings.get().data?.notify ?? 'unfocused';
  if (mode === 'never') return;
  const away = document.hidden || !document.hasFocus();
  if (mode === 'unfocused' && !away) return;
  const head = pick('예약된 작업 완료', 'Scheduled task done');
  if (isNativeApp) { nativeNotify(head, m.name ?? ''); return; }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const n = new Notification(head, { body: m.name ?? '' });
    n.onclick = () => { window.focus(); if (m.chat) location.hash = `#/c/${m.chat}`; n.close(); };
  }
}
