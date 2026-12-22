// Pieces of the first-run card: title, option card, dots and the navigation row (classic .ob CSS, L389-592 and 446-453, 506, 568-577).
// Colours are theme tokens (topgTheme.ts) and the accent (--hl, theme/accent.ts). The classic page forces black; this follows the theme.
import * as stylex from '@stylexjs/stylex';
import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { ToggleButton, ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { Card } from '@astryxdesign/core/Card';
import { SelectableCard } from '@astryxdesign/core/SelectableCard';
import { Icon } from '../../components/Icon';
import { KO, LANGS, LANG_NAMES, type Lang } from '../../config';
import { t } from '../../i18n';

export const DISPLAY = '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif';

// Button text colours and the title face go inline, and titles are not <h2> elements: the shared global.css rule
// `button { color: inherit }` and the Astryx reset (`h2 { font-size }`, `button { color }`) are unlayered and override StyleX
// classes (the Vite plugin puts StyleX in layers), so class-based values do not show.
export const textColor = {
  primary: { color: 'var(--color-text-primary)', fontFamily: DISPLAY },
  secondary: { color: 'var(--color-text-secondary)', fontFamily: DISPLAY },
} as const;

const s = stylex.create({
  title: {
    fontFamily: DISPLAY,
    fontWeight: 700,
    fontSize: 30,
    lineHeight: 1.3,
    letterSpacing: '.03em',
    textTransform: 'uppercase',
    margin: 0,
    marginBottom: 26,
    overflowWrap: 'break-word',
    whiteSpace: 'nowrap',
    minWidth: 0,
    '@media (max-width: 560px)': { fontSize: 24 },
  },
  titleEn: { letterSpacing: '.08em', fontSize: 26, '@media (max-width: 560px)': { fontSize: 20 } },
  titleWelcome: { fontSize: 40, lineHeight: 1.2, '@media (max-width: 560px)': { fontSize: 28 } },
  titleWelcomeEn: { fontSize: 34, letterSpacing: '.08em', '@media (max-width: 560px)': { fontSize: 24 } },
  opts: { display: 'grid', gap: 10 },
  opt: {
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    paddingBlock: 14,
    paddingInline: 16,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 4,
    backgroundColor: 'var(--color-background-card)',
    color: 'inherit',
    textAlign: 'left',
    width: '100%',
    boxSizing: 'border-box',
    cursor: 'pointer',
    minWidth: 0,
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
    ':disabled': { cursor: 'default' },
  },
  optStatic: { cursor: 'default', ':hover': { backgroundColor: 'var(--color-background-card)' } },
  optOn: { borderColor: 'var(--hl)', borderLeftWidth: 3, borderLeftStyle: 'solid', borderLeftColor: 'var(--hl)' },
  optRow: { display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, textAlign: 'start', color: 'var(--color-text-primary)' },
  ic: { width: 24, height: 24, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  // classic .ob .opt b (L400, L544): 15px/600 Porsche, body line height; EN .05em (L544), KO normal
  name: { display: 'block', fontFamily: DISPLAY, fontSize: 15, fontWeight: 600, lineHeight: 1.7, letterSpacing: 'normal', minWidth: 0, overflowWrap: 'anywhere' },
  nameEn: { letterSpacing: '.05em' },
  // classic: the .d span sits in a line box of the 16px body strut (27.2px), so the option is 53px of text
  sub: { display: 'block', color: 'var(--color-text-secondary)', fontSize: 13, lineHeight: '27.2px', minWidth: 0, overflowWrap: 'anywhere' },
  body: { flex: 1, minWidth: 0 },
  right: { marginLeft: 'auto', fontSize: 13, color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' },
  ok: { color: 'var(--hl)', fontWeight: 500 },
  kick: {
    fontFamily: DISPLAY,
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1,   // classic .ob-kick is font: 700 12px/1
    letterSpacing: '.24em',
    color: 'var(--color-text-secondary)',
    marginBottom: 16,
  },
  kickOn: { color: 'var(--hl)' },
  nameTag: { fontWeight: 400, fontSize: 'smaller', color: 'var(--color-text-secondary)', letterSpacing: 'normal' },
  // Narrow (560 px or less): the main button takes the full row below the dots (classic .ob .nav, L578-580).
  nav: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 26, minWidth: 0, flexWrap: 'wrap', '@media (max-width: 560px)': { rowGap: 14 } },
  grow: { flex: 1, minWidth: 8 },
  dots: { display: 'flex', gap: 4, flex: '0 1 auto', minWidth: 0, overflow: 'hidden' },
  dot: { flex: '0 1 16px', minWidth: 3, height: 3, backgroundColor: 'var(--color-border-emphasized)' },
  dotDone: { backgroundColor: 'var(--color-text-secondary)' },
  dotOn: { backgroundColor: 'var(--hl)' },
  // classic .ob .pill (L561-563): 40px high, 20px side padding, 3px corners, outline (back) or light fill (next)
  pill: {
    height: 40, paddingBlock: 0, paddingInline: 20, borderRadius: 3, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--rise-ob-line-strong)',
    backgroundColor: 'transparent', fontFamily: DISPLAY, fontSize: 12, textTransform: 'uppercase', letterSpacing: 'var(--rise-track, .08em)', fontWeight: 700, lineHeight: 1, flex: 'none',
  },
  pillNext: {
    height: 40, paddingBlock: 0, paddingInline: 20, borderRadius: 3, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-text-primary)', color: 'var(--color-background-surface)', fontFamily: DISPLAY, fontSize: 12, textTransform: 'uppercase', letterSpacing: 'var(--rise-track, .08em)', fontWeight: 700, lineHeight: 1, flex: 'none',
    '@media (max-width: 560px)': { flex: '1 1 100%', order: 9 },
  },
  ob: { marginBottom: 0 },
  err: { color: 'var(--color-error)', fontSize: 13 },
  steps: { marginTop: 14, paddingLeft: 20, color: 'var(--color-text-secondary)', fontSize: 13, lineHeight: 1.9 },
  stepsLi: { color: 'var(--color-text-secondary)' },
  logo: { width: 88, height: 88, borderRadius: '50%', marginBottom: 28, display: 'block', boxShadow: '0 0 0 1px var(--color-border), 0 0 0 6px var(--color-background-surface), 0 0 0 7px var(--hl)' },
  logoSmall: { width: 56, height: 56, borderRadius: '50%', marginBottom: 18, display: 'block' },
  // Seven languages: on a narrow screen the row wraps onto more lines instead of running off the left edge.
  langRow: { position: 'fixed', top: 22, right: 24, left: 24, display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2, '@media (max-width: 640px)': { top: 12, right: 12, left: 12 } },
  langBtn: {
    fontFamily: DISPLAY,
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '.12em',
    color: 'var(--color-text-secondary)',
    paddingBlock: 8,
    paddingInline: 10,
    borderWidth: 0,
    borderRadius: 3,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    ':hover': { color: 'var(--color-text-primary)' },
  },
  langOn: { color: 'var(--color-text-primary)', boxShadow: 'inset 0 -2px 0 var(--hl)' },
  field: { display: 'block', marginBottom: 16, minWidth: 0 },
  fieldBox: { width: '100%', boxSizing: 'border-box' },
  // classic .ob .field input (L411, L566): 9px 12px padding, 14px text, 4px corners (44px with the line height)
  fieldInput: { height: 44, paddingBlock: 9, paddingInline: 12, borderRadius: 4, boxSizing: 'border-box', width: '100%' },
  who: { display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 },
  av: {
    width: 96,
    height: 96,
    borderRadius: 4,
    backgroundColor: 'var(--color-background-muted)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: DISPLAY,
    fontSize: 36,
    fontWeight: 700,
    overflow: 'hidden',
    flex: 'none',
  },
  avImg: { width: '100%', height: '100%', objectFit: 'cover' },
  note: { color: 'var(--color-text-secondary)', fontSize: 14, lineHeight: 1.5 },
  loginBox: { marginTop: 10, padding: 14, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 4, backgroundColor: 'var(--color-background-card)', display: 'grid', gap: 10 },
  cardKey: { minWidth: 0 },
});

// Title with the classic font rules: Latin uses the display face; Korean falls back to the system font.
// Classic fitObTitle (L960-965): shrink the text until it fits the allowed lines (one line; the English welcome two).
const NO_REF = { current: null } as const;
export function ObTitle({ children, welcome = false, fit = true }: { children: string; welcome?: boolean; fit?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const maxLines = welcome && !KO ? 2 : 1;
  useFitLines(fit ? ref : (NO_REF as RefObject<HTMLDivElement | null>), maxLines, 14, [children]);
  return (
    <div
      ref={ref}
      role="heading"
      aria-level={2}
      style={{ fontFamily: DISPLAY, whiteSpace: welcome && !KO ? 'normal' : 'nowrap' }}
      {...stylex.props(
        s.title,
        !KO && !welcome && s.titleEn,
        welcome && s.titleWelcome,
        welcome && !KO && s.titleWelcomeEn,
      )}
    >
      {children}
    </div>
  );
}

// Shrinks the font (0.5 px steps, not below `min`) until the element has at most `maxLines` lines. Runs on mount, when the
// text changes, and when the element resizes (ResizeObserver only; no timers).
function useFitLines(ref: RefObject<HTMLElement | null>, maxLines: number, min: number, deps: unknown[]): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const run = () => {
      el.style.fontSize = '';
      const cs = getComputedStyle(el);
      let size = parseFloat(cs.fontSize);
      const lh = parseFloat(cs.lineHeight) || size * 1.3;
      // One line: the text does not wrap, so check its width. More lines: check the height.
      const over = () => (maxLines === 1 ? el.scrollWidth > el.clientWidth + 1 : Math.round(el.getBoundingClientRect().height / lh) > maxLines);
      while (over() && size > min) el.style.fontSize = `${(size -= 0.5)}px`;
    };
    run();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run);
    ro?.observe(el);
    document.fonts?.addEventListener?.('loadingdone', run);
    return () => {
      ro?.disconnect();
      document.fonts?.removeEventListener?.('loadingdone', run);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, maxLines, min, ...deps]);
}

// Option card (classic .opt): a button when it picks something, a plain row when it only shows state.
export function ObOption({ on = false, icon, name, nameTag, sub, right, onClick, disabled = false }: {
  on?: boolean;
  icon?: string;
  name: string;
  nameTag?: ReactNode;   // small text after the name, e.g. the main-brain marker (classic <small>, L1632)
  sub?: string;
  right?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  const inner = (
    <>
      {icon && <span {...stylex.props(s.ic)}><Icon name={icon} /></span>}
      <span {...stylex.props(s.body)}>
        <b {...stylex.props(s.name, !KO && s.nameEn)}>{name}{nameTag && <span {...stylex.props(s.nameTag)}>{nameTag}</span>}</b>
        {sub && <span {...stylex.props(s.sub)}>{sub}</span>}
      </span>
      {right && <span {...stylex.props(s.right)}>{right}</span>}
    </>
  );
  // Astryx cards: SelectableCard when it picks something (accent border when chosen), Card when it only shows state.
  const row = <span {...stylex.props(s.optRow)}>{inner}</span>;
  if (!onClick) return <Card padding={3} width="100%">{row}</Card>;
  return (
    <SelectableCard label={name} isSelected={on} isDisabled={disabled} onChange={() => onClick()} padding={3} width="100%">
      {row}
    </SelectableCard>
  );
}

export const optsStyle = s.opts;
export const fieldInputStyle = s.fieldInput;
export const stepsStyle = s.steps;
export const stepsLiStyle = s.stepsLi;
export const noteStyle = s.note;
export const errStyle = s.err;
export const fieldStyle = s.field;
export const loginBoxStyle = s.loginBox;

// Progress dots (classic .dots) and the "NN / NN" kicker.
export function ObKicker({ index, last }: { index: number; last: number }) {
  return (
    <div {...stylex.props(s.kick)}>
      <span {...stylex.props(s.kickOn)}>{String(index).padStart(2, '0')}</span> / {String(last).padStart(2, '0')}
    </div>
  );
}

export function ObNav({ count, index, back, next, nextDisabled = false, onBack, onNext, nextLabel }: {
  count: number;
  index: number;
  back: boolean;
  next: string;          // label (already translated)
  nextDisabled?: boolean;
  onBack?: () => void;
  onNext: () => void;
  nextLabel?: string;
}) {
  return (
    <div {...stylex.props(s.nav)}>
      {back && <Button label={t('이전')} variant="secondary" onClick={onBack} xstyle={s.pill} style={textColor.primary} />}
      <span {...stylex.props(s.grow)} />
      <div {...stylex.props(s.dots)} aria-hidden="true">
        {Array.from({ length: count }, (_, k) => (
          <i key={k} {...stylex.props(s.dot, k < index && s.dotDone, k === index && s.dotOn)} />
        ))}
      </div>
      <span {...stylex.props(s.grow)} />
      <Button label={nextLabel ?? next} variant="primary" isDisabled={nextDisabled} onClick={onNext} xstyle={s.pillNext} style={{ fontFamily: DISPLAY }} />
    </div>
  );
}

// Language switch in the welcome step (classic .ob-lang, L1563).
export function LangSwitch({ value, onPick }: { value: Lang; onPick: (v: Lang) => void }) {
  return (
    <ToggleButtonGroup label={t('언어')} value={value} onChange={v => { if (typeof v === 'string') onPick(v as Lang); }} xstyle={s.langRow}>
      {LANGS.map(v => (
        <ToggleButton key={v} label={LANG_NAMES[v]} value={v} xstyle={[s.langBtn, value === v && s.langOn]} style={value === v ? textColor.primary : textColor.secondary}>
          {LANG_NAMES[v]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

export function Logo({ small = false }: { small?: boolean }) {
  return <img src="/logo.png" alt="" {...stylex.props(small ? s.logoSmall : s.logo)} />;
}

export const whoStyle = s.who;
export const avStyle = s.av;
export const avImgStyle = s.avImg;
export const cardKeyStyle = s.cardKey;
export const fieldBoxStyle = s.fieldBox;
export const ob = s.ob;
