// One spoken conversation with PersonaPlex: microphone -> /api/talk/ws -> loudspeaker. The messages are described in
// brain/topg/talk/server.py. Nothing is recorded or saved.
import { createStore } from '../state/store';
import { addons } from '../state/addons';
import { onShell } from '../bridge/bus';
import { pick } from '../i18n';
import workletUrl from './worklets.js?url';

export interface CallState {
  phase: 'idle' | 'mic' | 'loading' | 'live' | 'ended';   // mic: waiting for the microphone permission. loading: the model starts
  error: string;
  words: string;    // what PersonaPlex said, newest at the end
  mine: number;     // sound levels, 0 to 1
  theirs: number;
  muted: boolean;
  since: number;
}
const quiet: CallState = { phase: 'idle', error: '', words: '', mine: 0, theirs: 0, muted: false, since: 0 };
export const call = createStore<CallState>(quiet);

let stop: (() => void) | null = null;
let turn = 0;   // a call that was closed while it was still starting must not come alive

const loud = (v: number) => Math.min(1, v * 5);

export async function startCall(voice: string, style: string): Promise<void> {
  endCall();
  const mine = ++turn;
  call.set({ ...quiet, phase: 'mic' });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch {
    if (mine === turn) call.set({ phase: 'ended', error: pick('마이크를 쓸 수 없어요. 시스템 설정 › 개인정보 보호 및 보안 › 마이크에서 켜 주세요', 'The microphone is off. Turn it on in System Settings › Privacy & Security › Microphone') });
    return;
  }
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const close = () => { ctx.onstatechange = null; stream.getTracks().forEach(x => x.stop()); void ctx.close().catch(() => undefined); };
  if (mine !== turn) { close(); return; }
  let mic: AudioWorkletNode;
  let out: AudioWorkletNode;
  try {
    await ctx.audioWorklet.addModule(workletUrl);
    mic = new AudioWorkletNode(ctx, 'talk-capture');
    out = new AudioWorkletNode(ctx, 'talk-playback', { outputChannelCount: [2] });
    ctx.createMediaStreamSource(stream).connect(mic);
    out.connect(ctx.destination);
    await ctx.resume();
  } catch (e) {
    close();
    if (mine === turn) call.set({ phase: 'ended', error: String(e) });
    return;
  }
  if (mine !== turn) { close(); return; }
  call.set({ phase: 'loading' });
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/talk/ws?${new URLSearchParams({ voice, style })}`);
  ws.binaryType = 'arraybuffer';
  stop = () => { stop = null; ws.onclose = null; ws.close(); close(); };

  // The microphone or the sound can be taken away from outside; the call must not stay "live" and hear nothing.
  const lost = (error: string) => { if (mine !== turn) return; endCall(); call.set({ error }); };
  const unplugged = () => lost(pick('마이크 연결이 끊겨 대화를 끝냈어요', 'The microphone was disconnected, so the conversation ended'));
  const silent = () => (ctx.state as string) !== 'running';
  const interrupted = () => lost(pick('Mac의 소리가 끊겨 대화를 끝냈어요', 'The sound on this Mac was interrupted, so the conversation ended'));
  // A short interruption comes back by itself: wait before giving up. close() removes this first, so our own end is not seen.
  ctx.onstatechange = () => { if (silent()) setTimeout(() => { if (silent()) interrupted(); }, 3000); };
  const track = stream.getAudioTracks()[0];
  track.onended = unplugged;

  mic.port.onmessage = (e: MessageEvent<{ pcm: ArrayBuffer; level: number }>) => {
    const muted = call.get().muted;
    call.set({ mine: muted ? 0 : loud(e.data.level) });
    if (call.get().phase !== 'live' || ws.readyState !== WebSocket.OPEN) return;
    const m = new Uint8Array(1 + e.data.pcm.byteLength);
    m[0] = 1;
    if (!muted) m.set(new Uint8Array(e.data.pcm), 1);   // muted: silence goes on, the model needs the time to pass
    ws.send(m);
  };
  out.port.onmessage = (e: MessageEvent<{ level: number }>) => call.set({ theirs: loud(e.data.level) });
  ws.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    const data = new Uint8Array(e.data);
    const rest = data.slice(1);
    if (data[0] === 0) call.set({ phase: 'live', since: Date.now() });
    else if (data[0] === 1) {
      const pcm = new Int16Array(rest.buffer);
      const f = new Float32Array(pcm.length);
      for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
      out.port.postMessage(f.buffer, [f.buffer]);
    } else if (data[0] === 2) call.set(s => ({ words: (s.words + new TextDecoder().decode(rest)).slice(-4000) }));
    else if (data[0] === 3) call.set({ error: why((JSON.parse(new TextDecoder().decode(rest)) as { error?: string }).error ?? '') });
  };
  ws.onclose = () => { stop?.(); call.set(s => ({ phase: 'ended', mine: 0, theirs: 0, error: s.error || (s.phase === 'live' ? pick('연결이 끊겨 대화가 끝났어요', 'The connection dropped, so the conversation ended') : pick('시작하지 못했어요', 'Could not start')) })); };
  if (track.readyState === 'ended') unplugged();   // pulled out while the call was being set up
}

function why(code: string): string {
  if (code === 'busy') return pick('다른 창에서 이미 대화 중이에요', 'Another window is already talking');
  if (code === 'missing') return pick('아직 받지 않았어요', 'It is not downloaded yet');
  if (code === 'slow') return pick('이 Mac이 말하는 속도를 따라가지 못해 대화를 끝냈어요. 다른 앱을 닫고 다시 해 보세요', 'This Mac could not keep up, so the conversation ended. Close other apps and try again');
  return code;
}

export function endCall(): void {
  turn++;
  stop?.();
  if (call.get().phase !== 'idle') call.set({ phase: 'ended', mine: 0, theirs: 0 });
}

export function openTalk(): void { call.set(quiet); addons.set({ talkOpen: true }); }
export function closeTalk(): void { endCall(); call.set(quiet); addons.set({ talkOpen: false }); }

// The Mac window was closed (it only hides): a call must not go on with the microphone on.
onShell('riseEndTalk', () => { if (['mic', 'loading', 'live'].includes(call.get().phase)) closeTalk(); });
