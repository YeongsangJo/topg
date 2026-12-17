// Icons that the shared icon set (components/icons.ts) does not have. Static trusted SVG strings only.
import * as stylex from '@stylexjs/stylex';
import { memo } from 'react';
import { styles } from './styles';

export const PLUS_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
export const MIC_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

// Memoised for the same reason as Icon: no innerHTML reset on every composer render.
export const Glyph = memo(function Glyph({ markup }: { markup: string }) {
  return <span {...stylex.props(styles.svg)} aria-hidden="true" dangerouslySetInnerHTML={{ __html: markup }} />;
});
