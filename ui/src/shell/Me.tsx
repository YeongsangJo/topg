// The account in the UI (classic renderMe, L1520-1526): avatar, name, and the hello line.
// <Me variant="row" /> for the sidebar foot. helloTitle(name) for the empty-state greeting (ChatView).
import * as stylex from '@stylexjs/stylex';
import { settings } from '../state/settings';
import { profilePhotoUrl } from '../api/endpoints';
import { pick, pickf } from '../i18n';

const styles = stylex.create({
  name: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 },
  // Classic .side .foot .me-av: 28 px, a fixed violet tile with white initials at 600.
  avatar: {
    width: 28,
    height: 28,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13,
    fontWeight: 600,
    color: '#ffffff',
    backgroundColor: 'var(--rise-avatar)',
    flex: 'none',
    overflow: 'hidden',
  },
  photo: { width: 28, height: 28, objectFit: 'cover', display: 'block' },
  // Classic renderMe (L1525-1527): a name with no Korean letters is set in the display font, with .05em (.side .foot .porsche).
  porsche: { fontFamily: '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', letterSpacing: '.05em' },
});

const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;

// Classic helloText (L1519). Korean is 반말.
export function helloTitle(name: string): string {
  return name
    ? pickf('{name}, 오늘의 목표는?', "What's the move, {name}?", { name })
    : pick('오늘의 목표는?', "What's the move?");
}

export function Me({ variant = 'row' }: { variant?: 'row' | 'hello' }) {
  const name = settings.useStore(s => s.data?.name ?? '');
  const photo = settings.useStore(s => s.data?.photo ?? 0);
  if (variant === 'hello') return <>{helloTitle(name)}</>;
  return (
    <>
      <span {...stylex.props(styles.avatar, !photo && !HANGUL.test(name) && styles.porsche)}>
        {photo ? <img src={profilePhotoUrl(photo)} alt="" {...stylex.props(styles.photo)} /> : (name || '?').slice(0, 1)}
      </span>
      <span {...stylex.props(styles.name, !HANGUL.test(name) && styles.porsche)}>{name}</span>
    </>
  );
}
