// Layout state shared by the shell: sidebar open or closed.
import { createStore } from './store';

// Wide screens start with the sidebar open; narrow ones (<= 640 px) start closed and overlay it (classic L1026+).
export const NARROW_MAX = 640;

export const ui = createStore({
  sideOpen: typeof window !== 'undefined' ? window.innerWidth > NARROW_MAX : true,
});

export const toggleSide = () => ui.set(s => ({ sideOpen: !s.sideOpen }));
export const closeSideIfNarrow = () => {
  if (window.innerWidth <= NARROW_MAX) ui.set({ sideOpen: false });
};
