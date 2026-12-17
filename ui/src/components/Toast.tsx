import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Toast } from '@astryxdesign/core/Toast';
import { emitShell, onShell } from '../bridge/bus';

// Classic toast timing (CSS L386, function L809): one at a time, gone after 2.4 s. A new message replaces the old one.
// The card is the Astryx Toast; this wrapper only places it centred 110 px above the bottom, as classic does (Astryx's
// ToastViewport offers only the bottom corners). Any screen calls showToast(msg); a native shell calls window.riseToast(msg).
// Both end up in ToastLayer.
export function showToast(message: string): void {
  emitShell('riseToast', message);
}

const styles = stylex.create({
  wrap: {
    position: 'fixed',
    left: '50%',
    bottom: 110,
    transform: 'translateX(-50%)',
    zIndex: 70,
    maxWidth: 'calc(100vw - 32px)',
    boxSizing: 'border-box',
    pointerEvents: 'none',
    textAlign: 'center',
  },
});

const HIDE_MS = 2400;

// Mount once, inside the theme so the colours follow the active mode.
export function ToastLayer() {
  const [item, setItem] = useState<{ id: number; text: string } | null>(null);
  useEffect(() => onShell('riseToast', msg => setItem(prev => ({ id: (prev?.id ?? 0) + 1, text: msg }))), []);
  if (item == null) return null;
  return (
    <div role="status" aria-live="polite" {...stylex.props(styles.wrap)}>
      <Toast
        key={item.id}
        body={item.text}
        type="info"
        isAutoHide
        autoHideDuration={HIDE_MS}
        onDismiss={() => setItem(null)}
      />
    </div>
  );
}
