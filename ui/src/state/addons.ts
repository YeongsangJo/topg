// Optional parts the user turns on: NOCA (an agent that works on this Mac itself) and English talk (PersonaPlex).
// Read when their card is shown and when the brain says something changed (/api/live). While one is downloading or
// turning on, its card asks once a second for the progress; nothing is asked when it is quiet.
import { useEffect } from 'react';
import { createStore } from './store';
import * as ep from '../api/endpoints';
import type { NocaInfo, TalkInfo } from '../api/types';
import { onLive } from './live';
import { refreshPlugins } from './resources';
import { confirmAction } from '../components/Confirm';
import { showToast } from '../components/Toast';
import { pick, pickf } from '../i18n';
import { isNativeApp, isWinApp } from '../config';

export const addons = createStore<{ noca: NocaInfo | null; talk: TalkInfo | null; talkOpen: boolean }>({ noca: null, talk: null, talkOpen: false });

const GB = (n: number) => (n / 1e9).toFixed(n < 1e10 ? 1 : 0).replace(/\.0$/, '');
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

let asked = 0;   // several places ask at the same time: an older answer must not replace a newer one
export async function refreshNoca(): Promise<void> {
  try {
    const n = ++asked;
    const now = await ep.getNoca();
    if (n !== asked) return;
    const was = addons.get().noca;
    addons.set({ noca: now });
    if (was && (was.installed !== now.installed || was.need.join() !== now.need.join())) void refreshPlugins();
    if (was && was.state !== now.state) {
      if (was.state === 'installing' && now.installed) showToast(now.need.length ? pick('NOCA 설치됨. macOS의 허락만 남았어요', 'NOCA is installed. Only the macOS permission is left') : READY());
      if (was.state === 'locked' && now.installed && !now.need.length) showToast(READY());
      if (was.state === 'removing' && now.state === 'off') showToast(pick('NOCA 삭제됨', 'NOCA removed'));
      if (now.state === 'asleep' && now.error && was.state === 'starting') showToast(`${pick('NOCA를 켜지 못했어요', 'NOCA could not turn on')}: ${now.error}`);
    }
  } catch { /* the brain is restarting: the last state stays */ }
}

export async function refreshTalk(): Promise<void> {
  try {
    const was = addons.get().talk;
    const now = await ep.getTalk();
    addons.set({ talk: now });
    if (was?.state === 'installing' && now.installed) showToast(pick('영어 수다 준비 완료', 'English talk is ready'));
    if (was?.state === 'removing' && now.state === 'off') showToast(pick('영어 수다 삭제됨', 'English talk removed'));
  } catch { /* as above */ }
}

const READY = () => (isNativeApp && !isWinApp ? pick('NOCA 준비 완료. 왼쪽 아래 이름 옆의 단추로 일을 맡겨 보세요', 'NOCA is ready. Press the button next to your name to give it a job')
  : pick('NOCA 준비 완료. 채팅에서 일을 맡겨 보세요', 'NOCA is ready. Give it a job in a chat'));
const MOVING = ['installing', 'starting', 'stopping', 'removing'];
function useAddon(kind: 'noca' | 'talk', refresh: () => Promise<void>) {
  const info = addons.useStore(s => s[kind]);
  const moving = !!info && MOVING.includes(info.state);
  useEffect(() => { void refresh(); return onLive(kind, () => void refresh()); }, [kind, refresh]);
  useEffect(() => {
    if (!moving) return;
    const h = setInterval(() => void refresh(), 1000);
    return () => clearInterval(h);
  }, [moving, refresh]);
  return info;
}
export const useNoca = () => useAddon('noca', refreshNoca) as NocaInfo | null;
export const useTalk = () => useAddon('talk', refreshTalk) as TalkInfo | null;

// Always listening (AppShell): what became of a download or a deletion is told on whatever page the user is.
export function useNocaWatch(): void {
  useEffect(() => { void refreshNoca(); return onLive('noca', () => void refreshNoca()); }, []);
}

export async function nocaAct(act: ep.NocaAct): Promise<void> {
  try { asked++; addons.set({ noca: await ep.nocaAct(act) }); } catch (e) { showToast(message(e)); }
}
export async function talkAct(act: 'install' | 'cancel' | 'remove'): Promise<void> {
  try { addons.set({ talk: await ep.talkAct(act) }); } catch (e) { showToast(message(e)); }
}

// Big downloads and deletes say their size first.
export async function installNoca(): Promise<void> {
  const i = addons.get().noca;
  if (!i) return;
  if (await confirmAction({
    title: pick('NOCA를 켤까요?', 'Turn on NOCA?'), ok: pick('받고 켜기', 'Download and turn on'), calm: true,
    text: pickf('NOCA는 이 Mac의 마우스와 키보드로 직접 일해요. {down}GB를 받아 디스크 {disk}GB를 쓰고, 설치에 5분쯤 걸려요. 켜져 있는 동안 메모리를 {mem}GB쯤 쓰고, 안 쓰면 저절로 꺼져요.',
      'NOCA works with this Mac’s mouse and keyboard itself. It downloads {down} GB, uses {disk} GB of disk and takes about 5 minutes to set up. While on it uses about {mem} GB of memory, and it turns itself off when not used.',
      { down: GB(i.download), disk: GB(i.disk), mem: 2 }),
  })) await nocaAct('install');
}
export async function removeNoca(): Promise<void> {
  const i = addons.get().noca;
  if (!i) return;
  if (await confirmAction({
    title: pick('NOCA를 삭제할까요?', 'Delete NOCA?'), ok: '삭제', danger: true,
    text: pickf('NOCA를 지워 디스크 {disk}GB쯤을 비워요. NOCA가 이 Mac에 만든 파일은 남아요.',
      'Deletes NOCA, about {disk} GB. Files it made on this Mac stay.', { disk: GB(i.disk) }),
  })) await nocaAct('remove');
}
export async function installTalk(): Promise<void> {
  const i = addons.get().talk;
  if (!i) return;
  if (await confirmAction({
    title: pick('영어 수다를 받을까요?', 'Download English talk?'), ok: pick('받기', 'Download'), calm: true,
    text: pickf('{size}GB를 받아요. 말하는 동안 메모리를 7GB쯤 써요. NVIDIA PersonaPlex 모델이고 NVIDIA Open Model License를 따라요.',
      'It downloads {size} GB and uses about 7 GB of memory while you talk. The model is NVIDIA PersonaPlex, under the NVIDIA Open Model License.', { size: GB(i.size) }),
  })) await talkAct('install');
}
export async function removeTalk(): Promise<void> {
  const i = addons.get().talk;
  if (!i) return;
  if (await confirmAction({ title: pick('영어 수다를 삭제할까요?', 'Delete English talk?'), ok: '삭제', danger: true, text: pickf('받은 모델 {size}GB를 지워요. 다시 받을 수 있어요.', 'Deletes the {size} GB model. You can download it again.', { size: GB(i.size) }) })) await talkAct('remove');
}
