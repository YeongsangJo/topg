// Usage popover under the header button (classic L2054-2105; button L633-637). Claude windows and Codex limits.
// Loads when the button is hovered or pressed, never on a timer. Codex is asked at most once a minute (classic L2088).
// Hover opens it, a press pins it; leaving (when not pinned), an outside press or Esc closes it.
import * as stylex from '@stylexjs/stylex';
import { useLayoutEffect, useState } from 'react';
import { createStore } from '../state/store';
import { Icon } from '../components/Icon';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { getUsage, getCodexUsage } from '../api/endpoints';
import { useShellEvent } from '../bridge/useShellEvent';
import { registerHeaderAction } from './headerActions';
import { t, pick, pickf } from '../i18n';
import { KO, LOCALE } from '../config';

interface ClaudeWindow { utilization?: number; resetsAt?: number }
interface ClaudeUsage { at?: number; windows?: Record<string, ClaudeWindow> }
interface CodexWindow { windowDurationMins?: number; usedPercent?: number; resetsAt?: number }
interface CodexUsage {
  primary?: CodexWindow | null;
  secondary?: CodexWindow | null;
  credits?: { balance?: string | number; unlimited?: boolean } | null;
  planType?: string;
}

interface UsageModel {
  open: boolean;
  pinned: boolean;
  claude: ClaudeUsage | null;
  codex: CodexUsage | null;
  codexAt: number;      // last Codex answer (0 = none yet)
  codexAsk: number;     // last Codex request (client throttle, one a minute)
  claudeBusy: boolean;
}

export const usage = createStore<UsageModel>({
  open: false, pinned: false, claude: null, codex: null, codexAt: 0, codexAsk: 0, claudeBusy: false,
});

// Classic WINDOW labels (L2057). Keys are the Claude usage window names.
const WINDOW_LABEL: Record<string, string> = {
  five_hour: '5시간 한도',
  seven_day: '주간 한도',
  seven_day_opus: '주간 한도 (Opus)',
  seven_day_sonnet: '주간 한도 (Sonnet)',
  overage: '추가 사용',
};

function setCodex(r: unknown): void {
  const v = (r as { rateLimits?: CodexUsage } | null)?.rateLimits ?? (r as CodexUsage | null) ?? null;
  usage.set({ codex: v, codexAt: Date.now() });
}

// Classic loadUsage (L2087-2099): the Codex ask is throttled to a minute; Claude is asked each time (the server
// refreshes at most every five minutes).
export function loadUsage(): void {
  const s = usage.get();
  if (Date.now() - s.codexAsk > 60000) {
    usage.set({ codexAsk: Date.now() });
    getCodexUsage().then(setCodex).catch(() => setCodex(null));
  }
  if (s.claudeBusy) return;
  usage.set({ claudeBusy: true });
  getUsage(true)
    .then(c => usage.set({ claude: (c as ClaudeUsage) ?? null }))
    .catch(() => undefined)
    .finally(() => usage.set({ claudeBusy: false }));
}

function toggleUsage(): void {
  const s = usage.get();
  if (s.open && s.pinned) {
    usage.set({ open: false, pinned: false });
    return;
  }
  usage.set({ open: true, pinned: true });
  loadUsage();
}

// The header button is drawn by HeaderActions; it carries this label.
const USAGE_LABEL = '구독 사용량';
const DISPLAY = '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif';
const usageHead = { margin: '0 0 10px', fontSize: 13, fontWeight: 600, fontFamily: DISPLAY } as const;

registerHeaderAction('usage', { run: toggleUsage });
let lastPressed = false;
usage.subscribe(() => {
  const open = usage.get().open;
  if (open !== lastPressed) {
    lastPressed = open;
    registerHeaderAction('usage', { pressed: open });
  }
});

function isUsageButton(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  return el.closest('button')?.getAttribute('aria-label') === t(USAGE_LABEL);
}
function inPopover(el: EventTarget | null): boolean {
  return el instanceof Element && !!el.closest('[data-usage-pop]');
}

// Hover and outside-press handling for the header button and the popover (document level: the button is not ours).
if (typeof document !== 'undefined') {
  document.addEventListener('mouseover', e => {
    if (!isUsageButton(e.target)) return;
    if (!usage.get().open) usage.set({ open: true });
    loadUsage();
  });
  document.addEventListener('mouseout', e => {
    if (!(isUsageButton(e.target) || inPopover(e.target))) return;
    const to = e.relatedTarget;
    if (isUsageButton(to) || inPopover(to)) return;
    if (!usage.get().pinned) usage.set({ open: false });
  });
  document.addEventListener('click', e => {
    if (isUsageButton(e.target) || inPopover(e.target)) return;
    if (usage.get().open) usage.set({ open: false, pinned: false });
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && usage.get().open) usage.set({ open: false, pinned: false });
  });
}

function agoText(at: number): string {
  const m = Math.round((Date.now() / 1000 - at) / 60);
  if (m < 1) return pick('방금', 'just now');
  if (m < 60) return pickf('{m}분 전', '{m} min ago', { m });
  return pickf('{h}시간 전', '{h} h ago', { h: Math.round(m / 60) });
}

function resetText(at?: number): string {
  if (!at) return '';
  const left = at - Date.now() / 1000;
  const n = left < 3600 ? Math.max(1, Math.round(left / 60)) : left < 86400 ? Math.round(left / 3600) : Math.round(left / 86400);
  const unit = left < 3600 ? ['{n}분', '{n} min'] : left < 86400 ? ['{n}시간', '{n} h'] : ['{n}일', '{n} d'];
  const when = new Date(at * 1000).toLocaleString(LOCALE, {
    month: KO ? 'numeric' : 'short', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit',
  });
  const ago = pickf(unit[0], unit[1], { n });
  return pickf('{when} 초기화 ({ago} 뒤)', 'resets {when} (in {ago})', { when, ago });
}

const styles = stylex.create({
  // Classic .usage-pop (CSS L290): 320 wide under the header button, 14 px padding, 6 px corners (the !important list).
  pop: {
    position: 'fixed',
    top: 52,
    width: 'min(320px, calc(100vw - 24px))',
    boxSizing: 'border-box',
    backgroundColor: 'var(--color-background-popover)',
    color: 'var(--color-text-primary)',
    borderRadius: 6,
    boxShadow: '0 8px 30px var(--rise-pop-ink), 0 0 0 1px var(--rise-pop-ring-ink)',
    paddingBlock: 14,
    paddingInline: 16,
    fontSize: 13,
    lineHeight: 1.7,
    zIndex: 45,
    // A transparent bridge up to the header button, so the pointer can cross the gap without closing it.
    '::before': { content: '""', position: 'absolute', top: -10, left: 0, right: 0, height: 10 },
  },
  svc: { paddingBlock: 10, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  svcFirst: { paddingTop: 0, borderTop: 0 },
  name: { display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 8, fontFamily: DISPLAY },
  small: { marginLeft: 'auto', fontWeight: 400, fontSize: '0.8333em', color: 'var(--color-text-secondary)', fontFamily: 'inherit' },
  // Classic .avatar (CSS L262-266): a 20 px tile with the company mark in it, tinted per company.
  avatar: {
    width: 20,
    height: 20,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 'none',
    color: 'var(--rise-av-claude-ink)',
    backgroundColor: 'var(--rise-av-claude-bg)',
  },
  avatarGpt: { color: 'var(--rise-av-gpt-ink)', backgroundColor: 'var(--rise-av-gpt-bg)' },
  row: { marginBlock: '6px 2px' },
  rowTop: { display: 'flex', justifyContent: 'space-between', gap: 8 },
  rowLabel: { fontWeight: 500 },
  bar: { marginBlock: '5px 3px' },
  muted: { fontSize: 12, color: 'var(--color-text-secondary)' },
});

// Bar colour (classic usageRow L2069): 85% and up red, 60% and up orange, else green (Astryx ProgressBar variants).
function barVariant(used: number): 'error' | 'warning' | 'success' {
  if (used >= 85) return 'error';
  if (used >= 60) return 'warning';
  return 'success';
}

function UsageRow({ label, usedPct, resetsAt }: { label: string; usedPct: number; resetsAt?: number }) {
  const used = Math.max(0, Math.min(100, Math.round(usedPct)));
  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.rowTop)}>
        <span {...stylex.props(styles.rowLabel)}>{label}</span>
        <span>
          <b style={{ fontWeight: 500 }}>{100 - used}%</b> {t('남음')}
        </span>
      </div>
      <div {...stylex.props(styles.bar)}>
        <ProgressBar value={used} max={100} variant={barVariant(used)} label={label} isLabelHidden />
      </div>
      <div {...stylex.props(styles.muted)}>
        {used}% {t('사용')}{resetsAt ? ` · ${resetText(resetsAt)}` : ''}
      </div>
    </div>
  );
}

function onCodexPush(r: unknown): void {
  setCodex(r);
}

export function UsagePopover() {
  useShellEvent('riseCodexUsage', onCodexPush);
  const open = usage.useStore(s => s.open);
  const claude = usage.useStore(s => s.claude);
  const codex = usage.useStore(s => s.codex);
  const codexAt = usage.useStore(s => s.codexAt);
  // Classic .usage-pop sits under its button (right: 0 of the button's wrapper), so its right edge follows the button.
  const [right, setRight] = useState(12);
  useLayoutEffect(() => {
    if (!open) return;
    const b = document.querySelector(`button[aria-label="${t(USAGE_LABEL)}"]`);
    if (b) setRight(Math.max(0, Math.round(window.innerWidth - b.getBoundingClientRect().right)));
  }, [open]);
  if (!open) return null;

  const wins = Object.entries(claude?.windows ?? {});
  const plan = codex?.planType
    ? (codex.planType === 'prolite' ? 'Pro Lite' : codex.planType[0].toUpperCase() + codex.planType.slice(1))
    : '';
  const limitLabel = (mins: number) =>
    mins === 300 ? t('5시간 한도') : mins === 10080 ? t('주간 한도') : pickf('{h}시간 한도', '{h}-hour limit', { h: Math.round(mins / 60) });
  const codexWins = [codex?.primary, codex?.secondary].filter((w): w is CodexWindow => !!w);

  return (
    <Card data-usage-pop role="dialog" aria-label={t(USAGE_LABEL)} xstyle={styles.pop} style={{ right }} padding={0}>
      {/* Inline: the Astryx reset sets h5 size and margin above StyleX (classic .usage-pop h5, 13 px). */}
      <Heading level={5} style={usageHead}>{t('Usage')}</Heading>

      <div {...stylex.props(styles.svc, styles.svcFirst)}>
        <div {...stylex.props(styles.name)}>
          <span {...stylex.props(styles.avatar)}><Icon name="claude" size={12} /></span>
          Claude
          {claude?.at ? <span {...stylex.props(styles.small)}>{pickf('{ago} 기준', 'as of {ago}', { ago: agoText(claude.at) })}</span> : null}
        </div>
        {wins.length
          ? wins.map(([k, w]) => (
              <UsageRow
                key={k}
                label={k === 'seven_day_opus' ? `${t('주간 한도')} (Opus)` : k === 'seven_day_sonnet' ? `${t('주간 한도')} (Sonnet)` : t(WINDOW_LABEL[k] ?? k)}
                usedPct={(w.utilization ?? 0) * 100}
                resetsAt={w.resetsAt}
              />
            ))
          : <div {...stylex.props(styles.muted)}>{claude ? t('아직 없음') : t('불러오는 중…')}</div>}
      </div>

      <div {...stylex.props(styles.svc)}>
        <div {...stylex.props(styles.name)}>
          <span {...stylex.props(styles.avatar, styles.avatarGpt)}><Icon name="openai" size={12} /></span>
          Codex
          {plan ? <span {...stylex.props(styles.small)}>{`ChatGPT ${plan}`}</span> : null}
        </div>
        {!codex
          ? <div {...stylex.props(styles.muted)}>{codexAt ? t('연결 안 됨') : t('불러오는 중…')}</div>
          : <>
              {codexWins.map((w, i) => (
                <UsageRow key={i} label={limitLabel(w.windowDurationMins ?? 0)} usedPct={w.usedPercent ?? 0} resetsAt={w.resetsAt} />
              ))}
              {codex.credits?.balance && !codex.credits.unlimited
                ? <div {...stylex.props(styles.muted, styles.row)}>
                    {t('크레딧')} {Math.floor(Number(codex.credits.balance)).toLocaleString(LOCALE)}
                  </div>
                : null}
            </>}
      </div>
    </Card>
  );
}
