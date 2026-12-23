// useState that outlives its screen. A page is unmounted when another tab opens, and everything it held in useState went with it:
// typed text, an opened log, a finished result. Here the value stays under `key` until drop(key) (saved, sent, cancelled) or the
// app closes. In memory only: nothing typed is written to disk. Keys that start with "draft:" are text the user has not saved yet.
import { useCallback, useRef, useSyncExternalStore } from 'react';

const values = new Map<string, unknown>();
const listeners = new Set<() => void>();
const changed = () => { for (const fn of [...listeners]) fn(); };
const listen = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

export function useKept<T>(key: string, initial: T | (() => T)): [T, (next: T | ((old: T) => T)) => void] {
  const start = useRef<{ key: string; value: T } | null>(null);
  if (start.current?.key !== key) start.current = { key, value: typeof initial === 'function' ? (initial as () => T)() : initial };
  const read = (): T => (values.has(key) ? values.get(key) as T : start.current!.value);
  const value = useSyncExternalStore(listen, read);
  // Also right when the screen is gone by then: an action that ends while another tab is open still writes its end here.
  const set = useCallback((next: T | ((old: T) => T)) => {
    values.set(key, typeof next === 'function' ? (next as (old: T) => T)(read()) : next);
    changed();
  }, [key]);
  return [value, set];
}

// Forget it: useKept(key) is back at its initial value. A key ending in "*" drops every key that starts so.
export function drop(key: string): void {
  for (const k of [...values.keys()]) if (key.endsWith('*') ? k.startsWith(key.slice(0, -1)) : k === key) values.delete(k);
  changed();
}

// Something typed on some screen is not saved yet: the page must not reload under it (state/chats.ts refreshList).
export const hasDrafts = (): boolean => [...values.keys()].some(k => k.startsWith('draft:'));
