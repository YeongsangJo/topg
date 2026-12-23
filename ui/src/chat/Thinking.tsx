// The thinking fold: "생각" above an answer. Saved answers open closed; the live row (a running turn) opens and grows as the
// model streams it. Claude only: the SDK sends summarized thinking text (agent.py thinking_delta). Muted text, like Claude's app.
import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { t } from '../i18n';
import { useKept } from '../lib/kept';

const shimmer = stylex.keyframes({
  from: { backgroundPosition: '100% 0' },
  to: { backgroundPosition: '-100% 0' },
});

const s = stylex.create({
  summary: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 14,
    color: 'var(--color-text-secondary)',
    cursor: 'pointer',
    listStyle: 'none',
    ':hover': { color: 'var(--color-text-primary)' },
  },
  label: { color: 'var(--color-text-secondary)' },
  running: {
    backgroundImage: 'linear-gradient(90deg, var(--color-text-secondary) 30%, var(--color-text-primary) 50%, var(--color-text-secondary) 70%)',
    backgroundSize: '200% 100%',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
    animationName: shimmer,
    animationDuration: '1.6s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  },
  body: {
    marginTop: 6,
    marginBottom: 6,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftStyle: 'solid',
    borderLeftColor: 'var(--color-border)',
    fontSize: 14,
    lineHeight: 1.7,
    color: 'var(--color-text-secondary)',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    minWidth: 0,
  },
});

export function ThinkFold({ text, live = false, fold }: { text: string; live?: boolean; fold?: string }) {
  const own = useId();
  const [open, setOpen] = useKept(`fold:${fold ?? own}`, live);
  if (!text.trim()) return null;
  return (
    <Collapsible
      isOpen={open}
      onOpenChange={setOpen}
      chevronPosition="start"
      className="rise-fold"
      trigger={<span {...stylex.props(live ? s.running : s.label)}>{t('생각')}</span>}
    >
      <div {...stylex.props(s.body)}>{text.trim()}</div>
    </Collapsible>
  );
}
