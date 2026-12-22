// Page addresses (classic index.html L1440-1481): #/c/<id>, #/plugins, #/archive, #/settings/<tab>.
// Back and forward use the browser history with a counter, so ← → and ⌘[ ⌘] work as in classic.
import { createStore } from './store';
import { chats, loadChat, setCurrent } from './chats';

export interface RouteModel {
  route: string;   // e.g. "c/<id>", "plugins", "archive", "settings/general"
  navI: number;    // position in our own history stack
  navTop: number;  // furthest position (forward is available while navI < navTop)
}

export const routes = createStore<RouteModel>({ route: '', navI: 0, navTop: 0 });

export const canBack = (s: RouteModel) => s.navI > 0;
export const canForward = (s: RouteModel) => s.navI < s.navTop;

function hashRoute(): string {
  return location.hash.match(/^#\/(.+)/)?.[1] ?? '';
}

// Call once at start. Empty address: open the current room.
export function initRoute(): void {
  const r = hashRoute() || `c/${chats.get().current}`;
  history.replaceState({ r, i: 0 }, '', `#/${r}`);
  routes.set({ route: r, navI: 0, navTop: 0 });
  applyRoute(r);
}

const inSettings = (r: string) => r.startsWith('settings');

// Move to a page. `replace` rewrites the current entry (used for redirects). Settings is one window: moving between its tabs
// also rewrites the entry, so closing it (or ←) leaves Settings at once instead of walking back through the tabs.
export function navigate(r: string, opts: { replace?: boolean } = {}): void {
  const s = routes.get();
  if (opts.replace || (inSettings(s.route) && inSettings(r))) {
    history.replaceState({ r, i: s.navI }, '', `#/${r}`);
    routes.set({ route: r });
  } else if (r !== s.route) {
    const i = s.navI + 1;
    history.pushState({ r, i }, '', `#/${r}`);
    routes.set({ route: r, navI: i, navTop: i });
  }
  applyRoute(r);
}

export const goBack = () => history.back();
export const goForward = () => history.forward();

// Opens the room for "c/<id>". Other pages are shown by the page overlay (App reads routes).
export function applyRoute(r: string): void {
  const [kind, id] = r.split('/');
  if (kind === 'c' && id) {
    if (id !== chats.get().current) setCurrent(id);
    void loadChat(id);   // loadChat keeps a room that is already streaming, so repeat calls are cheap
  }
}

addEventListener('popstate', e => {
  const st = e.state as { r?: string; i?: number } | null;
  if (st?.r) {
    routes.set({ route: st.r, navI: st.i ?? 0, navTop: Math.max(routes.get().navTop, st.i ?? 0) });
    applyRoute(st.r);
    return;
  }
  // An address typed by hand: treat it as a new entry.
  const r = hashRoute() || `c/${chats.get().current}`;
  const i = routes.get().navI + 1;
  history.replaceState({ r, i }, '', `#/${r}`);
  routes.set({ route: r, navI: i, navTop: i });
  applyRoute(r);
});
