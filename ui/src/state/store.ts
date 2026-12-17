// A very small external store (no library). Components read with useStore(selector); actions call set().
// Rule: selectors must return existing references or primitives (never a freshly built object), or React loops.
import { useSyncExternalStore } from 'react';

export interface Store<S> {
  get: () => S;
  set: (patch: Partial<S> | ((s: S) => Partial<S>)) => void;
  subscribe: (listener: () => void) => () => void;
  useStore: <T>(selector: (s: S) => T) => T;
}

export function createStore<S extends object>(initial: S): Store<S> {
  let state = initial;
  const listeners = new Set<() => void>();
  const get = () => state;
  const set: Store<S>['set'] = patch => {
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    for (const l of listeners) l();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  function useStore<T>(selector: (s: S) => T): T {
    return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
  }
  return { get, set, subscribe, useStore };
}
