import { BRAND } from '../../config';
// Connect, paste-URL, and disconnect flows for plugins (classic connectPlugin L1372-1399, offResult L1371).
// One store shared by the Plugins page cards (PluginCard) and the in-chat card (ConnectCard, S5).
import { createStore } from '../../state/store';
import { refreshPlugins } from '../../state/resources';
import * as ep from '../../api/endpoints';
import { takeOver } from '../../panels/actions';
import { showToast } from '../../components/Toast';
import { copyText } from '../../lib/copy';
import { navigate } from '../../state/route';
import { t } from '../../i18n';
import type { ConnectResult, PluginInfo } from './types';

interface FlowState {
  waiting: string | null;          // plugin whose sign-in is being waited for (one at a time, as classic plWait)
  code: string;                    // GitHub device code shown on the card
  ask: string | null;              // paste-URL plugin whose address field is open (classic plAsk)
  open: Record<string, boolean>;   // expanded connected cards
  done: Record<string, boolean>;   // connected while a chat card was waiting: that card says "ask again"
  setup: { id: string; name: string; info: ConnectResult } | null;   // "연결 준비": the user makes their own Google or Slack app
}

export const pluginFlow = createStore<FlowState>({ waiting: null, code: '', ask: null, open: {}, done: {}, setup: null });

// Classic waits up to three minutes, checking every two seconds, only while a sign-in is in progress.
// This is a bounded wait for a user action, not a background refresh (ARCHITECTURE section 3.2).
const WAIT_TRIES = 90;
const WAIT_MS = 2000;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const failToast = (e: unknown) => showToast(t('연결 실패: ') + message(e));

// The shared list is typed unknown[] (state/resources.ts). The cast happens here, once.
export async function readPlugins(): Promise<PluginInfo[]> {
  return (await ep.listPlugins()) as PluginInfo[];
}

export function setOpen(id: string, on: boolean): void {
  pluginFlow.set(s => ({ open: { ...s.open, [id]: on } }));
}

// Connect (classic L1372-1399). Response kinds: needUrl (paste), needClient, vm (site login), url (OAuth, GitHub).
const connecting = new Set<string>();   // a second press while the first is still asking does nothing (no second login window)
export async function connectPlugin(id: string, name: string, body: Record<string, string> = {}): Promise<void> {
  if (connecting.has(id)) return;
  connecting.add(id);
  let before: number | undefined | false = false;
  try {
    before = await connectOnce(id, name, body);
  } finally {
    connecting.delete(id);   // only while asking: once the login window is open, pressing again may start over
  }
  if (before !== false) await waitForSignIn(id, name, before);
}

// Asks the brain and opens the login. Returns the sign-in stamp to wait from, or false when there is nothing to wait for.
async function connectOnce(id: string, name: string, body: Record<string, string>): Promise<number | undefined | false> {
  let r: ConnectResult;
  try {
    r = (await ep.connectPlugin(id, body)) as ConnectResult;
  } catch (e) {
    failToast(e);
    return false;
  }
  if (r.noca) { navigate('plugins'); return false; }   // NOCA is turned on from its card
  if (r.needUrl) {                                   // paste-URL plugin: the card shows its address field
    pluginFlow.set({ ask: id });
    return false;
  }
  if (r.needClient) {
    if (r.steps?.length) pluginFlow.set({ setup: { id, name, info: r } });   // Google, Slack: the "연결 준비" dialog
    else failToast(new Error(t('RISE에 이 서비스의 로그인 앱이 아직 없어요').replace('RISE', BRAND)));
    return false;
  }
  if (r.vm) {                                        // login page is open in the agent's computer: open the panel and take over
    await takeOver(true);
  } else if (r.url) {
    window.open(r.url, '_blank');                    // inside the native apps this goes to the default browser
  }
  const before = (await readPlugins().catch(() => [])).find(p => p.id === id)?.stamp;
  pluginFlow.set({ waiting: id, code: r.code ?? '' });
  if (r.code) void copyText(r.code);                 // GitHub: the code is on the clipboard for github.com/login/device
  return before;
}

async function waitForSignIn(id: string, name: string, before: number | undefined): Promise<void> {
  for (let i = 0; i < WAIT_TRIES && pluginFlow.get().waiting === id; i++) {
    await sleep(WAIT_MS);
    if (pluginFlow.get().waiting !== id) return;
    const list = await readPlugins().catch(() => null);
    const now = list?.find(p => p.id === id);
    const added = now?.multi && now.stamp !== before ? now.last ?? '' : '';   // Google and Slack: a new sign-in changes the stamp
    if (now?.connected && (!now.multi || added)) {
      if (now.multi) setOpen(id, true);
      pluginFlow.set(s => ({ waiting: null, code: '', done: { ...s.done, [id]: true } }));
      showToast(`${name} ${t('연결됨')}` + (added || now.account ? ` · ${added || now.account}` : ''));
      if (now.site) await handBack();
      await refreshPlugins();
      return;
    }
  }
  if (pluginFlow.get().waiting === id) pluginFlow.set({ waiting: null, code: '' });
}

// Give the agent's computer back after a site login (classic: vtake click when vm.user).
async function handBack(): Promise<void> {
  try {
    if ((await ep.getVm()).user) await takeOver(false);
  } catch { /* nothing to hand back */ }
}

// Paste-URL plugin (classic data-url handler L1347-1353).
export async function submitPluginUrl(id: string, url: string): Promise<boolean> {
  const value = url.trim();
  if (!value) return false;
  try {
    await ep.connectPlugin(id, { url: value });
  } catch (e) {
    failToast(e);
    return false;
  }
  pluginFlow.set({ ask: null });
  showToast(t('연결됨'));                           // classic L1358: no name in this toast
  await refreshPlugins();
  return true;
}

// Local removal always happens on the server. The "still authorized" toast only when X-Revoked is 0 (classic offResult).
export async function disconnectPlugin(id: string, account = ''): Promise<void> {
  try {
    const revoked = await ep.disconnectPlugin(id, account);
    if (!account) setOpen(id, false);
    await refreshPlugins();
    if (revoked === '0') showToast(t('서비스 쪽 연결은 유지됨'));
  } catch (e) {
    showToast(t('연결 오류: ') + message(e));
  }
}

