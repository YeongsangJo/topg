import { useEffect, useRef } from 'react';
import { onShell, type ShellEvents } from './bus';

// Subscribe a component to a native-shell event for as long as it is mounted.
// The handler lives in a ref: callers pass a new arrow each render, and resubscribing with replay would set state,
// render again and resubscribe forever (the Mac permission step looped this way).
export function useShellEvent<K extends keyof ShellEvents>(name: K, fn: (p: ShellEvents[K]) => void, replay = false): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => onShell(name, p => ref.current(p), replay), [name, replay]);
}
