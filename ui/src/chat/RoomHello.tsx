// The middle of an empty room: the room's own mark (the same as its sidebar row), its name and one line about it.
import type { ReactNode } from 'react';
import { useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Icon } from '../components/Icon';
import { LANG } from '../i18n';
import { useFitOneLine } from '../lib/fitText';

const s = stylex.create({
  hello: { display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', minWidth: 0, width: '100%' },
  mark: { display: 'flex', marginBottom: 20, color: 'var(--color-text-primary)' },
  title: {
    width: '100%',
    margin: 0,
    fontFamily: '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif',
    fontWeight: 400,
    fontSize: 22,
    letterSpacing: '.02em',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  titleEn: { letterSpacing: '.08em' },
  // 한글 인사말은 시스템 글꼴로만: 영어 글꼴을 섞으면 끝의 '?'만 Audiowide로 튀어 보임
  titleKo: { fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', letterSpacing: 'normal' },
  sub: { marginTop: 6, color: 'var(--color-text-secondary)', fontSize: 14 },
});

export function RoomHello({ icon, title, sub }: { icon: string; title: string; sub?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useFitOneLine(ref, 12, [title]);
  return (
    <div {...stylex.props(s.hello)} data-room-hello={icon}>
      <span {...stylex.props(s.mark)}><Icon name={icon} size={60} /></span>
      {/* A div with the heading role: Astryx's reset styles h1 (font, size, margin) above StyleX. */}
      <div role="heading" aria-level={1} ref={ref} {...stylex.props(s.title, LANG === 'en' && s.titleEn, /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(title) && s.titleKo)}>{title}</div>
      {sub ? <div {...stylex.props(s.sub)}>{sub}</div> : null}
    </div>
  );
}
