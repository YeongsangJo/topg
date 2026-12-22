// The in-page login terminal for one brain (classic brainLogin L1658-1697). Shared with package F (onboarding).
// It opens WebSocket /api/brains/<id>/login (the brain runs the official CLI login there). Server bytes are shown
// as text; the client sends {cols, rows} once, and {input} for the code. The socket close is the signal that it ended.
// States: getting the program ready (first time only, a progress bar) → opening → the page is open: the program opens it in the
// browser itself, once, and goes on when the user has signed in; the button here only opens it again → ended: Restart.
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { t, pick, pickf } from '../../i18n';
import { getBrains, getPrepare, prepareBrain, type BrainPrepare } from '../../api/endpoints';
import { showToast } from '../../components/Toast';

const styles = stylex.create({
  box: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, padding: '12px 16px', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
  input: { flex: '1 1 180px', minWidth: 0, maxWidth: 320 },
  state: { fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere', margin: 0 },
  log: {
    margin: 0, padding: 10, borderRadius: 8, maxHeight: 200, overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere', backgroundColor: 'var(--color-background-muted)', fontFamily: 'var(--font-family-code)',
  },
  summary: { fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' },
});

// Strip the terminal escape codes (classic stripAnsi L1658).
const stripAnsi = (s: string) => s.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');

export interface BrainLoginProps {
  brainId: string;          // 'claude' | 'gpt' | 'gemini'
  name: string;             // display name, for the toast
  onDone?: () => void;      // the brain reports logged in (the socket closed and /api/brains says loggedIn)
}

export function BrainLogin({ brainId, name, onDone }: BrainLoginProps) {
  const [again, setAgain] = useState(false);   // the page was opened by the button: that Claude page ends with a code
  const [prep, setPrep] = useState<BrainPrepare | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [url, setUrl] = useState('');
  const [log, setLog] = useState('');
  const [state, setState] = useState('');
  const [closed, setClosed] = useState(false);
  const [code, setCode] = useState('');
  const ready = !!prep?.ready, opens = prep?.opens !== false;
  const needsCode = brainId === 'gemini' || (brainId === 'claude' && (again || !opens));   // ChatGPT, and the page Claude opened itself, finish in the browser
  const socket = useRef<WebSocket | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  // The sign-in program: started downloading when the brain was picked; whatever is left is shown here.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = (p: Promise<BrainPrepare>) => p.then(x => {
      if (!live) return;
      setPrep(x);
      if (!x.ready && !x.error) timer = setTimeout(() => look(getPrepare(brainId)), 500);
    }).catch(e => { if (live) setPrep({ ready: false, busy: false, done: 0, total: 0, opens: true, error: e instanceof Error ? e.message : String(e) }); });
    setPrep(null);
    void look(prepareBrain(brainId));
    return () => { live = false; clearTimeout(timer); };
  }, [brainId, attempt]);

  useEffect(() => {
    if (!ready) return;
    setAgain(false);
    setUrl('');
    setLog('');
    setState('');
    setClosed(false);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/api/brains/${brainId}/login`);
    ws.binaryType = 'arraybuffer';
    socket.current = ws;
    const dec = new TextDecoder();
    let raw = '';
    let found = false;
    ws.onopen = () => { if (ws.readyState === 1) ws.send(JSON.stringify({ cols: 200, rows: 50 })); };
    ws.onmessage = e => {
      raw += dec.decode(new Uint8Array(e.data as ArrayBuffer), { stream: true });
      setLog(stripAnsi(raw).slice(-4000));
      if (!found) {
        const m = raw.match(/https:\/\/[^\s\x07\x1b"'<>]+/);
        if (m) { found = true; setUrl(m[0]); }
      }
    };
    ws.onclose = () => {
      if (socket.current === ws) socket.current = null;
      setClosed(true);
      const failed = () => setState(t('로그인이 완료되지 않았어요. 아래 버튼으로 다시 시도하세요.'));
      getBrains().then(list => {
        if (list.find(x => x.id === brainId)?.loggedIn) {
          showToast(pickf('{name} 로그인됨', 'Logged in to {name}', { name }));
          done.current?.();
        } else {
          failed();
        }
      }).catch(failed);
    };
    return () => {
      ws.onclose = null;
      ws.close();
      if (socket.current === ws) socket.current = null;
    };
  }, [brainId, attempt, name, ready]);

  const sendCode = () => {
    const c = code.trim();
    if (!c) return;
    const ws = socket.current;
    if (ws && ws.readyState === 1) ws.send(JSON.stringify({ input: c + '\r' }));
    setState(t('연결하는 중…'));
    setCode('');
  };

  if (!ready) {
    const pct = prep?.total ? Math.floor(prep.done / prep.total * 100) : 0;
    return (
      <div {...stylex.props(styles.box)}>
        {prep?.error ? (
          <>
            <p {...stylex.props(styles.state)}>{pickf('{name} 준비 실패: {why}', 'Could not get {name} ready: {why}', { name, why: prep.error })}</p>
            <div {...stylex.props(styles.row)}><Button variant="secondary" size="sm" label={t('다시 시도')} onClick={() => setAttempt(a => a + 1)} /></div>
          </>
        ) : (
          <>
            <ProgressBar label={pickf('{name} 준비하는 중 (처음 한 번만)', 'Getting {name} ready (first time only)', { name })} value={pct} max={100} />
            <p {...stylex.props(styles.state)}>{prep?.total ? `${pct}% · ${Math.round(prep.done / 1e6)} / ${Math.round(prep.total / 1e6)} MB` : '…'}</p>
          </>
        )}
      </div>
    );
  }
  const openPage = () => {
    window.open(url, '_blank', 'noopener');
    setAgain(true);
    setState(brainId === 'gpt' ? t('브라우저에서 로그인한 뒤 계속을 누르면 돼요') : t('받은 코드를 아래에 붙여 넣으세요'));
  };
  return (
    <div {...stylex.props(styles.box)}>
      {!closed && (
        <div {...stylex.props(styles.row)}>
          {opens && <span {...stylex.props(styles.state)}>{url ? pick('브라우저에 로그인 페이지를 열었어요', 'The sign-in page opened in your browser') : pick('로그인 페이지를 여는 중', 'Opening the sign-in page')}</span>}
          {url && <Button variant={opens ? 'secondary' : 'primary'} size="sm" label={opens ? pick('안 열렸으면 다시 열기', 'No page? Open it again') : t('로그인 페이지 열기')} onClick={openPage} />}
          {!url && !opens && <Button variant="secondary" size="sm" label={t('로그인 페이지 준비 중…')} isDisabled onClick={() => undefined} />}
        </div>
      )}
      {closed && (
        <div {...stylex.props(styles.row)}>
          <Button variant="secondary" size="sm" label={t('다시 시작')} onClick={() => setAttempt(a => a + 1)} />
        </div>
      )}
      {needsCode && !closed && (
        <div {...stylex.props(styles.row)}>
          <div {...stylex.props(styles.input)}>
            <TextInput label={t('로그인 후 받은 코드를 붙여 넣으세요')} isLabelHidden size="sm" placeholder={t('로그인 후 받은 코드를 붙여 넣으세요')} value={code} onChange={setCode}
              onKeyDown={e => { if (e.key === 'Enter') sendCode(); }} />
          </div>
          <Button variant="secondary" size="sm" label={t('연결')} isDisabled={!code.trim()} onClick={sendCode} />
        </div>
      )}
      {state && <p {...stylex.props(styles.state)}>{state}</p>}
      <Collapsible className="rise-fold" defaultIsOpen={false} trigger={<span {...stylex.props(styles.summary)}>{t('문제가 있으면 진행 화면 보기')}</span>}>
        <pre {...stylex.props(styles.log)}>{log}</pre>
      </Collapsible>
    </div>
  );
}
