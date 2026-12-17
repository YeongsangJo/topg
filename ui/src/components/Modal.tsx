// Modal over a backdrop (classic .modal-bg + .modal, index.html L376-377): top-aligned 12vh down, centred, 6px corners,
// no padding (the body sets its own), Escape and an outside click close it.
// Built on Astryx Dialog. Children are the body. Usage:
//   <Modal isOpen={open} onClose={() => setOpen(false)} title="아카이브" width={420}>…</Modal>
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Dialog } from '@astryxdesign/core/Dialog';
import { Heading } from '@astryxdesign/core/Heading';
import { t } from '../i18n';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;     // Korean source string, shown as the heading
  ariaLabel?: string; // accessible name when the body draws its own heading (title not shown)
  width?: number | string;
  children: ReactNode;
}

// Left and right at 0 with an explicit width: the auto side margins centre the box (Dialog's own position sets margin 0).
const styles = stylex.create({
  dialog: {
    marginInline: 'auto',
    '--_dialog-radius': '6px',   // classic .modal radius (index.html L512, !important)
    overflow: 'hidden',
  },
  head: { paddingBlockStart: 23, paddingInline: 22 },
});

// Heading, classic .modal h3 (font list at index.html L32, English .05em at L33). Inline: the reset layer beats StyleX on h3.
const titleReset = {
  margin: 0,
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif',
  fontSize: 17,
  fontWeight: 700,
  lineHeight: 1.3,
  letterSpacing: 'normal',   // classic .modal h3 in English (index.html L33)
} as const;

export function Modal({ isOpen, onClose, title, ariaLabel, width = 560, children }: ModalProps) {
  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={open => { if (!open) onClose(); }}
      purpose="info"
      width={width}
      padding={0}
      position={{ top: '12vh', start: 0, end: 0 }}
      xstyle={styles.dialog}
      style={{
        backgroundColor: 'var(--color-background-popover)',   // classic .modal = var(--menu) (#2f2f2f dark), not the page surface
        boxShadow: '0 8px 30px var(--rise-pop-ink), 0 0 0 1px var(--rise-pop-ring-ink)',   // classic --pop (index.html L16-17)
      }}   // inline: Dialog's own background and shadow win over xstyle
      aria-label={ariaLabel ?? (title ? t(title) : undefined)}
    >
      {title && (
        <div {...stylex.props(styles.head)}>
          <Heading level={3} style={titleReset}>{t(title)}</Heading>
        </div>
      )}
      {children}
    </Dialog>
  );
}
