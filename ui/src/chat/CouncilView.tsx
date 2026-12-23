// Council: the same question to several models at once, each in its own pane, then the assistant's summary (council.py).
// Two views of the same answers: columns (side by side, scrolling sideways from the fourth on) and a dashboard (members,
// the picked answer, numbers and the activity log). The data comes from ./council.ts; messages, tool rows, avatars and the
// summary header are the ones the other rooms use.
import * as stylex from '@stylexjs/stylex';
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { chats, chatOf } from '../state/chats';
import { settings } from '../state/settings';
import * as ep from '../api/endpoints';
import type { WarAgent } from '../api/types';
import { BRAND, LOCALE } from '../config';
import { pick, pickf, t } from '../i18n';
import { showToast } from '../components/Toast';
import { GoOn, TurnRowView } from './ChatView';
import { Message } from './Message';
import { Markdown } from './Markdown';
import { ToolRow, toolDetail, toolLabel } from './ToolRow';
import { parseArgs } from './diff';
import { Avatar, ThinkingLine } from './parts';
import { josaOf } from './WarRoom';
import { RoomHello } from './RoomHello';
import { retryLast } from './actions';
import { buildTurn } from './turns';
import { brandOf, effortName } from './composer/models';
import { clock, liveRounds, saveMode, savedMode, savedRounds, withNew, type CouncilMode, type LiveRound, type PaneStatus, type PaneView } from './council';

const GAP = 12;
const s = stylex.create({
  root: { flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', fontSize: 14, lineHeight: 1.65 },
  bar: { flex: 'none', display: 'flex', alignItems: 'center', gap: 12, paddingTop: 10, paddingBottom: 8, paddingInline: 16, minWidth: 0 },
  barText: { flex: 1, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  scroll: { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', paddingInline: 16, paddingBottom: 12, display: 'flex', flexDirection: 'column', gap: 24 },
  round: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, flex: 'none' },
  fill: { minHeight: '100%' },
  // While they answer the panes take the whole room; once the summary starts they keep a fixed height above it.
  tall: { flex: '1 1 320px', minHeight: 320 },
  short: { height: 'clamp(240px, 44vh, 460px)', flex: 'none' },
  columns: { display: 'flex', gap: GAP, minWidth: 0, overflowX: 'auto', overflowY: 'hidden', scrollSnapType: 'x proximity' },
  pane: {
    display: 'flex', flexDirection: 'column', minHeight: 0, boxSizing: 'border-box', overflow: 'hidden', scrollSnapAlign: 'start',
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, backgroundColor: 'var(--color-background-card)',
  },
  share: { flex: '1 1 0', minWidth: 280 },
  // Four or more: the width of three across, less a little so the next pane shows at the edge.
  fixed: { flex: 'none', width: `max(280px, calc((100% - ${2 * GAP}px) / 3 - 14px))` },
  head: { flex: 'none', display: 'flex', alignItems: 'center', gap: 8, paddingBlock: 8, paddingInline: 12, minWidth: 0, borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: 'var(--color-border)' },
  name: { flex: '0 1 auto', minWidth: 0, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  effort: { fontWeight: 400, fontSize: 12, color: 'var(--color-text-secondary)', marginLeft: 6 },
  state: { flex: 'none', marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  body: { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', paddingBlock: 12, paddingInline: 14, display: 'flex', flexDirection: 'column', gap: 10, overflowWrap: 'anywhere' },
  hello: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: 12, minWidth: 0 },
  muted: { fontSize: 13, color: 'var(--color-text-secondary)' },
  error: { fontSize: 13, color: 'var(--color-error)', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  // Dashboard
  dash: { display: 'grid', gap: GAP, minWidth: 0, gridTemplateColumns: 'minmax(220px, 320px) minmax(0, 1fr) minmax(150px, 190px)', gridTemplateRows: 'minmax(0, 1.8fr) minmax(0, 1fr)' },
  dashNarrow: { display: 'flex', flexDirection: 'column', height: 'auto', flex: 'none' },
  box: {
    minWidth: 0, minHeight: 0, boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column',
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, backgroundColor: 'var(--color-background-card)',
  },
  boxAnswer: { minHeight: 280, maxHeight: 420 },
  boxTitle: { flex: 'none', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', paddingTop: 9, paddingBottom: 5, paddingInline: 12 },
  boxBody: { flex: 1, minHeight: 0, overflowY: 'auto', paddingInline: 6, paddingBottom: 6 },
  boxPad: { paddingInline: 12, paddingBottom: 10 },
  wide: { gridColumn: '1 / -1' },
  item: { width: '100%', height: 36, minHeight: 36, padding: 0, borderRadius: 8, minWidth: 0 },
  itemOn: { backgroundColor: 'var(--rise-selected)' },
  itemIn: { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minWidth: 0, paddingBlock: 5, paddingInline: 8, boxSizing: 'border-box', fontSize: 13 },
  child: { paddingLeft: 22 },
  itemName: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'start' },
  stat: { display: 'flex', justifyContent: 'space-between', gap: 8, paddingBlock: 3, fontSize: 13 },
  statNum: { fontWeight: 600, fontVariantNumeric: 'tabular-nums' },
  log: { display: 'grid', gridTemplateColumns: 'auto minmax(0, auto) minmax(0, 1fr)', columnGap: 14, rowGap: 3, fontSize: 12.5, fontVariantNumeric: 'tabular-nums' },
  logName: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 },
  logText: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 },
  // The summary reads like an answer in any other chat: the thread's width, centred.
  sum: { width: '100%', maxWidth: 768, marginInline: 'auto', display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, paddingTop: 6 },
  wait: { flex: 'none', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', minHeight: 32 },
});

const STATE_TEXT: Record<PaneStatus, () => string> = {
  next: () => pick('다음 질문부터', 'From the next question'),
  queued: () => pick('차례 대기', 'In line'),
  run: () => t('답하는 중'),
  done: () => t('완료'),
  error: () => pick('실패', 'Failed'),
  stopped: () => t('멈춤'),
  skipped: () => pick('제외', 'Left out'),
};
const DOT: Record<PaneStatus, 'neutral' | 'warning' | 'success' | 'error'> = {
  next: 'neutral', queued: 'neutral', run: 'warning', done: 'success', error: 'error', stopped: 'neutral', skipped: 'neutral',
};

// Seconds clock for the running panes. It ticks only while something runs.
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!on) return;
    setNow(Date.now() / 1000);
    const i = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(i);
  }, [on]);
  return now;
}
const timeOf = (p: PaneView, now: number): string =>
  p.status === 'run' ? clock(Math.max(0, now - p.at)) : p.at ? clock(p.secs) : '';

// brief (the dashboard's list): the dot and the clock say it for a member that runs or is done; the others keep their word.
function State({ p, now, brief }: { p: PaneView; now: number; brief?: boolean }) {
  const time = timeOf(p, now);
  const word = brief && (p.status === 'run' || p.status === 'done') ? '' : STATE_TEXT[p.status]();
  return (
    <span {...stylex.props(s.state)}>
      <StatusDot variant={DOT[p.status]} label={STATE_TEXT[p.status]()} isPulsing={p.status === 'run'} />
      <span>{[word, brief && word ? '' : time].filter(Boolean).join(' ')}</span>
    </span>
  );
}

function PaneName({ p, brief }: { p: PaneView; brief?: boolean }) {
  const effort = p.effort && brandOf(p.model) !== 'gemini' ? effortName(p.model, p.effort) : '';
  return (
    <span {...stylex.props(s.name)} title={effort ? `${p.name} · ${effort}` : p.name}>
      {brief ? p.name.replace(/^Claude /, '') : p.name}{effort && <small {...stylex.props(s.effort)}>{effort}</small>}
    </span>
  );
}

// One answer. Live panes draw their events, saved ones the answer. It follows its own end while the reader is there.
const PaneBody = memo(function PaneBody({ p }: { p: PaneView; n: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const follow = useRef(p.status === 'run' || p.status === 'queued');
  const rows = useMemo(() => buildTurn(p.events), [p.events, p.events.length]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  });
  const slow = p.status === 'run' && brandOf(p.model) !== 'claude';   // these programs hand the text over only when it is finished
  return (
    <div
      ref={ref}
      tabIndex={0}
      onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}
      data-council-body
      {...stylex.props(s.body)}
    >
      {p.status === 'queued' && <div {...stylex.props(s.muted)}>{pick('Gemini는 하나씩 차례로 답해요', 'Gemini models answer one at a time')}</div>}
      {p.tools.map((x, i) => <Fragment key={i}>{x.say && <Markdown text={x.say} />}<ToolRow name={x.name} args={x.args} out={x.out} /></Fragment>)}
      {rows.map((r, i) => (r.kind === 'error' ? null : <TurnRowView key={r.kind === 'tool' ? r.id : i} r={r} agentName="" />))}
      {p.content && <Markdown text={p.content} />}
      {p.status === 'run' && !rows.some(r => r.kind === 'text') && <ThinkingLine text={t('생각하는 중')} />}
      {slow && <div {...stylex.props(s.muted)}>{pick('답은 다 끝나면 한 번에 나와요', 'The answer appears all at once when it is finished')}</div>}
      {(p.error || p.status === 'error') && (
        <div {...stylex.props(s.error)}>{t(p.error || p.events.map(e => (e.type === 'error' ? e.v : '')).filter(Boolean).join('\n') || '응답 없음')}</div>
      )}
    </div>
  );
}, (a, b) => a.p.id === b.p.id && a.p.status === b.p.status && a.n === b.n && a.p.content === b.p.content);

function Columns({ panes, now, tall, focus }: { panes: PaneView[]; now: number; tall: boolean; focus?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const count = useRef(panes.length);
  // A member just called: bring its pane into view. A pane picked in the dashboard: the same.
  useEffect(() => {
    const el = ref.current;
    if (el && panes.length > count.current) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    count.current = panes.length;
  }, [panes.length]);
  useEffect(() => {
    const el = ref.current;
    const at = focus ? el?.querySelector<HTMLElement>(`[data-pane="${focus}"]`) : null;
    if (el && at) el.scrollLeft = at.offsetLeft - el.offsetLeft;
  }, [focus]);
  return (
    <div ref={ref} data-council="columns" {...stylex.props(s.columns, tall ? s.tall : s.short)}>
      {panes.map(p => (
        <section key={p.id} data-pane={p.id} aria-label={p.name} {...stylex.props(s.pane, panes.length > 3 ? s.fixed : s.share)}>
          <div {...stylex.props(s.head)}>
            <Avatar provider={p.provider} />
            <PaneName p={p} />
            <State p={p} now={now} />
          </div>
          <PaneBody p={p} n={p.events.length} />
        </section>
      ))}
    </div>
  );
}

function useWidth(ref: React.RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(1000);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

interface DashProps { panes: PaneView[]; now: number; tall: boolean; assistant: string; lead: string; onOpen: (id: string) => void }

function Dashboard({ panes, now, tall, assistant, lead, onOpen }: DashProps) {
  const ref = useRef<HTMLDivElement>(null);
  const narrow = useWidth(ref) < 760;
  const [picked, setPicked] = useState('');
  const p = panes.find(x => x.id === picked) ?? panes[0];
  const count = (...st: PaneStatus[]) => panes.filter(x => st.includes(x.status)).length;
  const started = panes.filter(x => x.at);
  const from = Math.min(...started.map(x => x.at));
  const took = started.length ? Math.max(...started.map(x => (x.status === 'run' ? now : x.at + x.secs))) - from : 0;
  const tokens = (k: 'in' | 'out') => {
    const known = panes.filter(x => x.tokens);
    return known.length ? known.reduce((a, x) => a + (x.tokens?.[k] ?? 0), 0).toLocaleString(LOCALE) : '–';
  };
  const stats: [string, string][] = [
    [pick('에이전트', 'Agents'), String(panes.length)],
    [t('완료'), String(count('done'))],
    [t('답하는 중'), String(count('run'))],
    ...(count('queued') ? [[pick('차례 대기', 'In line'), String(count('queued'))] as [string, string]] : []),
    ...(count('error', 'stopped', 'skipped') ? [[pick('답 없음', 'No answer'), String(count('error', 'stopped', 'skipped'))] as [string, string]] : []),
    [pick('받은 토큰', 'Tokens in'), tokens('in')],
    [pick('쓴 토큰', 'Tokens out'), tokens('out')],
    [pick('걸린 시간', 'Time taken'), clock(Math.max(0, took))],
  ];
  const log = panes.flatMap(x => x.log.map(l => ({ ...l, who: x.name }))).sort((a, b) => a.at - b.at).slice(-200);
  const logRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [log.length]);
  const hhmmss = (at: number) => new Date(at * 1000).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  return (
    <div ref={ref} data-council="dashboard" {...stylex.props(s.dash, tall ? s.tall : s.short, narrow && s.dashNarrow)}>
      <div {...stylex.props(s.box)}>
        <div {...stylex.props(s.boxTitle)}>{pick('에이전트', 'Agents')}</div>
        <div {...stylex.props(s.boxBody)}>
          <div {...stylex.props(s.itemIn)}>
            <Avatar provider="rise" />
            <b {...stylex.props(s.itemName)}>{assistant}</b>
            <span {...stylex.props(s.state)}>{lead}</span>
          </div>
          {panes.map(x => (
            <Button
              key={x.id}
              label={x.name}
              variant="ghost"
              size="sm"
              className="rise-row rise-row-fill"
              aria-pressed={x.id === p?.id}
              xstyle={x.id === p?.id ? [s.item, s.itemOn] : s.item}
              onClick={() => setPicked(x.id)}
              onDoubleClick={() => onOpen(x.id)}
            >
              <span {...stylex.props(s.itemIn, s.child)}>
                <Avatar provider={x.provider} />
                <span {...stylex.props(s.itemName)}><PaneName p={x} brief /></span>
                <State p={x} now={now} brief />
              </span>
            </Button>
          ))}
        </div>
      </div>
      {p && (
        <div {...stylex.props(s.box, narrow && s.boxAnswer)}>
          <div {...stylex.props(s.head)}>
            <Avatar provider={p.provider} />
            <PaneName p={p} />
            <State p={p} now={now} />
          </div>
          <PaneBody key={p.id} p={p} n={p.events.length} />
        </div>
      )}
      <div {...stylex.props(s.box)}>
        <div {...stylex.props(s.boxTitle)}>{pick('통계', 'Stats')}</div>
        <div {...stylex.props(s.boxBody, s.boxPad)}>
          {stats.map(([k, v]) => <div key={k} {...stylex.props(s.stat)}><span {...stylex.props(s.muted)}>{k}</span><span {...stylex.props(s.statNum)}>{v}</span></div>)}
        </div>
      </div>
      <div {...stylex.props(s.box, s.wide)}>
        <div {...stylex.props(s.boxTitle)}>{pick('활동 기록', 'Activity')}</div>
        <div ref={logRef} {...stylex.props(s.boxBody, s.boxPad)}>
          {!log.length && <div {...stylex.props(s.muted)}>{pick('아직 활동 없음', 'Nothing yet')}</div>}
          <div {...stylex.props(s.log)}>
            {log.map((l, i) => {
              const detail = l.name ? toolDetail(parseArgs(l.args ?? '')) : '';
              const text = l.name ? toolLabel(l.name) + (detail ? ` · ${detail.slice(0, 160)}` : '') : l.state === 'start' ? pick('답변 시작', 'Answer started') : STATE_TEXT[l.state ?? 'done']();
              return [
                <span key={`${i}a`} {...stylex.props(s.muted)}>{hhmmss(l.at)}</span>,
                <span key={`${i}b`} {...stylex.props(s.logName)}>{l.who}</span>,
                <span key={`${i}c`} {...stylex.props(s.logText)}>{text}</span>,
              ];
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// Members without an answer in this summary, and a check that did not run: said under the summary, never hidden.
function SumNotes({ panes, checked }: { panes: PaneView[]; checked?: boolean }) {
  const lost = panes.filter(p => p.status === 'error' || p.status === 'stopped' || p.status === 'skipped').map(p => p.name);
  if (!lost.length && checked !== false) return null;
  return (
    <div {...stylex.props(s.muted)}>
      {lost.length > 0 && <div>{pickf('정리에서 빠진 모델: {names}', 'Not in this summary: {names}', { names: lost.join(', ') })}</div>}
      {checked === false && <div>{pick('정리를 원문과 대조하지는 못했어요', "The summary wasn't checked against the answers")}</div>}
    </div>
  );
}

export function CouncilView({ id }: { id: string }) {
  const c = chats.useStore(st => chatOf(st, id));
  const assistant = settings.useStore(st => st.data?.assistant) || BRAND;
  const [chosen, setChosen] = useState<CouncilMode | undefined>(() => savedMode(id));
  const [focus, setFocus] = useState('');
  const [wrapping, setWrapping] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  const rounds = useMemo(() => savedRounds(c.messages), [c.messages]);
  const live = useMemo<LiveRound[]>(() => liveRounds(c.events), [c.events]);
  const busy = c.running || live.length > 0;   // after the end the progress stays until the saved answers are here
  const last = rounds[rounds.length - 1];
  const cur = live[live.length - 1];
  const answering = !!cur && cur.phase === 'answers';
  const now = useNow(c.running);

  const base = cur ? cur.panes : last ? last.panes : [];
  const fresh = !busy && !base.length;
  const agents: WarAgent[] = c.agents;
  const panes = useMemo(() => withNew(base, agents), [base, agents]);
  const mode: CouncilMode = chosen ?? (panes.length > 3 ? 'dashboard' : 'columns');
  const choose = (m: CouncilMode) => { setChosen(m); saveMode(id, m); };
  useEffect(() => { if (!answering) setWrapping(false); }, [answering]);

  // Follow the bottom while the reader is there; a new question always goes there.
  useLayoutEffect(() => { if (c.running) follow.current = true; }, [c.running]);
  useLayoutEffect(() => { const el = scroller.current; if (el && follow.current) el.scrollTop = el.scrollHeight; });

  const done = panes.filter(p => p.status === 'done').length;
  const asked = panes.filter(p => p.status !== 'next').length;
  const progress = pickf('{n}개 중 {done}개 완료', '{done} of {n} answered', { n: asked, done });
  const lead = answering ? pick('답을 기다리는 중', 'Waiting for the answers') : cur ? cur.phase === 'check' ? pick('원문과 대조하는 중', 'Checking against the answers') : t('정리하는 중') : last?.sum ? t('완료') : '';
  const status = c.running
    ? (answering ? progress : lead)
    : pickf('여러 모델이 동시에 답하고, {name}{josa} 하나로 정리해요', 'Several models answer at once, and {name} sums it up', { name: assistant, josa: josaOf(assistant) });

  const board = (ps: PaneView[], tall: boolean) => (mode === 'columns'
    ? <Columns panes={ps} now={now} tall={tall} focus={focus} />
    : <Dashboard panes={ps} now={now} tall={tall} assistant={assistant} lead={lead} onOpen={x => { setFocus(x); choose('columns'); }} />);
  const msg = (m: Parameters<typeof Message>[0]['m'], index: number, isLast: boolean) => (
    <Message m={m} index={index} isLast={isLast && !c.running} editable={!c.running} war agentName={assistant} room={id} end={index === c.messages.length - 1} />
  );
  const wrap = async () => {
    setWrapping(true);
    try { await ep.wrapCouncil(id); } catch (e) { setWrapping(false); showToast(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div {...stylex.props(s.root)}>
      {/* Nothing asked yet: the mark and the line under it say what the room does, and there is no view to choose. */}
      {!fresh && <div {...stylex.props(s.bar)}>
        <span {...stylex.props(s.barText)} title={status} role="status">{status}</span>
        <SegmentedControl label={pick('보기', 'View')} size="sm" value={mode} onChange={v => choose(v as CouncilMode)}>
          <SegmentedControlItem value="columns" label={pick('세로 창', 'Columns')} />
          <SegmentedControlItem value="dashboard" label={pick('대시보드', 'Dashboard')} />
        </SegmentedControl>
      </div>}
      <div
        ref={scroller}
        onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
        {...stylex.props(s.scroll)}
      >
        {fresh && <div {...stylex.props(s.hello)}><RoomHello icon="council" title={t('Council')} sub={status} /></div>}
        {rounds.map(r => {
          const isLast = r === last, open = isLast && !busy;
          // Stopped with something to keep (an answer, or a summary cut short): Continue asks only the members that have not answered.
          const goOn = open && (r.sum ? !!r.sum.cut : r.panes.some(p => p.status !== 'error'));
          const failed = open && !r.sum && !goOn;
          return (
            <div key={r.userIndex} {...stylex.props(s.round, isLast && answering && live.length === 1 && s.fill)}>
              {r.user && msg(r.user, r.userIndex, false)}
              {open ? (panes.length > 0 && board(panes, false))
                : r.panes.length > 0 && <PastAnswers panes={r.panes} now={now} />}
              {r.sum && <div {...stylex.props(s.sum)}>{msg(r.sum, r.sumIndex, isLast)}<SumNotes panes={r.panes} checked={r.sum.checked} /></div>}
              {goOn && <GoOn at={r.sum ? pick('정리', 'Summary') : pickf('{n}개 중 {done}개 완료', '{done} of {n} answered', { n: r.panes.length, done: r.panes.filter(p => p.status === 'done').length })} />}
              {failed && (
                <div {...stylex.props(s.wait)}>
                  <span {...stylex.props(s.muted)}>
                    {c.error ? t(c.error) : r.panes.length && r.panes.every(p => p.status === 'error') ? pick('답한 모델이 없어요. 이유는 각 창에 있어요', 'No model answered. Each pane says why') : t('응답 중단됨')}
                  </span>
                  <Button label={t('다시 시도')} variant="secondary" size="sm" onClick={retryLast} />
                </div>
              )}
              {isLast && c.running && !live.length && <ThinkingLine text={t('생각하는 중')} />}
              {isLast && live.map((l, k) => {
                const on = k === live.length - 1;
                const rows = buildTurn(l.rest);
                const mine = rows.filter(x => x.kind === 'user');
                const sum = rows.filter(x => x.kind !== 'user');
                return (
                  <div key={k} {...stylex.props(s.round, on && l.phase === 'answers' && s.tall)}>
                    {on ? board(panes, l.phase === 'answers') : <PastAnswers panes={l.panes} now={now} />}
                    {on && l.phase === 'answers' && (
                      <div {...stylex.props(s.wait)}>
                        <Avatar provider="rise" />
                        <span {...stylex.props(s.muted)}>{progress}</span>
                        {done > 0 && done < asked && (
                          <Button label={pick('지금 정리하기', 'Sum up now')} variant="secondary" size="sm" isDisabled={wrapping} onClick={() => void wrap()} />
                        )}
                      </div>
                    )}
                    {sum.length > 0 && (
                      <div {...stylex.props(s.sum)}>
                        {sum.map((x, j) => <TurnRowView key={j} r={x} agentName={assistant} />)}
                        {on && l.phase === 'sum' && !sum.some(x => x.kind === 'text') && <ThinkingLine text={t('정리하는 중')} />}
                        {on && l.phase === 'check' && <ThinkingLine text={pick('원문과 대조하는 중', 'Checking against the answers')} />}
                      </div>
                    )}
                    {mine.map((x, j) => <TurnRowView key={`u${j}`} r={x} agentName={assistant} />)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// An earlier question: its answers stay one click away.
function PastAnswers({ panes, now }: { panes: PaneView[]; now: number }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible isOpen={open} onOpenChange={setOpen} chevronPosition="start" className="rise-fold" trigger={<span>{pickf('각자의 답 {n}개', '{n} separate answers', { n: panes.length })}</span>}>
      {open && <Columns panes={panes} now={now} tall={false} />}
    </Collapsible>
  );
}
