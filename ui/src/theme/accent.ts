// Accent colour (classic `--hl`, L1510-1512): seven quick swatches or any #rrggbb, default white (black in light mode).
// Saved as localStorage `rise-accent`. Applied once at load (import this module from App).
import { createStore } from '../state/store';
import { isHex, readable } from './color';

export interface Accent { value: string; name: string }

// Same seven values as classic HL. The default follows the text colour token (white on dark, black on light).
export const ACCENTS: readonly Accent[] = [
  { value: 'var(--color-text-primary)', name: 'White' },
  { value: '#f76b15', name: 'Lava Orange' },
  { value: '#d5001c', name: 'Guards Red' },
  { value: '#f5c400', name: 'Racing Yellow' },
  { value: '#00a3e0', name: 'Miami Blue' },
  { value: '#1f8a4c', name: 'Python Green' },
  { value: '#8a5cf6', name: 'Ultraviolet' },
];
const DEFAULT = ACCENTS[0].value;

function readSaved(): string {
  let v: string | null = null;
  try { v = localStorage.getItem('rise-accent'); } catch { /* no storage */ }
  return isHex(v) ? v : DEFAULT;
}

export const accent = createStore<{ value: string }>({ value: readSaved() });

// Sets --hl and --hl-ob (classic applyHl, L1512). The default's button text is white (classic L1512 comment).
export function setAccent(value: string, save = true): void {
  const r = document.documentElement.style;
  r.setProperty('--hl', value);
  r.setProperty('--hl-ob', value === DEFAULT ? '#ffffff' : value);
  // Text in the accent colour: the same colour, moved just enough to read on the light and on the dark surface.
  r.setProperty('--hl-text', isHex(value) ? `light-dark(${readable(value, '#ffffff', '#000000', 3)}, ${readable(value, '#151519', '#ffffff', 3)})` : value);
  if (save) {
    try { localStorage.setItem('rise-accent', value); } catch { /* no storage */ }
  }
  accent.set({ value });
}

setAccent(accent.get().value, false);
