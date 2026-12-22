// Files panel (PARITY G2, G3, G4): the brain's /files page in an iframe, kept after the first open (classic fframe).
// files.html reads its colours from the parent's --bg, --fg, ... and calls parent.riseAttachPath / parent.riseFiles.
// Those names are set on the iframe here (syncColours), since the app uses Astryx tokens.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { t } from '../i18n';
import { themeMode } from '../theme/useThemeMode';
import { gState } from './state';
import { Grip } from './Grip';

const styles = stylex.create({
  panel: {
    flex: '0 1 auto',
    width: 'var(--rise-panel-w, min(46vw, 640px))',
    position: 'relative',
    minWidth: 340,
    height: '100%',
    boxSizing: 'border-box',
    backgroundColor: 'var(--color-background-surface)',
    zIndex: 25,
    // Classic .fpanel border-left (index.html L80). A box-shadow line, not a border: the Astryx reset layer sets every
    // border to 0 and beats StyleX border values on this element (see global.css note); box-shadow is not reset.
    '@media (min-width: 901px)': { boxShadow: 'inset 1px 0 0 var(--color-border)', maxWidth: 'calc(100vw - 360px)' },
    '@media (max-width: 900px)': { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: 'auto', height: 'auto', maxWidth: 'none', minWidth: 0 },
  },
  hidden: { display: 'none' },
  frame: { width: '100%', height: '100%', borderWidth: 0, display: 'block' },
});

// Token -> the variable names files.html expects (its own :root defaults are replaced by these inline values).
const MAP: Array<[string, string]> = [
  ['--bg', '--color-background-surface'],
  ['--fg', '--color-text-primary'],
  ['--line', '--color-border'],
  ['--mute', '--color-text-secondary'],
  ['--hover', '--color-background-muted'],
  ['--bubble', '--rise-bubble'],
];

// files.html re-reads the colours each time riseFilesShown runs, so set them on the iframe document first.
function syncColours(from: HTMLElement | null, frame: HTMLIFrameElement | null): void {
  const doc = frame?.contentDocument;
  if (!from || !doc) return;
  const cs = getComputedStyle(from);
  doc.documentElement.style.colorScheme = cs.colorScheme || 'light';   // the tokens are light-dark(): they follow this
  for (const [name, token] of MAP) {
    const v = cs.getPropertyValue(token).trim();
    if (v) doc.documentElement.style.setProperty(name, v);
  }
}

function shown(frame: HTMLIFrameElement | null, at?: string): void {
  (frame?.contentWindow as { riseFilesShown?: (at?: string) => void } | null)?.riseFilesShown?.(at);
}

export function FilesPanel() {
  const open = gState.useStore(s => s.filesOpen);
  const started = gState.useStore(s => s.filesStarted);
  const mode = themeMode.useStore(s => s.mode);
  const at = gState.useStore(s => s.filesAt);
  const panel = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  // Opening again (or a theme change while open): update colours and let files.html show itself.
  useEffect(() => {
    if (!open || !started) return;
    syncColours(panel.current, frame.current);
    shown(frame.current);
  }, [open, started, mode]);
  useEffect(() => { if (open && at) shown(frame.current, at.path); }, [at]);

  return (
    <div ref={panel} {...stylex.props(styles.panel, !open && styles.hidden)}>
      <Grip />
      {started && (
        <iframe
          ref={frame}
          src="/files"
          title={t('파일')}
          {...stylex.props(styles.frame)}
          onLoad={() => {
            syncColours(panel.current, frame.current);
            shown(frame.current, at?.path);
          }}
        />
      )}
    </div>
  );
}
