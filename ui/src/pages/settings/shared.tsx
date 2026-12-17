// Small pieces every settings tab uses: a card of rows, a labelled row, and the tab's Save button.
// Classic .set .row / .card / .set-acts (index.html L315-334, L483-506) and the save states (L1983-2015).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Card as AstryxCard } from '@astryxdesign/core/Card';
import { t } from '../../i18n';
import { LANG } from '../../config';
import { pillFont, pillXs, rowXs } from '../plugins/pill';
import { showToast } from '../../components/Toast';

const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

export const styles = stylex.create({
  // Page title (Antigravity): 18 px, semibold, sentence case, no rule under it.
  title: {
    marginTop: 8, marginBottom: 18, marginLeft: 'auto', marginRight: 'auto',
    fontFamily: sans,
    fontSize: 18, fontWeight: 600, letterSpacing: 'normal', lineHeight: 1.4,
    color: 'var(--color-text-primary)',
    minWidth: 0, overflowWrap: 'anywhere',
  },
  titleEn: {},
  // Grouped card of rows (Antigravity settings): 1 px line border, 12 px corners.
  card: {
    borderRadius: 12,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    overflow: 'hidden',
    minWidth: 0,
  },
  // Classic .page .set .card .row (L501-502): 11px 16px, 54px minimum, 1px rule above (none on the first row).
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    gap: 16,
    '@media (max-width: 760px)': { flexWrap: 'wrap', rowGap: 8 },
    minHeight: 50,
    paddingBlock: 9,
    paddingInline: 14,
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)',
    fontSize: 13,
    minWidth: 0,
    boxSizing: 'border-box',
    ':first-child': { borderTopWidth: 0 },
  },
  // Classic narrow rule (L583-584): on screens 760 and below the row wraps and the label takes the full line.
  labelEn: {},
  label: { flex: 'none', minWidth: 0, overflowWrap: 'anywhere', fontFamily: sans, fontWeight: 500, lineHeight: 1.5, color: 'var(--color-text-primary)', '@media (max-width: 760px)': { flex: '1 1 auto', whiteSpace: 'normal' } },
  small: { display: 'block', marginTop: 1, fontFamily: sans, fontWeight: 400, fontSize: 12, lineHeight: 1.5, color: 'var(--color-text-secondary)', letterSpacing: 0 },
  labelGrow: { flex: '1 1 0' },   // a row with a second line of help text: the text wraps, the control keeps its size
  controlKeep: { flex: 'none' },
  control: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8, flex: '0 1 auto', minWidth: 0, maxWidth: '100%' },
  // Classic .set-acts (L442, L503): the tab's save button sits on the right under the card.
  actions: { display: 'flex', justifyContent: 'flex-end', marginTop: 14 },
  stack: { display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 },
  danger: { color: 'var(--color-error)' },
  muted: { color: 'var(--color-text-secondary)' },
  state: { fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere', minWidth: 0 },
});

export function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// A div with role heading: Astryx's reset sets h3 font and size in a layer that outranks StyleX in dev.
export function SettingsTitle({ children }: { children: string }) {
  return <div role="heading" aria-level={3} {...stylex.props(styles.title, LANG === 'en' && styles.titleEn)}>{t(children)}</div>;
}

// The classic bordered card on the Astryx card (transparent, flat, no inner padding: the rows bring their own).
export function Card({ children }: { children: ReactNode }) {
  return <AstryxCard variant="transparent" padding={0} xstyle={styles.card} className="rise-set-card">{children}</AstryxCard>;
}

// Classic .pill (34px, 12px bold capitals) on the Astryx button: used outside a settings row (status bars, the save line).
export function PillButton({ variant = 'secondary', label, onClick, isDisabled }: {
  variant?: 'primary' | 'secondary'; label: string; onClick?: () => void; isDisabled?: boolean;
}) {
  const xs = variant === 'primary' ? pillXs.primary : pillXs.secondary;
  return (
    <Button variant={variant === 'primary' ? 'primary' : 'secondary'} size="sm" label={label} xstyle={xs} style={pillFont}
      isDisabled={isDisabled} onClick={onClick} />
  );
}

// Classic buttons inside a row (.page .set .row .pill, index.html L504-507): 30px, 13px, the Astryx button restyled.
export function RowButton({ variant = 'secondary', label, onClick, isDisabled }: {
  variant?: 'primary' | 'secondary' | 'danger'; label: string; onClick?: () => void; isDisabled?: boolean;
}) {
  const xs = variant === 'primary' ? rowXs.primary : variant === 'danger' ? rowXs.danger : rowXs.secondary;
  return (
    <Button variant={variant === 'primary' ? 'primary' : 'secondary'} size="sm" label={label} xstyle={xs} style={pillFont}
      isDisabled={isDisabled} onClick={onClick} />
  );
}

// One line: label on the left, control on the right. Narrow widths wrap the control under the label.
// `tag` sits after the label text on the same line (the classic main-brain badge, L1892).
export function Row({ label, small, tag, children }: { label: string; small?: string; tag?: ReactNode; children?: ReactNode }) {
  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.label, LANG === 'en' && styles.labelEn, !!small && styles.labelGrow)}>
        {t(label)}
        {tag}
        {small && <small {...stylex.props(styles.small)}>{t(small)}</small>}
      </div>
      {children && <div {...stylex.props(styles.control, !!small && styles.controlKeep)}>{children}</div>}
    </div>
  );
}

// The tab's Save button. States follow classic: 저장 → 저장하는 중… → 저장 완료 ✓ (1.6 s) → 저장.
// Failure shows the toast "저장 실패: …" and returns to 저장. The 1.6 s is only the label, not a data refresh.
export function SaveButton({ onSave, disabled }: { onSave: () => Promise<void>; disabled?: boolean }) {
  const [phase, setPhase] = useState<'idle' | 'busy' | 'done'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const click = async () => {
    if (phase === 'busy') return;
    setPhase('busy');
    try {
      await onSave();
      showToast(t('저장 완료'));
      setPhase('done');
      timer.current = setTimeout(() => setPhase('idle'), 1600);
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
      setPhase('idle');
    }
  };
  const label = phase === 'busy' ? '저장하는 중…' : phase === 'done' ? '저장 완료 ✓' : '저장';
  return (
    <div {...stylex.props(styles.actions)}>
      <Button variant="primary" size="sm" label={t(label)} xstyle={pillXs.primary} style={pillFont} isDisabled={disabled || phase === 'busy'} onClick={() => void click()} />
    </div>
  );
}
