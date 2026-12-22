// Confirm dialog (PARITY F15, classic confirmBox L1161-1165): a .modal with a .confirm body: title, optional line,
// Cancel then the action. Outside click and Escape cancel (the Astryx AlertDialog does not dismiss on outside click,
// so this stays on Modal, which is Astryx Dialog).
// Use imperatively:  if (await confirmAction({title: '삭제할까?', text: '…', ok: '삭제', danger: true})) …
// Mount <ConfirmHost /> once inside the theme (AppShell does this).
import { useEffect } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { createStore } from '../state/store';
import { t } from '../i18n';
import { Modal } from './Modal';
import { routes } from '../state/route';

export interface ConfirmOptions {
  title: string;     // Korean source string
  text?: string;     // optional second line
  ok: string;        // action label, Korean source string
  danger?: boolean;  // accepted for callers; the action is red in every confirm, as classic confirmBox is (L1163)
  calm?: boolean;    // nothing is lost by it (push, update): the plain main button instead of red
  check?: string;    // optional checkbox under the text, off at first (read it with confirmCheck)
}

interface Pending { opts: ConfirmOptions; resolve: (ok: boolean) => void }
const pending = createStore<{ current: Pending | null; checked: boolean }>({ current: null, checked: false });

// Resolves true when the action is pressed, false on Cancel, Esc or outside click. A second call cancels the first.
export function confirmAction(opts: ConfirmOptions): Promise<boolean> {
  return new Promise(resolve => {
    pending.get().current?.resolve(false);
    pending.set({ current: { opts, resolve }, checked: false });
  });
}

// confirmAction with a checkbox: null when cancelled, else whether the box was ticked.
export async function confirmCheck(opts: ConfirmOptions & { check: string }): Promise<boolean | null> {
  let checked = false;
  const unsub = pending.subscribe(() => { const s = pending.get(); if (s.current) checked = s.checked; });
  const ok = await confirmAction(opts);
  unsub();
  return ok ? checked : null;
}

function settle(ok: boolean): void {
  const cur = pending.get().current;
  pending.set({ current: null, checked: false });
  cur?.resolve(ok);
}

// Confirm title: classic .modal .confirm h3 (font list at L32, English .05em at L33). Inline: the Astryx reset layer
// sets the heading size and margin above StyleX.
const titleReset = {
  margin: '0 0 12px',
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif',
  fontSize: 17,
  fontWeight: 700,
  lineHeight: 1.6,
  letterSpacing: 'normal',
} as const;

const styles = stylex.create({
  body: { paddingBlock: 20, paddingInline: 22 },
  text: { fontSize: 14, lineHeight: 1.6, color: 'var(--color-text-secondary)' },
  row: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
  check: { display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 20px', fontSize: 14, lineHeight: 1.6, color: 'var(--color-text-primary)', cursor: 'pointer' },
});

export function ConfirmHost() {
  const cur = pending.useStore(s => s.current);
  const checked = pending.useStore(s => s.checked);
  const route = routes.useStore(s => s.route);
  // Moving to another screen (back, a shortcut, a link) answers "cancel": the question belongs to the screen it came from.
  useEffect(() => { if (pending.get().current) settle(false); }, [route]);
  // Classic focuses the action button (confirmBox L1165): focus the last button (the action) once the dialog is open.
  useEffect(() => {
    if (!cur) return;
    requestAnimationFrame(() => document.querySelector<HTMLElement>('dialog[open] button:last-of-type')?.focus());
  }, [cur]);
  return (
    <Modal isOpen={!!cur} onClose={() => settle(false)} ariaLabel={cur ? t(cur.opts.title) : undefined} width={560}>
      {cur && (
        <div {...stylex.props(styles.body)}>
          <Heading level={3} style={titleReset}>{t(cur.opts.title)}</Heading>
          {cur.opts.text && <Text as="p" xstyle={styles.text} style={{ margin: cur.opts.check ? '0 0 12px' : '0 0 20px' }}>{t(cur.opts.text)}</Text>}
          {cur.opts.check && (
            <label {...stylex.props(styles.check)}>
              <input type="checkbox" checked={checked} onChange={e => pending.set({ ...pending.get(), checked: e.target.checked })} />
              {t(cur.opts.check)}
            </label>
          )}
          <div {...stylex.props(styles.row)}>
            <Button label={t('취소')} variant="secondary" onClick={() => settle(false)} />
            <Button label={t(cur.opts.ok)} variant={cur.opts.calm ? 'primary' : 'destructive'} onClick={() => settle(true)} />
          </div>
        </div>
      )}
    </Modal>
  );
}
