// Small colour maths for the colours a person picks (accent, sidebar): which text reads on them (WCAG contrast).
export const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

// "1F8A4C", "#1f8a4c" and "#1f8" all mean the same colour; anything else is null.
export function toHex(v: string): string | null {
  const s = v.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(s)) return `#${s}`;
  return /^[0-9a-f]{3}$/.test(s) ? `#${[...s].map(c => c + c).join('')}` : null;
}

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

function light(hex: string): number {
  const [r, g, b] = rgb(hex).map(n => { const c = n / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

// a moved towards b: 0 is a, 1 is b.
export function mix(a: string, b: string, part: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((n, i) => Math.round(n + (y[i] - n) * part).toString(16).padStart(2, '0')).join('')}`;
}

// The colour itself if it reads on `on`, else the nearest shade towards `towards` that does.
export function readable(hex: string, on: string, towards: string, min: number): string {
  for (let p = 0; p < 1; p += 0.05) {
    const c = mix(hex, towards, p);
    if (contrast(c, on) >= min) return c;
  }
  return towards;
}
