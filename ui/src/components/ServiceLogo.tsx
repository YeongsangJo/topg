// A service's logo from /icons, drawn alone: no tile, circle or ring behind it (owner rule, 2026-12-22).
// One-colour black logos would vanish on the dark theme, so they are drawn as a mask in the text colour; the others keep
// their own colours.
const MONO = ['github', 'x', 'klutch', 'noca'];

export function ServiceLogo({ id, size }: { id: string; size: number }) {
  const url = `/icons/${id}.svg`;
  const box = { width: size, height: size, flex: 'none', display: 'block' } as const;
  if (!MONO.includes(id)) return <img src={url} alt="" style={{ ...box, objectFit: 'contain' }} />;
  const mask = `url(${url}) center / contain no-repeat`;
  return <span aria-hidden="true" data-logo={id} style={{ ...box, backgroundColor: 'var(--color-text-primary)', mask, WebkitMask: mask }} />;
}
