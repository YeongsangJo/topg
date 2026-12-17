import { memo, useMemo, useState } from 'react';
import { ICONS } from './icons';

// Classic SVG icon by name (components/icons.ts). Accepts the markup id name (newChat) or the ICON map key (plug).
// Sized by the .rise-icon rule in styles/global.css.
// Memoised: the parent (the composer) re-renders on every stream event. Re-setting the innerHTML of the icon on each
// render swaps the <svg> out from under a pointer press, so the click never lands (the send/stop button ignored clicks).
// size: px, for the places classic sizes an icon differently (sidebar rows 18, group chevrons 12). Inline, because the
// global .rise-icon size (20) is unlayered and would win over a StyleX class.
// An icon with a gradient (Gemini) names it by id. Several copies on one page share that id, and when the first copy is
// hidden the others lose the gradient and draw nothing, so each copy gets its own id.
let seq = 0;
export const Icon = memo(function Icon({ name, size }: { name: string; size?: number }) {
  const raw = ICONS[name] ?? ICONS[`icon_${name}`] ?? '';
  const [n] = useState(() => ++seq);
  const svg = useMemo(() => [...raw.matchAll(/id="([^"]+)"/g)].map(m => m[1])
    .reduce((s, id) => s.split(`id="${id}"`).join(`id="${id}-${n}"`).split(`url(#${id})`).join(`url(#${id}-${n})`), raw), [raw, n]);
  return <span className="rise-icon" aria-hidden="true" style={size ? { width: size, height: size } : undefined} dangerouslySetInnerHTML={{ __html: svg }} />;
});
