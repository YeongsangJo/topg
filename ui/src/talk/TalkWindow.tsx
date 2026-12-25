// English talk: the window of a conversation, over the whole app. States and their buttons:
//   before a call: voice, style, Start · asking for the microphone / waking up: Cancel · talking: Mute, End · ended: Again, Close
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Modal } from '../components/Modal';
import { pick, t } from '../i18n';
import { addons } from '../state/addons';
import { pillFont, pillXs } from '../pages/plugins/pill';
import { fieldStyles } from '../pages/plugins/fields';
import { call, closeTalk, endCall, startCall } from './call';

const s = stylex.create({
  body: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, padding: '30px 26px 22px', textAlign: 'center' },
  title: { fontSize: 17, fontWeight: 600, color: 'var(--color-text-primary)' },
  sub: { fontSize: 13, lineHeight: 1.55, color: 'var(--color-text-secondary)', maxWidth: 380 },
  bad: { color: 'var(--color-error)' },
  orb: { width: 112, height: 112, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: 'var(--rise-selected)', position: 'relative', flex: 'none' },
  core: { width: 56, height: 56, borderRadius: '50%', backgroundColor: 'var(--color-accent)', transitionProperty: 'transform', transitionDuration: '90ms', transitionTimingFunction: 'linear' },
  words: {
    width: '100%', height: 132, overflowY: 'auto', boxSizing: 'border-box', padding: '12px 14px', borderRadius: 10, backgroundColor: 'var(--rise-bubble)',
    fontSize: 14, lineHeight: 1.6, textAlign: 'left', color: 'var(--color-text-primary)', overflowWrap: 'anywhere',
  },
  faint: { color: 'var(--color-text-secondary)' },
  mic: { width: 160, height: 4, borderRadius: 2, backgroundColor: 'var(--rise-selected)', overflow: 'hidden' },
  micFill: { height: '100%', width: '100%', transformOrigin: 'left', backgroundColor: 'var(--color-text-secondary)', transitionProperty: 'transform', transitionDuration: '90ms' },
  picks: { display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
  row: { display: 'flex', gap: 8, justifyContent: 'center' },
});

const VOICE = (v: string) => `${v.startsWith('NATF') ? pick('여성', 'Female') : pick('남성', 'Male')} ${Number(v.slice(4)) + 1}`;
const kept = (k: string, d: string) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* no storage */ } };
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export function TalkWindow() {
  const open = addons.useStore(x => x.talkOpen);
  return open ? <Open /> : null;
}

function Open() {
  const c = call.useStore(x => x);
  const voices = addons.useStore(x => x.talk?.voices) ?? [];
  const [voice, setVoice] = useState(() => kept('rise-talk-voice', 'NATF2'));
  const [style, setStyle] = useState(() => kept('rise-talk-style', 'casual'));
  const [, tick] = useState(0);
  const words = useRef<HTMLDivElement>(null);
  const live = c.phase === 'live';
  useEffect(() => { if (!live) return; const h = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(h); }, [live]);
  useEffect(() => { const w = words.current; if (w) w.scrollTop = w.scrollHeight; }, [c.words]);
  useEffect(() => endCall, []);   // the window went away (another page, a reload): the microphone goes off
  const start = () => { keep('rise-talk-voice', voice); keep('rise-talk-style', style); void startCall(voice, style); };
  const title = { idle: pick('영어 수다', 'English talk'), mic: pick('마이크 허용을 기다리는 중', 'Waiting for the microphone'), loading: pick('깨우는 중', 'Waking up'),
    live: `${c.muted ? pick('내 마이크 꺼짐', 'You are muted') : pick('말해 보세요', 'Say something')} · ${clock(Date.now() - c.since)}`, ended: c.error && !c.since ? pick('시작하지 못했어요', 'Could not start') : pick('대화 끝', 'Conversation ended') }[c.phase];
  const pill = (label: string, onClick: () => void, main = false) => (
    <Button label={label} variant={main ? 'primary' : 'secondary'} size="sm" xstyle={main ? pillXs.primary : pillXs.secondary} style={pillFont} onClick={onClick} />
  );
  return (
    <Modal isOpen onClose={closeTalk} ariaLabel={pick('영어 수다', 'English talk')} width={460}>
      <div {...stylex.props(s.body)} data-talk={c.phase}>
        <div {...stylex.props(s.orb)}>
          {c.phase === 'mic' || c.phase === 'loading' ? <Spinner size="lg" /> : <div {...stylex.props(s.core)} style={{ transform: `scale(${1 + c.theirs * 0.9})`, opacity: live ? 1 : 0.35 }} />}
        </div>
        <div {...stylex.props(s.title)}>{title}</div>
        {c.phase === 'idle' && (
          <>
            <div {...stylex.props(s.sub)}>{pick('듣는 동시에 말해서 중간에 끼어들 수 있어요. 영어만 하고, 비서의 기억이나 파일은 쓰지 않아요. 이어폰을 쓰면 더 잘 들어요.',
              'It listens while it speaks, so you can cut in. English only, and it cannot see your assistant’s memory or files. It hears you better with headphones.')}</div>
            <div {...stylex.props(s.picks)}>
              <Selector label={pick('목소리', 'Voice')} isLabelHidden size="sm" value={voice} options={voices.map(v => ({ value: v, label: VOICE(v) }))} onChange={setVoice} controlXstyle={fieldStyles.select} />
              <Selector label={pick('말투', 'Style')} isLabelHidden size="sm" value={style} onChange={setStyle} controlXstyle={fieldStyles.select}
                options={[{ value: 'casual', label: pick('친구처럼', 'Like a friend') }, { value: 'teacher', label: pick('선생님처럼', 'Like a teacher') }]} />
            </div>
          </>
        )}
        {c.phase === 'loading' && <div {...stylex.props(s.sub)}>{pick('처음에는 10초쯤 걸려요', 'The first time takes about 10 seconds')}</div>}
        {c.error && <div {...stylex.props(s.sub, s.bad)}>{c.error}</div>}
        {(live || (c.phase === 'ended' && c.words)) && (
          <div ref={words} {...stylex.props(s.words, !c.words && s.faint)}>{c.words.trim() || pick('상대가 한 말이 여기에 보여요', 'What it says appears here')}</div>
        )}
        {live && <div {...stylex.props(s.mic)} aria-hidden="true"><div {...stylex.props(s.micFill)} style={{ transform: `scaleX(${c.mine})` }} /></div>}
        <div {...stylex.props(s.row)}>
          {c.phase === 'idle' && <>{pill(t('닫기'), closeTalk)}{pill(pick('대화 시작', 'Start talking'), start, true)}</>}
          {(c.phase === 'mic' || c.phase === 'loading') && pill(t('취소'), closeTalk)}
          {live && <>{pill(c.muted ? pick('마이크 켜기', 'Unmute') : pick('마이크 끄기', 'Mute'), () => call.set({ muted: !c.muted }))}{pill(pick('끝내기', 'End'), endCall, true)}</>}
          {c.phase === 'ended' && <>{pill(t('닫기'), closeTalk)}{pill(pick('다시 시작', 'Start again'), start, true)}</>}
        </div>
      </div>
    </Modal>
  );
}
