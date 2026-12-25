// The NOCA bar: opened with the button beside the profile, it floats over every app. What is written (or said) here goes
// straight to NOCA, without the assistant and without a card: the user has just written it. The work is kept as a chat.
//   nothing running: the box · with the last result under it (done, could not finish, stopped)
//   blocked (a macOS permission or Claude is missing): why, and Open Plugins
//   turning on / waiting / working: what it does now, and Stop. The box is away: what NOCA types must never land here
//   NOCA asks: the question, a box for the answer, Stop · single actions that need a yes: Allow, Deny
// Closing it while NOCA works leaves the work going (the app shows its own Stop then); it comes back with a question or the result.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import * as ep from '../api/endpoints';
import type { NocaBar } from '../api/types';
import { askText } from '../chat/ApprovalCard';
import { Glyph, MIC_SVG } from '../chat/composer/glyphs';
import { Markdown } from '../chat/Markdown';
import { Icon } from '../components/Icon';
import { ServiceLogo } from '../components/ServiceLogo';
import { nativeBar, nativeVoice } from '../bridge/native';
import { useShellEvent } from '../bridge/useShellEvent';
import { isNativeApp } from '../config';
import { pick, t } from '../i18n';
import { pillFont, pillXs } from '../pages/plugins/pill';
import { connectLive, onLive } from '../state/live';

const s = stylex.create({
  box: { display: 'flex', flexDirection: 'column', boxSizing: 'border-box', width: '100%', padding: 10, cursor: 'default', fontSize: 14, color: 'var(--color-text-primary)' },
  row: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 36, minWidth: 0 },
  top: { alignItems: 'flex-start' },
  logo: { width: 28, height: 36, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, minWidth: 0, resize: 'none', borderWidth: 0, outline: 'none', padding: '7px 0', margin: 0, backgroundColor: 'transparent', color: 'inherit', fontSize: 15, lineHeight: '22px', height: 36, maxHeight: 146, overflowY: 'auto', fontFamily: 'inherit', boxSizing: 'border-box' },
  answer: { padding: '7px 10px', borderRadius: 10, backgroundColor: 'var(--rise-code)', fontSize: 14 },
  round: { width: 30, height: 30, borderRadius: '50%', flex: 'none', padding: 0 },
  send: { backgroundColor: 'var(--color-accent)' },
  off: { opacity: 0.35 },
  ink: { display: 'flex', color: 'var(--color-on-accent)' },
  hint: { marginLeft: 36, paddingBottom: 2, fontSize: 12, lineHeight: 1.5, color: 'var(--color-text-secondary)' },
  bad: { color: 'var(--color-error)', overflowWrap: 'anywhere' },
  now: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.4 },
  line: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  step: { fontWeight: 500 },
  small: { fontSize: 12, color: 'var(--color-text-secondary)' },
  part: { marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 },
  words: { maxHeight: 240, overflowY: 'auto', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', lineHeight: 1.6 },
  result: { maxHeight: 260, overflowY: 'auto', overflowWrap: 'anywhere' },
  foot: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 },
  grow: { flex: 1, minWidth: 0 },
});

const ENGINE: Record<string, [string, string]> = { engine: ['엔진 켜는 중', 'Starting the engine'], agent: ['에이전트 준비 중', 'Setting up the agent'], controls: ['화면 조작 준비 중', 'Setting up screen control'] };
const KEEP = 'rise-noca-chat';   // the chat this bar gave its last job in: the next job goes on there until the bar is closed
const why = (e: unknown) => (e instanceof Error ? e.message : String(e));

// What it is doing now, in one line.
function doing(b: NocaBar): string {
  const step = [...b.steps].reverse().find(x => !x.done) ?? b.steps[b.steps.length - 1];
  if (b.wait) return pick('다른 일이 끝나기를 기다리는 중', 'Waiting for another job to finish');
  if (b.state === 'starting' || step?.id.endsWith(':up') && !step.done) return `${pick('NOCA 켜는 중', 'Turning on NOCA')}${ENGINE[b.step] ? ` · ${pick(...ENGINE[b.step])}` : ''}`;
  if (!step || step.id.endsWith(':up') || step.ask) return pick('무엇을 할지 정하는 중', 'Planning');
  return step.label;
}

export function Bar() {
  const [b, setB] = useState<NocaBar | null>(null);
  const [lost, setLost] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [voice, setVoice] = useState<'idle' | 'listening' | 'transcribing'>('idle');
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const open = useRef(true);
  const seq = useRef(0);
  const chat = useRef(sessionStorage.getItem(KEEP) ?? '');
  const keep = (id: string) => { chat.current = id; sessionStorage.setItem(KEEP, id); };

  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const now = await ep.nocaBar(chat.current);
      if (n === seq.current) { setB(now); setLost(false); }
    } catch { if (n === seq.current) setLost(true); }   // the brain is starting again
  }, []);

  const running = !!b?.running;
  const ask = running ? b?.ask ?? null : null;
  const working = running && !ask;
  const blocked = !!b && !running && (!b.installed || b.need.length > 0 || !b.claude);
  const mine = !!b && !!b.chat && b.chat === chat.current;

  useEffect(() => {
    void refresh();
    const stop = connectLive(), off = [onLive('noca', () => void refresh()), onLive('chats', () => void refresh())];
    return () => { stop(); off.forEach(f => f()); };
  }, [refresh]);
  useEffect(() => {
    if (!running && !lost) return;
    const h = setInterval(() => void refresh(), 700);
    return () => clearInterval(h);
  }, [running, lost, refresh]);

  // The panel is as high as what it shows.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => nativeBar({ action: 'size', height: Math.ceil(el.offsetHeight) }));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  // While NOCA works the panel takes no typing: the keys NOCA presses belong to the app it works in.
  useEffect(() => { nativeBar({ action: 'busy', on: working }); }, [working]);

  useEffect(() => { nativeBar({ action: 'chat', chat: b?.chat ?? '' }); }, [b?.chat]);

  // Hidden while its own job runs: come back with a question or the result.
  const before = useRef({ running: false, ask: '' });
  useEffect(() => {
    if (!open.current && mine && ((before.current.running && !running) || (ask && ask.id !== before.current.ask))) nativeBar({ action: 'show' });
    before.current = { running, ask: ask?.id ?? '' };
  }, [running, ask, mine]);

  useShellEvent('riseBar', on => {
    open.current = on;
    if (on) { void refresh(); field.current?.focus(); return; }
    if (voice !== 'idle') nativeVoice('cancel');
    if (!running) { keep(''); setText(''); setError(''); setB(x => (x ? { ...x, chat: '', text: '', steps: [], answer: '', failed: '', stopped: false } : x)); }   // the next opening starts afresh
  });
  useShellEvent('riseVoiceState', setVoice);
  useShellEvent('riseDictation', ({ text: said, sendNow }) => {
    if (!open.current) return;   // closed meanwhile: nothing is started behind the user's back
    const all = text.trim() ? `${text.trimEnd()} ${said}` : said;
    setText(all);
    if (sendNow) void submit(all);
    else field.current?.focus();
  });

  useEffect(() => {   // the box grows with its text
    const el = field.current;
    if (!el) return;
    el.style.height = '36px';
    el.style.height = `${Math.min(146, Math.max(36, el.scrollHeight))}px`;
  }, [text, ask?.id, running]);

  const act = async (job: () => Promise<unknown>) => {
    if (sending) return;
    setSending(true);
    setError('');
    try { await job(); } catch (e) { setError(why(e)); }
    setSending(false);
    await refresh();
  };
  async function submit(words = text): Promise<void> {
    const w = words.trim();
    if (!w || sending) return;
    await act(async () => {
      if (ask) await ep.approve(ask.id, 'allow', w);
      else {
        const now = await ep.nocaAsk(w, chat.current);
        keep(now.chat);
        seq.current++;
        setB(now);
        nativeBar({ action: 'aside' });   // TOP G's window steps aside: NOCA works in the other apps
      }
      setText('');
    });
  }
  const stop = () => act(() => ep.nocaAct('halt'));
  const answer = (d: 'allow' | 'deny') => act(() => ep.approve(ask!.id, d));

  // On the window, not on the box: Esc closes the bar also when nothing in it has the cursor.
  const quiet = !running && voice === 'idle';
  useEffect(() => {
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && !e.isComposing && e.keyCode !== 229 && quiet) { e.preventDefault(); nativeBar({ action: 'hide' }); } };
    const back = () => { if (document.activeElement === document.body) field.current?.focus(); };   // the panel takes the keys again: they go into the box
    window.addEventListener('keydown', esc);
    window.addEventListener('focus', back);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('focus', back); };
  }, [quiet]);
  const onFieldKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    void submit();
  };
  const onDrag = (e: MouseEvent) => {   // the panel has no title bar: any place that is not a control or text moves it
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, textarea, a, [data-words]')) return;
    e.preventDefault();   // the cursor stays in the box
    nativeBar({ action: 'drag' });
  };

  const typed = !!ask && !!ask.ask;
  const canType = !working && !blocked && (!ask || typed);
  const close = <IconButton label={pick('NOCA 닫기', 'Hide NOCA')} variant="ghost" xstyle={s.round} icon={<Icon name="x" size={16} />} onClick={() => nativeBar({ action: 'hide' })} />;
  const stopper = <Button label={pick('멈추기', 'Stop')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} isDisabled={sending} onClick={() => void stop()} />;
  const write = canType && (
    <div {...stylex.props(s.row, s.top)}>
      {!ask && <span {...stylex.props(s.logo)}><ServiceLogo id="noca" size={20} /></span>}
      <textarea ref={field} rows={1} value={text} autoFocus spellCheck={false} aria-label={ask ? pick('답', 'Answer') : pick('NOCA에게 맡길 일', 'Job for NOCA')} onChange={e => setText(e.target.value)} onKeyDown={onFieldKey}
        placeholder={voice === 'listening' ? pick('듣는 중… Enter로 보내기, esc로 취소', 'Listening… Enter to send, esc to cancel') : voice === 'transcribing' ? t('받아쓰는 중…')
          : ask ? pick('답 쓰기', 'Write your answer') : b?.answer || b?.failed || b?.stopped ? pick('이어서 시킬 일', 'What next?') : pick('이 Mac에서 할 일을 적어 주세요', 'Tell NOCA what to do on this Mac')}
        {...stylex.props(s.field, !!ask && s.answer)} />
      <div {...stylex.props(s.row)}>
        {voice === 'transcribing' ? <Spinner aria-label={t('받아쓰는 중…')} />
          : voice === 'listening' ? <IconButton label={t('받아쓰기 취소')} variant="ghost" xstyle={s.round} icon={<Icon name="x" size={16} />} onClick={() => nativeVoice('cancel')} />
            : isNativeApp && <IconButton label={t('받아쓰기')} variant="ghost" xstyle={s.round} icon={<Glyph markup={MIC_SVG} />} onClick={() => nativeVoice('start')} />}
        <IconButton label={voice === 'listening' ? t('받아쓰기 후 보내기') : ask ? pick('답 보내기', 'Send answer') : pick('맡기기', 'Start')} variant="primary" isDisabled={sending || (voice !== 'listening' && !text.trim())}
          xstyle={[s.round, s.send, (sending || (voice !== 'listening' && !text.trim())) && s.off]} icon={<span {...stylex.props(s.ink)}><Icon name={voice === 'listening' ? 'check' : 'send'} size={16} /></span>}
          onClick={() => (voice === 'listening' ? nativeVoice('done') : void submit())} />
        {!ask && voice === 'idle' && close}
      </div>
    </div>
  );
  const shown = !running && mine && (b.answer || b.failed || b.stopped);
  const state = lost ? 'lost' : blocked ? 'blocked' : ask ? 'ask' : working ? 'work' : shown ? 'result' : 'idle';

  return (
    <div ref={box} {...stylex.props(s.box)} data-bar={state} onMouseDown={onDrag}>
      {(working || ask) && b && (
        <div {...stylex.props(s.row)}>
          <span {...stylex.props(s.logo)}>{ask ? <ServiceLogo id="noca" size={20} /> : <Spinner aria-label={pick('이 Mac에서 일하는 중', 'Working on this Mac')} />}</span>
          <div {...stylex.props(s.now)} aria-live="polite">
            <span {...stylex.props(s.line, s.step)}>{ask ? (typed ? pick('NOCA의 질문', 'NOCA asks') : askText('mcp__mac__noca', ask).title) : doing(b)}</span>
            <span {...stylex.props(s.line, s.small)}>{b.text}</span>
          </div>
          {stopper}
          {close}
        </div>
      )}
      {ask && (
        <div {...stylex.props(s.part)}>
          {typed && ask.cut && <span {...stylex.props(s.small)}>{pick('하던 동작이 중간에 끊겨서 됐는지 몰라요. 지금 어떤 상태인지 적어 주면 이어서 해요', 'An action was cut off, so NOCA cannot tell whether it worked. Write what you see now, and it goes on')}</span>}
          <div data-words {...stylex.props(s.words)}>{typed ? ask.ask : askText('mcp__mac__noca', ask).body}</div>
          {typed ? write : (
            <div {...stylex.props(s.foot)}>
              <Button label={t('허용')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} isDisabled={sending} onClick={() => void answer('allow')} />
              <Button label={t('거부')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} isDisabled={sending} onClick={() => void answer('deny')} />
            </div>
          )}
        </div>
      )}
      {!ask && write}
      {blocked && b && (
        <div {...stylex.props(s.row)}>
          <span {...stylex.props(s.logo)}><ServiceLogo id="noca" size={20} /></span>
          <span {...stylex.props(s.grow)}>{!b.installed ? pick('NOCA가 설치되어 있지 않아요', 'NOCA is not installed') : !b.claude ? pick('Claude 연결이 필요해요 (설정 › 두뇌)', 'Needs Claude connected (Settings › Brains)') : pick('macOS의 허락이 필요해요', 'NOCA needs a macOS permission')}</span>
          <Button label={!b.claude && b.installed ? pick('설정 열기', 'Open Settings') : pick('플러그인 열기', 'Open Plugins')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont}
            onClick={() => nativeBar({ action: 'open', route: !b.claude && b.installed ? 'settings/brains' : 'plugins' })} />
          {close}
        </div>
      )}
      {error && <div {...stylex.props(s.hint, s.bad)} role="alert">{error}</div>}
      {state === 'idle' && !error && <div {...stylex.props(s.hint)}>{pick('마우스와 키보드를 직접 써요. 일하는 동안 esc를 누르면 멈춰요', 'It uses the mouse and keyboard itself. Press esc while it works to stop it')}</div>}
      {state === 'lost' && !error && <div {...stylex.props(s.hint)}>{pick('TOP G에 연결하는 중…', 'Connecting to TOP G…')}</div>}
      {shown && b && (
        <div {...stylex.props(s.part)} data-result={b.failed ? 'failed' : b.stopped ? 'stopped' : 'done'}>
          {b.answer ? <div data-words {...stylex.props(s.result)}><Markdown text={b.answer} /></div>
            : <div data-words {...stylex.props(s.words, !!b.failed && s.bad)}>{b.failed ? `${pick('끝내지 못했어요', 'Could not finish')}: ${b.failed}` : pick('멈췄어요. 한 데까지는 그대로 남아 있어요', 'Stopped. What was done so far stays as it is')}</div>}
          <div {...stylex.props(s.foot)}>
            <span {...stylex.props(s.grow, s.line, s.small)}>{b.text}</span>
            <Button label={pick('대화로 보기', 'Open chat')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => nativeBar({ action: 'open', route: `c/${b.chat}` })} />
          </div>
        </div>
      )}
    </div>
  );
}
