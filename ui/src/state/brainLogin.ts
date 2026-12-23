// Signing in to a brain, kept outside the screens. It used to live in the sign-in box: opening another tab closed the box, which closed
// the socket, and the brain then killed the sign-in program (or the 300 MB download went on with nothing to show it). Now the box only
// draws what is here. A sign-in nobody looks at any more is given up after ten minutes.
// The brain runs the official CLI login behind WebSocket /api/brains/<id>/login: its bytes are shown as text, the client sends
// {cols, rows} once and {input} for the code. The socket's close is the signal that it ended.
import { createStore } from './store';
import { getBrains, getPrepare, prepareBrain, type BrainPrepare } from '../api/endpoints';
import { showToast } from '../components/Toast';
import { t, pickf } from '../i18n';

export interface LoginView {
  prep: BrainPrepare | null;   // the sign-in program: ready, or how much of it is here
  url: string;                 // the sign-in page
  log: string;                 // what the program printed
  note: string;                // what to do now, or why it did not work
  closed: boolean;             // the program ended without a sign-in
  again: boolean;              // the page was opened by the button: that Claude page ends with a code
  code: string;                // typed, not sent yet
}
const BLANK: LoginView = { prep: null, url: '', log: '', note: '', closed: false, again: false, code: '' };

export const logins = createStore<{ open: string | null; by: Record<string, LoginView> }>({ open: null, by: {} });   // open: the box shown in Settings
export const loginOf = (s: { by: Record<string, LoginView> }, id: string): LoginView => s.by[id] ?? BLANK;
export const setLogin = (id: string, patch: Partial<LoginView>): void => logins.set(s => ({ by: { ...s.by, [id]: { ...(s.by[id] ?? BLANK), ...patch } } }));

interface Run { name: string; done?: () => void; ws?: WebSocket; away?: ReturnType<typeof setTimeout> }
const runs = new Map<string, Run>();
const AWAY_MS = 10 * 60 * 1000;

// Strip the terminal escape codes (classic stripAnsi L1658).
const stripAnsi = (s: string) => s.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r/g, '');

// A box for this brain is on screen: join the sign-in that runs, or start one. Returns what to call when the box goes.
export function watchLogin(id: string, name: string, done?: () => void): () => void {
  const r = runs.get(id);
  if (r) { clearTimeout(r.away); Object.assign(r, { name, done }); } else startLogin(id, name, done);
  return () => {
    const now = runs.get(id);
    if (now) { clearTimeout(now.away); now.away = setTimeout(() => cancelLogin(id), AWAY_MS); }
  };
}

export function startLogin(id: string, name = runs.get(id)?.name ?? id, done = runs.get(id)?.done): void {
  cancelLogin(id, true);
  const r: Run = { name, done };
  runs.set(id, r);
  setLogin(id, BLANK);
  const look = (p: Promise<BrainPrepare>): void => void p.then(x => {
    if (runs.get(id) !== r) return;
    setLogin(id, { prep: x });
    if (x.ready) connect(id, r);
    else if (!x.error) setTimeout(() => { if (runs.get(id) === r) look(getPrepare(id)); }, 500);
  }).catch(e => { if (runs.get(id) === r) setLogin(id, { prep: { ready: false, busy: false, done: 0, total: 0, opens: true, error: e instanceof Error ? e.message : String(e) } }); });
  look(prepareBrain(id));
}

function connect(id: string, r: Run): void {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/brains/${id}/login`);
  ws.binaryType = 'arraybuffer';
  r.ws = ws;
  const dec = new TextDecoder();
  let raw = '';
  ws.onopen = () => ws.send(JSON.stringify({ cols: 200, rows: 50 }));
  ws.onmessage = e => {
    raw += dec.decode(new Uint8Array(e.data as ArrayBuffer), { stream: true });
    setLogin(id, { log: stripAnsi(raw).slice(-4000), url: loginOf(logins.get(), id).url || (raw.match(/https:\/\/[^\s\x07\x1b"'<>]+/)?.[0] ?? '') });
  };
  ws.onclose = () => {
    if (runs.get(id) !== r) return;
    r.ws = undefined;
    setLogin(id, { closed: true });
    const failed = () => { if (runs.get(id) === r) setLogin(id, { note: t('로그인이 완료되지 않았어요. 아래 버튼으로 다시 시도하세요.') }); };
    getBrains().then(list => {
      if (!list.find(x => x.id === id)?.loggedIn) return failed();
      if (runs.get(id) !== r) return;
      cancelLogin(id);
      showToast(pickf('{name} 로그인됨', 'Logged in to {name}', { name: r.name }));
      r.done?.();
    }).catch(failed);
  };
}

export function sendLoginCode(id: string): void {
  const code = loginOf(logins.get(), id).code.trim();
  const ws = runs.get(id)?.ws;
  if (!code || ws?.readyState !== 1) return;
  ws.send(JSON.stringify({ input: code + '\r' }));
  setLogin(id, { note: t('연결하는 중…'), code: '' });
}

// Give it up (start over, or nobody came back). keep: the box stays open for the next try.
export function cancelLogin(id: string, keep = false): void {
  const r = runs.get(id);
  runs.delete(id);
  clearTimeout(r?.away);
  if (r?.ws) { r.ws.onclose = null; r.ws.close(); }
  logins.set(s => {
    const { [id]: _gone, ...by } = s.by;
    return { by, ...(!keep && s.open === id ? { open: null } : {}) };
  });
}
