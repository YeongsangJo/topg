// Shared frame of the Tasks, Plugins, Archive, Projects and War Room pages (Antigravity look): a centred column,
// the title top left in the system font (sentence case, no rule under it), actions as pills on the right,
// and a plain left-aligned empty line.
import * as stylex from '@stylexjs/stylex';
// StyleX resolves only local constants inside stylex.create, so the system font stack is written here.
const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

export const pageStyles = stylex.create({
  page: { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' },
  inner: {
    maxWidth: 880,
    marginInline: 'auto',
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    boxSizing: 'border-box',
    paddingTop: 30,
    paddingBottom: 72,
    paddingInline: 16,
    '@media (min-width: 761px)': { paddingInline: 32 },
  },
  head: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, minHeight: 32, marginBottom: 20, flexWrap: 'wrap' },
  // A div, not h2: Astryx's reset styles every h2 in a layer that outranks StyleX.
  title: {
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 'auto',
    fontFamily: sans,
    fontSize: 20,
    fontWeight: 600,
    lineHeight: 1.4,
    letterSpacing: 'normal',
    textTransform: 'none',
    color: 'var(--color-text-primary)',
    whiteSpace: 'nowrap',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  empty: { fontFamily: sans, fontSize: 14, fontWeight: 500, lineHeight: 1.5, color: 'var(--color-text-primary)', textAlign: 'left', paddingTop: 28, paddingBottom: 28 },
  // Section label inside a page (Antigravity "Google Workspace"): 15 px semibold.
  section: { fontFamily: sans, fontSize: 15, fontWeight: 600, lineHeight: 1.4, color: 'var(--color-text-primary)', marginTop: 8, marginBottom: 8 },
});

// Pill search field (Antigravity "Search customizations…"). Inline style on the TextInput control: Astryx's own field
// classes sit in a layer above StyleX, so a controlXstyle radius or fill does not show.
export const searchPill = { height: 34, borderRadius: 999, paddingInline: 14, backgroundColor: 'var(--rise-composer)' } as const;
