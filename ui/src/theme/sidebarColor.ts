// Sidebar colour (Settings › General): '' is the colour of the chat card, else any #rrggbb. Saved as localStorage `rise-side-color`.
import type { CSSProperties } from 'react';
import { createStore } from '../state/store';
import { contrast, isHex, mix, readable } from './color';

export const SIDE_COLORS: ReadonlyArray<{ value: string; name: string }> = [
  { value: '', name: '기본' },
  { value: '#1f2937', name: '짙은 회색' },
  { value: '#172a54', name: '남색' },
  { value: '#163d2b', name: '짙은 초록' },
  { value: '#4a1525', name: '와인색' },
  { value: '#efe6d8', name: '모래색' },
  { value: '#dbeafe', name: '하늘색' },
];

const KEY = 'rise-side-color';
function readSaved(): string {
  try { const v = localStorage.getItem(KEY); return isHex(v) ? v : ''; } catch { return ''; }
}

export const sideColor = createStore<{ value: string }>({ value: readSaved() });

export function setSideColor(value: string): void {
  try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); } catch { /* no storage */ }
  sideColor.set({ value });
}

// Tokens for the sidebar only. color-scheme turns every light-dark() token inside it to the side that reads on the colour.
// Without a colour it is the same card in the chat card's own colour: in the window's colour its shape could not be seen (owner, 2026-12-23).
export function sideStyle(bg: string, accent: string): CSSProperties {
  if (!bg) return { '--color-background-body': 'var(--color-background-surface)' } as CSSProperties;
  const dark = contrast('#ffffff', bg) >= contrast('#111113', bg);
  const ink = dark ? '#ffffff' : '#111113';
  const soft = readable(mix(ink, bg, 0.3), bg, ink, 4.5);
  return {
    colorScheme: dark ? 'dark' : 'light',
    color: ink,
    borderColor: bg,
    '--color-background-body': bg,
    '--color-text-primary': ink,
    '--color-icon-primary': ink,
    '--color-text-secondary': soft,
    '--color-icon-secondary': soft,
    '--color-border': mix(bg, ink, 0.16),
    '--color-background-muted': mix(bg, ink, 0.12),
    '--color-background-popover': mix(bg, dark ? '#000000' : '#ffffff', 0.25),
    '--hl': isHex(accent) ? readable(accent, bg, ink, 2) : ink,   // the bar beside the open page
  } as CSSProperties;
}
