// Small pieces shared by the thread: the speaker line (who said it), the note line, and the thinking line.
// Classic: whoHtml and avatar (L1002-1003... L937), `.note` (L265-266), `.thinking` and `.dot` (L180-181).
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { ChatSystemMessage } from '@astryxdesign/core/Chat';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Link } from '@astryxdesign/core/Link';
import { pick } from '../i18n';
import { BrandMark } from '../components/BrandMark';

// Classic `@keyframes shimmer` (L173). The pulsing dot is a StatusDot.
const shimmer = stylex.keyframes({
  from: { backgroundPosition: '100% 0' },
  to: { backgroundPosition: '-100% 0' },
});

const s = stylex.create({
  // Classic `.who` (L32, L51-52): the display font, 14 px, and a `small` at the browser's smaller size (11.67 px).
  who: { display: 'flex', alignItems: 'center', gap: 8, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif', fontSize: 14, fontWeight: 600 },
  whoSub: { fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', fontSize: 'smaller', fontWeight: 400, color: 'var(--color-text-secondary)' },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 'none',
    fontSize: 12,
    fontWeight: 700,
    overflow: 'hidden',
    color: 'var(--color-text-primary)',   // the mark alone, nothing behind it (owner rule, 2026-12-22)
  },
  avatarBrand: { borderRadius: 0, overflow: 'visible' },   // the mark is wider than the circle: do not cut its tips
  note: { color: 'var(--color-text-secondary)', fontSize: 13 },
  thinking: { display: 'flex', alignItems: 'center', gap: 10, color: 'var(--color-text-secondary)', fontSize: 15 },
  thinkingText: {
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
});

// Avatar: the TOP G mark, or the provider mark. The mark stands alone, in the text colour.
export function Avatar({ provider }: { provider: string }) {
  if (provider === 'rise') return <span {...stylex.props(s.avatar, s.avatarBrand)}><BrandMark width={24} /></span>;
  const icon = provider === 'gpt' ? 'openai' : provider === 'gemini' ? 'gemini' : 'claude';
  return (
    <span {...stylex.props(s.avatar)}>
      <Icon name={`icon_${icon}`} size={18} />
    </span>
  );
}

// "Name [· sub]" header above a War Room member's or the summary's answer (classic whoHtml, L886-888).
export function Who({ provider, name, sub }: { provider: string; name: string; sub?: string }) {
  return (
    <div {...stylex.props(s.who)}>
      <Avatar provider={provider} />
      <span>{name}</span>
      {sub && <small {...stylex.props(s.whoSub)}>{sub}</small>}
    </div>
  );
}

// "NAME · text" between two rules (classic `.note`, L997-1005 and 922-938).
export function NoteLine({ children }: { children: ReactNode }) {
  return <ChatSystemMessage variant="divider" xstyle={s.note}>{children}</ChatSystemMessage>;
}

// The waiting line: pulsing dot and a shimmering label.
export function ThinkingLine({ text }: { text: string }) {
  return (
    <div {...stylex.props(s.thinking)}>
      <StatusDot variant="neutral" label={text} isPulsing />
      <span {...stylex.props(s.thinkingText)}>{text}</span>
    </div>
  );
}

// Error text with its web addresses as links (e.g. the Google account check a brain asks for). They open in the browser.
export function linked(text: string): ReactNode {
  return text.split(/(https:\/\/\S+)/).map((p, i) => i % 2
    ? <Link key={i} href={p} target="_blank" color="inherit" type="inherit" hasUnderline>{p.startsWith('https://accounts.google.com') ? pick('계정 확인', 'Verify account') : p}</Link>
    : p);
}
