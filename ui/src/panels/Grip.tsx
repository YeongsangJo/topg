// Drag handle on the left edge of the right-hand panels (Files, Computer). Both panels share one width, kept per
// browser (localStorage rise-panel-w) and applied as --rise-panel-w on <html>. Desktop widths only (>900 px).
import * as stylex from '@stylexjs/stylex';
import { t } from '../i18n';

const KEY = 'rise-panel-w';
const MIN = 340;
const CHAT_MIN = 360;   // leave the chat at least this wide

function apply(w: number): void {
  document.documentElement.style.setProperty('--rise-panel-w', `${w}px`);
}

// Restore the saved width once at load.
try { const w = Number(localStorage.getItem(KEY)); if (w >= MIN) apply(w); } catch { /* no storage */ }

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
});

export function Grip() {
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const frames = [...document.querySelectorAll('iframe')];
    frames.forEach(f => { f.style.pointerEvents = 'none'; });   // an iframe under the pointer would swallow the drag
    document.body.style.cursor = 'col-resize';
    let w = 0;
    const move = (ev: PointerEvent) => {
      // the chat column (data-rise-col) keeps CHAT_MIN; the sidebar, when open, is left of it
      const colLeft = document.querySelector('[data-rise-col]')?.getBoundingClientRect().left ?? 0;
      w = Math.round(Math.min(Math.max(window.innerWidth - ev.clientX, MIN), window.innerWidth - colLeft - CHAT_MIN));
      apply(w);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      frames.forEach(f => { f.style.pointerEvents = ''; });
      document.body.style.cursor = '';
      if (w) try { localStorage.setItem(KEY, String(w)); } catch { /* no storage */ }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  // Double-click: back to the default width.
  const reset = () => {
    document.documentElement.style.removeProperty('--rise-panel-w');
    try { localStorage.removeItem(KEY); } catch { /* no storage */ }
  };
  return <div role="separator" aria-orientation="vertical" aria-label={t('패널 폭 조절')} {...stylex.props(styles.grip)} onPointerDown={down} onDoubleClick={reset} />;
}
