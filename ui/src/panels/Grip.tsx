// Drag handles. Grip: on the left edge of the right-hand panels (Files, Computer), which share one width, desktop widths only (>900 px).
// SideGrip: between the list on the left and the chat. Each width is kept per browser (localStorage) and applied as a variable on <html>.
// Double-click puts the usual width back.
import * as stylex from '@stylexjs/stylex';
import { t } from '../i18n';

const KEY = 'rise-panel-w';
const MIN = 340;
const CHAT_MIN = 360;   // leave the chat at least this wide

const SIDE_KEY = 'rise-side-w', SIDE_VAR = '--rise-side-w';
export const SIDE_W = 270;
const SIDE_MIN = 220, SIDE_MAX = 520;   // the row names shrink together below SIDE_W, so the longest still fits (Sidebar.tsx)

const root = document.documentElement.style;
const save = (key: string, w: number) => { try { localStorage.setItem(key, String(w)); } catch { /* no storage */ } };
const forget = (key: string) => { try { localStorage.removeItem(key); } catch { /* no storage */ } };

// Restore the saved widths once at load.
try {
  const w = Number(localStorage.getItem(KEY)), side = Number(localStorage.getItem(SIDE_KEY));
  if (w >= MIN) root.setProperty('--rise-panel-w', `${w}px`);
  if (side >= SIDE_MIN && side <= SIDE_MAX) root.setProperty(SIDE_VAR, `${side}px`);
} catch { /* no storage */ }

const styles = stylex.create({
  grip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: -3,
    width: 7,
    cursor: 'col-resize',
    zIndex: 30,
    touchAction: 'none',
    backgroundColor: { default: 'transparent', ':hover': 'var(--color-border)' },
    '@media (max-width: 900px)': { display: 'none' },
  },
  // The 8 px between the list and the chat card is the handle itself: nothing lies over either of them.
  side: {
    flex: 'none',
    width: 8,
    marginBlock: 8,
    cursor: 'col-resize',
    touchAction: 'none',
    borderRadius: 4,
    backgroundColor: { default: 'transparent', ':hover': 'var(--color-border)', ':focus-visible': 'var(--color-border)' },
    outline: 'none',
    '@media (max-width: 640px)': { display: 'none' },
  },
});

// One drag: `at` gets the pointer's x and returns the width it set, `done` saves the last one.
function drag(e: React.PointerEvent<HTMLDivElement>, at: (x: number) => number, done: (w: number) => void): void {
  const el = e.currentTarget;
  el.setPointerCapture(e.pointerId);
  const frames = [...document.querySelectorAll('iframe')];
  frames.forEach(f => { f.style.pointerEvents = 'none'; });   // an iframe under the pointer would swallow the drag
  document.body.style.cursor = 'col-resize';
  let w = 0;
  const move = (ev: PointerEvent) => { w = at(ev.clientX); };
  const up = () => {
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', up);
    frames.forEach(f => { f.style.pointerEvents = ''; });
    document.body.style.cursor = '';
    if (w) done(w);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}

export function Grip() {
  const down = (e: React.PointerEvent<HTMLDivElement>) => drag(e, x => {
    // the chat column (data-rise-col) keeps CHAT_MIN; the sidebar, when open, is left of it
    const colLeft = document.querySelector('[data-rise-col]')?.getBoundingClientRect().left ?? 0;
    const w = Math.round(Math.min(Math.max(window.innerWidth - x, MIN), window.innerWidth - colLeft - CHAT_MIN));
    root.setProperty('--rise-panel-w', `${w}px`);
    return w;
  }, w => save(KEY, w));
  const reset = () => { root.removeProperty('--rise-panel-w'); forget(KEY); };
  return <div role="separator" aria-orientation="vertical" aria-label={t('패널 폭 조절')} {...stylex.props(styles.grip)} onPointerDown={down} onDoubleClick={reset} />;
}

// The widest the list may be now: the chat keeps CHAT_MIN, and an open right panel its MIN.
function sideMax(): number {
  const panel = [...document.querySelectorAll('[data-rise-card] > *')].slice(1).some(x => (x as HTMLElement).offsetWidth > 0 && getComputedStyle(x).position !== 'absolute');
  return Math.max(SIDE_MIN, Math.min(SIDE_MAX, window.innerWidth - CHAT_MIN - (panel ? MIN : 0) - 24));
}

export function SideGrip() {
  const set = (w: number) => { const v = Math.round(Math.min(Math.max(w, SIDE_MIN), sideMax())); root.setProperty(SIDE_VAR, `${v}px`); return v; };
  const now = () => document.querySelector('[data-rise-side]')?.getBoundingClientRect().width ?? SIDE_W;
  const down = (e: React.PointerEvent<HTMLDivElement>) => { const off = now() - e.clientX; drag(e, x => set(x + off), w => save(SIDE_KEY, w)); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    save(SIDE_KEY, set(now() + (e.key === 'ArrowLeft' ? -16 : 16)));
  };
  const reset = () => { root.removeProperty(SIDE_VAR); forget(SIDE_KEY); };
  return <div role="separator" aria-orientation="vertical" aria-label={t('패널 폭 조절')} title={t('패널 폭 조절')} tabIndex={0} data-side-grip {...stylex.props(styles.side)} onPointerDown={down} onKeyDown={key} onDoubleClick={reset} />;
}
