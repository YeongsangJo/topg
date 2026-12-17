// Dictation state (B22-B27, B38 wave). Port of classic L2381-2411 (wave, states), riseVoice (2258), riseDictation (2260),
// setHint (1868). The native shell drives it: riseVoiceState, riseVoiceLevel, riseVoice, riseDictation, riseHotkeyChanged.
import { createStore } from '../../state/store';
import { onShell } from '../../bridge/bus';
import { sendText } from '../../state/chats';
import { focusInput, insertDictation } from './input';
import { nativeHotkeys } from '../../bridge/native';

export type VoiceState = 'idle' | 'listening' | 'transcribing';

export const voice = createStore<{ state: VoiceState; hotkey: string }>({ state: 'idle', hotkey: '' });

// Bars of the wave (classic N = 56). The newest level is at the end; the wave draws them each frame.
export const WAVE_BARS = 56;
const LOW = 0.06;
const levels: number[] = Array.from({ length: WAVE_BARS }, () => LOW);
export const levelAt = (i: number): number => levels[i] ?? LOW;

function pushLevel(v: number): void {
  levels.shift();
  levels.push(Math.max(LOW, Math.min(1, v)));
}

// The hotkey shown in the hint line: what the shell said last, else the first hotkey the shell offers.
export function currentHotkey(): string {
  return voice.get().hotkey || window.riseHotkey || nativeHotkeys()[0] || '⌃⌥ Space';
}

// "rise-voice-reply" (E's setting, on by default off): answer with speech when a dictated message was asked.
export function voiceReplyOn(): boolean {
  try { return localStorage.getItem('rise-voice-reply') === '1'; } catch { return false; }
}

onShell('riseVoiceState', s => {
  if (s === 'listening') levels.fill(LOW);
  voice.set({ state: s });
  if (s === 'idle') focusInput();
}, true);
onShell('riseVoiceLevel', v => pushLevel(v));
onShell('riseDictation', ({ text, sendNow }) => insertDictation(text, sendNow));
onShell('riseVoice', text => { void sendText(text, voiceReplyOn()); });
onShell('riseHotkeyChanged', label => voice.set({ hotkey: label }), true);
