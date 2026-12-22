import { BRAND } from '../config';
// The thread of one room: saved messages, then the live turn (classic renderChat L994-1025, apply L922-938, follow
// L795-806, hello and chips L1012-1020 and L674-678). Message rendering lives in Message.tsx, tools in ToolRow.tsx,
// approvals in ApprovalCard.tsx, War Room rows in WarRoom.tsx, the plugin connect card in pages/plugins/ConnectCard.tsx.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { chats, chatOf } from '../state/chats';
import { settings } from '../state/settings';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Link } from '@astryxdesign/core/Link';
import { Icon } from '../components/Icon';
import { t, pick, pickf, LANG } from '../i18n';
import { buildTurn, waitingText, type TurnRow } from './turns';
import { Message } from './Message';
import { ToolRow } from './ToolRow';
import { ApprovalCard } from './ApprovalCard';
import { Markdown } from './Markdown';
import { NoteLine, ThinkingLine } from './parts';
import { WarRoomRow, WarRoomSub } from './WarRoom';
import { ConnectCard } from '../pages/plugins/ConnectCard';
import { retryInterrupted } from './actions';
import { ThinkFold } from './Thinking';
import { loadTagSources } from './userText';
import { useFitOneLine } from '../lib/fitText';
import { SOURCE } from '../pages/import/ImportPanel';

const s = stylex.create({
  root: { position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column' },
  thread: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 768,
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: 12,
    paddingBottom: 40,
    paddingInline: 24,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    gap: 18,
    minWidth: 0,
    fontSize: 14,      // Antigravity thread type: 14 px
    lineHeight: 1.65,
    '@media (max-width: 640px)': { paddingInline: 16 },
  },
  // Classic `.hello` is a block: the logo is an inline image with a 14 px bottom margin, and the block ends 28 px above the thread.
  hello: { display: 'block', textAlign: 'center', minWidth: 0 },
  // Block image centred by its auto margins. 22 px = 14 px margin + the 8 px line box below an inline image in classic.
  logo: { display: 'block', width: 64, height: 64, borderRadius: '50%', marginLeft: 'auto', marginRight: 'auto', marginBottom: 26, opacity: 0.92 },
  // Classic body.empty: main keeps its own 52 px and the dock (greeting + input) is centred in the rest. Here the column
  // centres thread + dock as one block, so the same 52 px goes on top and nothing below the greeting.
  // Empty chat (Antigravity home): the mark and the greeting sit in the middle of the card above the docked box.
  threadEmpty: { paddingTop: 0, paddingBottom: 24, justifyContent: 'center' },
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
  titleEn: { fontWeight: 400, letterSpacing: '.08em' },
  // 한글 인사말은 시스템 글꼴로만: 영어 글꼴을 섞으면 끝의 '?'만 Audiowide로 튀어 보임
  titleKo: { fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif', letterSpacing: 'normal' },
  interrupted: { display: 'flex', alignItems: 'center', gap: 10, color: 'var(--color-text-secondary)', fontSize: 14, flexWrap: 'wrap' },
  rowText: { fontSize: 14, color: 'var(--color-text-secondary)' },
  queued: { fontSize: 13, color: 'var(--color-text-secondary)', textAlign: 'right', paddingRight: 4 },
  error: { color: 'var(--color-error)', overflowWrap: 'anywhere' },
  errorLine: { color: 'var(--color-error)', overflowWrap: 'anywhere', fontSize: 15 },
  down: {
    position: 'absolute',
    left: '50%',
    bottom: 8,
    transform: 'translateX(-50%)',
    width: 36,
    height: 36,
    borderRadius: '50%',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    boxShadow: '0 2px 12px var(--rise-shadow-ink), 0 0 0 1px var(--rise-ring-ink)',   // classic --shadow (theme inks)
    backgroundColor: 'var(--color-background-card)',
    color: 'var(--color-text-primary)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    padding: 0,
  },
});

export function ChatView() {
  const id = chats.useStore(s => s.current);
  const c = chats.useStore(s => chatOf(s, id));
  const assistant = settings.useStore(s => s.data?.assistant) || BRAND;
  const userName = settings.useStore(s => s.data?.name) || '';
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [away, setAway] = useState(false);

  const rows = useMemo(() => buildTurn(c.running ? c.events : []), [c.running, c.events]);
  const waiting = waitingText(rows, c.running);
  const lastAnswer = c.messages.map(m => m.role).lastIndexOf('assistant');
  const lastMsg = c.messages[c.messages.length - 1];
  const interrupted = !c.running && lastMsg?.role === 'user';
  const empty = c.messages.length === 0 && !c.running;
  const war = c.kind === 'war' || (c.kind === 'code' && c.messages.some(m => m.role === 'agent'));
  const code = c.kind === 'code';
  const helloText = userName
    ? pickf('{name}, 오늘의 목표는?', "What's the move, {name}?", { name: userName })
    : pick('오늘의 목표는?', "What's the move?");
  const heading = c.kind === 'war' ? 'War Room' : code ? pick('코딩', 'Coding') : helloText;
  const titleRef = useRef<HTMLDivElement>(null);
  useFitOneLine(titleRef, 12, [empty, helloText, war]);

  useEffect(() => { loadTagSources(); }, []);

  // A new room starts at the bottom and follows it.
  useLayoutEffect(() => {
    follow.current = true;
    setAway(false);
  }, [id]);

  // Sending (a turn starts) brings the view back to the bottom, as classic renderChat did (L1024).
  useLayoutEffect(() => {
    if (!c.running) return;
    follow.current = true;
    setAway(false);
  }, [c.running]);

  // Go to the bottom and remember where that put the view: onScroll tells "the user scrolled" from "the box or the
  // content changed size under a view that did not move" by this position.
  const pinned = useRef(-1);
  const pin = () => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    pinned.current = el.scrollTop;
  };

  // Follow the bottom while the user is there (classic stick, L802-806). Runs after every render.
  useLayoutEffect(() => {
    if (follow.current) pin();
  });

  // The box itself changes height without a render here: the input grows with a long draft (also when coming back to a
  // room that has one), the window is resized. Keep the bottom in view then, or the newest answer ends up under the fold.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { if (follow.current) pin(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    // Still where this view put it: the distance to the bottom came from a size change (WebKit sends this event before
    // the resize callback above), not from the user scrolling away. Stay at the bottom.
    if (follow.current && el.scrollTop === pinned.current) { pin(); return; }
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    follow.current = near;
    setAway(!near);
  };

  const toBottom = () => {
    const el = scroller.current;
    follow.current = true;
    setAway(false);
    el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  return (
    <div {...stylex.props(s.root)}>
      <div ref={scroller} onScroll={onScroll} {...stylex.props(s.scroll)}>
        <div {...stylex.props(s.thread, empty && s.threadEmpty)}>
          {empty && (
            <div {...stylex.props(s.hello)}>
              <img src="/logo.png" alt="" {...stylex.props(s.logo)} />
              {/* A div with the heading role: Astryx's reset styles h1 (font, size, margin) above StyleX. */}
              <div role="heading" aria-level={1} ref={titleRef} {...stylex.props(s.title, LANG === 'en' && s.titleEn, /[가-힣ㄱ-ㅎㅏ-ㅣ]/.test(heading) && s.titleKo)}>{heading}</div>
              {c.kind === 'war' && <WarRoomSub name={assistant} />}
            </div>
          )}
          {c.origin && (
            <NoteLine>
              {pickf('{app}에서 가져온 대화', 'Imported from {app}', { app: SOURCE[c.origin.from]?.name ?? c.origin.from })}
              {c.origin.cwd ? ` · ${c.origin.cwd.split(/[\\/]/).pop()}` : ''}
            </NoteLine>
          )}
          {c.messages.map((m, i) => (
            <Message
              key={i}
              m={m}
              index={i}
              isLast={i === lastAnswer && !c.running}
              editable={!c.running}
              war={war}
              agentName={assistant}
            />
          ))}
          {rows.map((r, i) => <TurnRowView key={rowKey(r, i)} r={r} agentName={assistant} />)}
          {waiting && <ThinkingLine text={t(waiting)} />}
          {c.error && <div {...stylex.props(s.rowText, s.error)}><Linked text={t(c.error)} /></div>}
          {interrupted && (
            <div {...stylex.props(s.interrupted)}>
              <span>{t('응답 중단됨')}</span>
              <Button label={t('다시 시도')} variant="secondary" size="sm" onClick={retryInterrupted} />
            </div>
          )}
        </div>
      </div>
      {away && !empty && (
        <IconButton label={t('맨 아래로')} tooltip={t('맨 아래로')} onClick={toBottom} xstyle={s.down} icon={<Icon name="toBottom" size={18} />} />
      )}
    </div>
  );
}

function rowKey(r: TurnRow, i: number): string {
  if (r.kind === 'tool' || r.kind === 'approve') return `${r.kind}:${r.id}`;
  return `${r.kind}:${i}`;
}

// The event switch for the live turn (S5): one row per event kind. Classic apply (L922-938).
export function TurnRowView({ r, agentName }: { r: TurnRow; agentName: string }) {
  switch (r.kind) {
    case 'text':
      return <Markdown text={r.text} />;
    case 'think':
      return <ThinkFold text={r.text} live />;
    case 'tool':
      return <ToolRow name={r.name} args={r.args} out={r.out} running={r.running} />;
    case 'approve':
      return (
        <ApprovalCard
          id={r.id}
          tool={r.tool}
          input={r.input}
          always={r.always}
          who={r.who}
          decided={r.decided}
        />
      );
    case 'plugin':
      return <ConnectCard plugin={r.plugin} reason={r.reason} card={r.card} wait={r.wait} state={r.state} />;
    case 'speaker':
    case 'spoke':
      return <WarRoomRow row={r} />;
    case 'note':
      return <NoteLine>{agentName} · {r.text}</NoteLine>;
    case 'wait':
      return <NoteLine>{t('컴퓨터: 다른 대화가 사용 중')}</NoteLine>;
    case 'vmhelp':
      return <NoteLine>{t('컴퓨터: 직접 처리 후 돌려주기')}{r.text ? ` · ${r.text}` : ''}</NoteLine>;
    case 'error':
      return <ErrorLine text={r.text} />;
    case 'stopped':
      return <StoppedLine />;
    case 'user':
      return (
        <>
          <Message m={{ role: 'user', content: r.text }} index={-1} isLast={false} editable={false} war={false} agentName={agentName} />
          {r.queued && <div {...stylex.props(s.queued)}>{t('대기 중')}</div>}
        </>
      );
  }
}

function ErrorLine({ text }: { text: string }) {
  return <div {...stylex.props(s.errorLine)}>{pick('오류: ', 'Error: ')}<Linked text={text} /></div>;
}

// Error text with its web addresses as links (e.g. the Google account check a brain asks for). They open in the browser.
function Linked({ text }: { text: string }) {
  return <>{text.split(/(https:\/\/\S+)/).map((p, i) => i % 2
    ? <Link key={i} href={p} target="_blank" color="inherit" type="inherit" hasUnderline>{p.startsWith('https://accounts.google.com') ? pick('계정 확인', 'Verify account') : p}</Link>
    : p)}</>;
}

function StoppedLine() {
  return <div {...stylex.props(s.rowText)}>{t('멈춤')}</div>;
}

