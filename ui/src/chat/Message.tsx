// Saved messages of a room: user, assistant (with the work fold and changed files), War Room member, and note.
// Port of classic userMsg (L841-847), riseMsg (889-921) and the message actions (click handler L908-916).
// Memoized: a streaming turn never re-renders the saved list (classic rule, section 1.8).
import * as stylex from '@stylexjs/stylex';
import { Fragment, memo, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Icon } from '../components/Icon';
import { t, pick, pickf } from '../i18n';
import { isNativeApp } from '../config';
import { nativeSpeak } from '../bridge/native';
import { copyText } from '../lib/copy';
import type { ChatMessage, ToolCall } from '../api/types';
import { Markdown } from './Markdown';
import { ToolRow, StatPair } from './ToolRow';
import { undoTo } from '../panels/WorkPanel';
import { LIST_TOOLS } from './TaskList';
import { jobName, resultName, stepsUsed, verdictName } from './loop';
import { showWork } from '../panels/actions';
import { setConversationPlan } from './composer/conversation';
import { chats, chatOf, sendText } from '../state/chats';
import { ThinkFold } from './Thinking';
import { changedFiles } from './diff';
import { useKept } from '../lib/kept';
import { FileChips, highlightTags, splitFiles, useTagSources } from './userText';
import { linked, NoteLine, Who } from './parts';
import { editAndResend, retryLast } from './actions';

import { openArtifact } from '../panels/artifactState';
import { versionsOf } from '../panels/artifacts';

const s = stylex.create({
  msg: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  user: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '75%',
    '@media (max-width: 640px)': { maxWidth: '88%' },   // classic `.me` at phones (L247-248)
    backgroundColor: 'var(--rise-bubble)',
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 16,
    paddingRight: 16,
    borderRadius: 16,  // Antigravity user message: a rounded card, a little lighter than the work card
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    boxSizing: 'border-box',
  },
  editBox: {
    width: '100%',
    backgroundColor: 'var(--rise-bubble)',
    borderRadius: 16,
    paddingTop: 12,
    paddingBottom: 12,
    paddingLeft: 14,
    paddingRight: 14,
    boxSizing: 'border-box',
  },
  textarea: {
    width: '100%',
    borderWidth: 0,
    outline: 'none',
    resize: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    font: 'inherit',
    boxSizing: 'border-box',
    display: 'block',
  },
  editRow: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 },
  workSummary: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 14,
    color: 'var(--color-text-secondary)',
    cursor: 'pointer',
    listStyle: 'none',
    ':hover': { color: 'var(--color-text-primary)' },
  },
  workBody: { marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 },
  changed: {
    marginTop: 8,
    marginBottom: 2,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderRadius: 12,
    fontSize: 13,
    overflow: 'hidden',
  },
  see: { flex: 'none' },
  changedHead: { display: 'flex', flexWrap: 'wrap', columnGap: 10, rowGap: 2, paddingTop: 6, paddingBottom: 6, paddingLeft: 12, paddingRight: 12, alignItems: 'center', color: 'var(--color-text-secondary)' },
  changedRow: {
    display: 'flex',
    gap: 10,
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 12,
    paddingRight: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: 'var(--color-border)',
  },
  changedPath: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    direction: 'rtl',
    textAlign: 'left',
  },
  acts: { display: 'flex', gap: 2, transitionProperty: 'opacity', transitionDuration: '.15s' },
  actsShown: { opacity: 1 },
  actsHidden: { opacity: 0 },
  actBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
    cursor: 'pointer',
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  // The colour sits on the icon: Astryx's reset makes buttons inherit colour above StyleX.
  actIcon: { width: 17, height: 17, display: 'flex', color: 'var(--color-text-secondary)' },
  grow: { flex: 1 },
  go: { marginTop: 10 },
  loop: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2, marginBottom: 10, fontSize: 13, color: 'var(--color-text-secondary)' },
  loopGood: { color: 'var(--color-success)' },
  loopBad: { color: 'var(--color-error)' },
  loopSoft: { color: 'var(--color-text-primary)' },
  jobRow: { marginBlock: -7 },   // folded roles sit closer together than whole answers
  jobBody: { paddingTop: 8, paddingBottom: 10 },
  cut: { marginTop: 10, fontSize: 14, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  say: { fontSize: 14, color: 'var(--color-text-primary)', paddingBlock: 4 },
  jobErr: { marginTop: 10, fontSize: 14, color: 'var(--color-error)', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
});

// Icon-only action button with an accessible name (classic aria-label).
function ActBtn({ label, icon, onClick }: { label: string; icon: string; onClick: () => void }) {
  return (
    <IconButton
      label={label}
      tooltip={label}
      variant="ghost"
      onClick={onClick}
      xstyle={s.actBtn}
      icon={<span {...stylex.props(s.actIcon)}><Icon name={icon} size={17} /></span>}
    />
  );
}

// Copy with the check mark for 1.5 s (classic L913).
function useCopyFlag(): [boolean, (text: string) => void] {
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = (text: string) => {
    void copyText(text).then(ok => {
      if (!ok) return;
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1500);
    });
  };
  return [done, copy];
}

function CopyBtn({ text }: { text: string }) {
  const [done, copy] = useCopyFlag();
  return <ActBtn label={t('복사')} icon={done ? 'icon_check' : 'icon_copy'} onClick={() => copy(text)} />;
}

interface Props {
  m: ChatMessage;
  index: number;
  isLast: boolean;       // last answer (shows its actions and the retry)
  editable: boolean;     // not running: user messages can be edited
  war: boolean;          // War Room room: the summary carries a header
  agentName: string;
  room: string;          // chat id: what was opened in it stays open (lib/kept.ts)
  end: boolean;          // the last message of the room: its "stopped" line with Continue is drawn below it (ChatView)
}

export const Message = memo(function Message(p: Props) {
  const [hover, setHover] = useState(false);
  const wrap = {
    onMouseEnter: () => setHover(true),
    onMouseLeave: () => setHover(false),
  };
  if (p.m.role === 'note') {
    return <NoteLine>{p.agentName} · {p.m.content}</NoteLine>;
  }
  if (p.m.role === 'user' && p.m.auto) {   // "[Notion connected] Continue…" from a connect card: a quiet line, not a bubble
    const plugin = /^\[(.+?) connected\]/.exec(p.m.content)?.[1] ?? '';
    return <NoteLine>{plugin ? `${plugin} ${t('연결됨')} · ${t('이어서 진행')}` : t('이어서 진행')}</NoteLine>;
  }
  if (p.m.role === 'user') {
    return <UserMessage {...p} wrap={wrap} visible={hover} />;
  }
  return <AnswerMessage {...p} wrap={wrap} visible={hover || p.isLast} />;
});

type WrapProps = { onMouseEnter: () => void; onMouseLeave: () => void };

function UserMessage({ m, index, editable, wrap, visible }: Props & { wrap: WrapProps; visible: boolean }) {
  useTagSources();
  const raw = m.content;
  const [text, files] = splitFiles(raw);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [copied, copy] = useCopyFlag();

  const start = () => {
    setDraft(text.trim());
    setEditing(true);
  };
  // Keeps the attachment block: the typed text plus the same "[첨부 파일]" list (classic editMsg L2249-2254).
  const send = () => {
    if (!draft.trim() && !files.length) return;
    const next = draft.trim() + (files.length ? `\n\n[첨부 파일]\n${files.map(f => `- ${f}`).join('\n')}` : '');
    setEditing(false);
    editAndResend(index, next);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
    if (e.key === 'Escape') setEditing(false);
  };

  return (
    <div {...stylex.props(s.msg, s.user)} {...wrap}>
      {files.length > 0 && <FileChips paths={files} />}
      {editing ? (
        <div {...stylex.props(s.editBox)}>
          <textarea
            rows={3}
            autoFocus
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={onKey}
            {...stylex.props(s.textarea)}
          />
          <div {...stylex.props(s.editRow)}>
            <Button label={t('취소')} variant="secondary" size="sm" onClick={() => setEditing(false)} />
            <Button label={t('보내기')} variant="primary" size="sm" onClick={send} />
          </div>
        </div>
      ) : (
        text.trim() && <div {...stylex.props(s.bubble)}>{highlightTags(text.trim())}</div>
      )}
      <div {...stylex.props(s.acts, visible ? s.actsShown : s.actsHidden)}>
        <ActBtn label={t('복사')} icon={copied ? 'icon_check' : 'icon_copy'} onClick={() => copy(raw)} />
        {editable && <ActBtn label={t('수정')} icon="icon_edit" onClick={start} />}
        {editable && m.role === 'user' && m.snap && <ActBtn label={t('파일을 이 질문 전으로')} icon="icon_undo" onClick={() => void undoTo(index)} />}
      </div>
    </div>
  );
}

// Coding loop: how the run ended (decided by the brain from what was really run), how long it took and what it cost.
function LoopLine({ m }: { m: Extract<ChatMessage, { role: 'assistant' }> }) {
  const l = m.loop!;
  const good = l.result === 'pass';
  const u = m.usage;
  return (
    <div {...stylex.props(s.loop)} data-result={l.result}>
      {(good || l.result === 'fail') && <Icon name={good ? 'icon_check' : 'icon_x'} size={14} />}
      <strong {...stylex.props(good ? s.loopGood : l.result === 'fail' ? s.loopBad : s.loopSoft)}>{resultName(l.result)}</strong>
      <span>{pickf('{n}바퀴', l.rounds > 1 ? '{n} rounds' : '{n} round', { n: l.rounds })}{m.secs != null && ` · ${timeText(m.secs)}`}{u && ` · ${pickf('토큰 {n} · 캐시에서 읽음 {p}%', '{n} tokens · {p}% read from cache', { n: (u.in + u.out).toLocaleString(), p: u.in ? Math.round((u.cached ?? 0) / u.in * 100) : 0 })}`}</span>
    </div>
  );
}

// Why an answer has no end. "Stopped" on the last message is said by the Continue line below it.
function CutLine({ m, end }: { m: Extract<ChatMessage, { role: 'agent' | 'assistant' }>; end: boolean }) {
  if (m.cut === 'limit') return <div {...stylex.props(s.cut)}>{stepsUsed()}</div>;
  if (m.error) return <div {...stylex.props(s.jobErr)}>{linked(t(m.error))}</div>;
  if (m.cut === 'closed') return <div {...stylex.props(s.cut)}>{pick('앱이 꺼져서 여기서 멈췄어요', 'Stopped here because the app closed')}</div>;
  return m.cut && !end ? <div {...stylex.props(s.cut)}>{pick('여기서 멈췄어요', 'Stopped here')}</div> : null;
}

// Coding loop: what one role said, folded to its name and verdict (the report below is what the user reads first). A role that was
// cut off starts open: nothing below it says what it had done.
function JobMessage({ m, room, index, end }: { m: Extract<ChatMessage, { role: 'agent' }>; room: string; index: number; end: boolean }) {
  const tools = m.tools ?? [];
  const [open, setOpen] = useKept(`fold:${room}/${index}/job`, !!m.error || !!m.cut);
  const sub = [jobName(m.job!), (m.round ?? 0) > 1 && pickf('{n}번째 바퀴', 'Round {n}', { n: m.round! }), m.error ? t('오류') : m.cut ? t('멈춤') : verdictName(m.verdict)].filter(Boolean).join(' · ');
  return (
    <div {...stylex.props(s.msg, s.jobRow)} data-job-said={m.job}>
      <Collapsible isOpen={open} onOpenChange={setOpen} chevronPosition="start" className="rise-fold" trigger={<Who provider={m.provider} name={m.name} sub={sub} />}>
        <div {...stylex.props(s.jobBody)}>
          {m.thinking && <ThinkFold text={m.thinking} fold={`${room}/${index}/think`} />}
          {tools.length > 0 && <WorkFold tools={tools} fold={`${room}/${index}`} cut={!!m.cut} />}
          {(m.content || (!m.error && !m.cut)) && <Markdown text={m.content || verdictName(m.verdict)} />}
          <CutLine m={m} end={end} />
        </div>
      </Collapsible>
    </div>
  );
}

function AnswerMessage({ m, isLast, war, agentName, wrap, visible, room, index, end }: Props & { wrap: WrapProps; visible: boolean }) {
  if (m.role !== 'assistant' && m.role !== 'agent') return null;
  if (m.role === 'agent' && m.job) return <JobMessage m={m} room={room} index={index} end={end} />;
  const tools = m.tools ?? [];
  const changed = changedFiles(tools);
  const isMember = m.role === 'agent';
  const docs = versionsOf([m]).filter(v => v.kind === 'md');   // Markdown files this answer wrote: open beside the chat
  return (
    <div {...stylex.props(s.msg)} {...wrap}>
      {m.role === 'agent' && <Who provider={m.provider} name={m.name} />}
      {m.role === 'assistant' && m.loop && <Who provider={m.provider ?? 'rise'} name={m.name ?? agentName} sub={jobName('report')} />}
      {m.role === 'assistant' && war && !m.loop && <Who provider="rise" name={agentName} sub={pick('정리', 'Summary')} />}
      {m.thinking && <ThinkFold text={m.thinking} fold={`${room}/${index}/think`} />}
      {tools.length > 0 && <WorkFold fold={`${room}/${index}`} cut={!!m.cut} secs={m.role === 'assistant' ? m.secs : undefined} tools={tools} usage={m.role === 'assistant' ? m.usage : undefined} />}
      {m.role === 'assistant' && m.loop && <LoopLine m={m} />}
      {m.content && <Markdown text={m.content} />}
      <CutLine m={m} end={end} />
      {changed.length > 0 && <ChangedFiles files={changed} />}
      {isLast && m.role === 'assistant' && <GoAhead />}
      <div {...stylex.props(s.acts, visible ? s.actsShown : s.actsHidden)}>
        <CopyBtn text={m.content} />
        {docs.map(v => <ActBtn key={v.key} label={`${t('옆에서 열기')}: ${v.title}`} icon="panelFiles" onClick={() => openArtifact(v.key)} />)}
        {isNativeApp && <ActBtn label={t('읽어 주기')} icon="icon_speak" onClick={() => nativeSpeak(m.content)} />}
        {isLast && !isMember && <ActBtn label={t('다시 생성')} icon="icon_retry" onClick={retryLast} />}
      </div>
    </div>
  );
}

// Plan mode: the plan on screen can be carried out with one press (turns plan mode off and asks for it).
function GoAhead() {
  const id = chats.useStore(x => x.current);
  const plan = chats.useStore(x => { const c = chatOf(x, x.current); return !!c.plan && c.kind === 'code' && !c.running; });
  if (!plan) return null;
  const go = async () => { await setConversationPlan(id, false); await sendText(pick('이 계획대로 진행해 주세요.', 'Go ahead with this plan.')); };
  return <div {...stylex.props(s.go)}><Button label={pick('이대로 진행', 'Go ahead')} variant="primary" size="sm" onClick={() => void go()} /></div>;
}

const timeText = (secs: number): string => (secs >= 60
  ? pickf('{m}분 {s}초', '{m}m {s}s', { m: Math.floor(secs / 60), s: secs % 60 })
  : pickf('{s}초', '{s}s', { s: secs }));

// "Worked for 1m 5s · 3 steps" (fold of the tool rows). Classic L889-899. Inside, what the model wrote before a step stands above it, as
// it did while it worked. Work that was cut off starts open.
function WorkFold({ secs, tools: all, usage, fold, cut }: { secs?: number; tools: ToolCall[]; usage?: { in: number; out: number; cached?: number }; fold: string; cut: boolean }) {
  const [open, setOpen] = useKept(`fold:${fold}`, cut);
  const tools = all.filter(x => !LIST_TOOLS.has(x.name));
  const n = tools.length;
  if (!n && !all.some(x => x.say)) return null;
  const time = secs == null ? '' : timeText(secs);
  const summary = secs != null
    ? pickf('{time} 동안 작업 · 작업 {n}개', 'Worked for {time} · {n} steps', { time, n })
    : pickf('작업 {n}개', '{n} steps', { n });
  return (
    <Collapsible
      isOpen={open}
      onOpenChange={setOpen}
      chevronPosition="start"
      className="rise-fold"
      trigger={<span>{summary}</span>}
    >
      <div {...stylex.props(s.workBody)}>
        {usage && <div {...stylex.props(s.workSummary)}>{pickf('토큰 {n} · 캐시에서 읽음 {p}%', '{n} tokens · {p}% read from cache', { n: (usage.in + usage.out).toLocaleString(), p: usage.in ? Math.round((usage.cached ?? 0) / usage.in * 100) : 0 })}</div>}
        {open && all.map((tc, i) => (
          <Fragment key={i}>
            {tc.say && <div {...stylex.props(s.say)}><Markdown text={tc.say} /></div>}
            {!LIST_TOOLS.has(tc.name) && <ToolRow name={tc.name} args={tc.args} out={tc.out} fold={`${fold}/${i}`} />}
          </Fragment>
        ))}
      </div>
    </Collapsible>
  );
}

// "바뀐 파일 N개" with per-file +N −M. Classic changedHtml (L868-876).
function ChangedFiles({ files }: { files: { path: string; add: number; del: number }[] }) {
  const sum = files.reduce((a, x) => ({ add: a.add + x.add, del: a.del + x.del }), { add: 0, del: 0 });
  const n = files.length;
  const code = chats.useStore(x => chatOf(x, x.current).kind === 'code' && !!chatOf(x, x.current).folder);
  return (
    <div {...stylex.props(s.changed)}>
      <div {...stylex.props(s.changedHead)}>
        <span>{pickf('바뀐 파일 {n}개', n > 1 ? '{n} files changed' : '{n} file changed', { n })}</span>
        <span {...stylex.props(s.grow)} />
        {code && <Button label={pick('차이 보기', 'See changes')} variant="ghost" size="sm" xstyle={s.see} onClick={() => showWork(true)} />}
        <StatPair add={sum.add} del={sum.del} />
      </div>
      {files.map(f => (
        <div key={f.path} {...stylex.props(s.changedRow)}>
          <Tooltip content={f.path}>
            <span {...stylex.props(s.changedPath)}>{`‎${f.path}`}</span>
          </Tooltip>
          <StatPair add={f.add} del={f.del} />
        </div>
      ))}
    </div>
  );
}
