// Live progress per chat. One NDJSON stream per chat room, kept open even when another room is on screen
// (classic index.html `subscribe`/`onEvent`). Resume after a drop with `from` = number of events already held.
import { eventsUrl } from './endpoints';
import type { ChatEvent } from './types';
import { isNativeApp } from '../config';

const open = new Set<string>();

export function isStreaming(id: string): boolean {
  return open.has(id);
}

// Starts one stream for `id` from event index `from`. `onEvent` gets each parsed line in order.
// `onEnd` runs when the stream closes (done, network drop, or brain stopped); the caller decides whether to resync.
export async function subscribe(
  id: string,
  from: number,
  onEvent: (e: ChatEvent) => void,
  onEnd: () => void,
): Promise<void> {
  if (open.has(id)) return;
  open.add(id);
  try {
    const res = await fetch(eventsUrl(id, from, isNativeApp));
    if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line) continue;
        let e: ChatEvent;
        try { e = JSON.parse(line) as ChatEvent; } catch { continue; }   // one broken line must not end the whole turn
        onEvent(e);
      }
    }
  } catch {
    // dropped or brain down: onEnd decides what to show
  } finally {
    open.delete(id);
    onEnd();
  }
}
