// Onboarding state (port of classic `ob`, index.html L1541-1560 and the save calls at L1636-1646).
// One store: the overlay and every step read and write it. Nothing here runs on a timer.
import { createStore } from '../../state/store';
import { patchSettings } from '../../api/endpoints';
import { settings } from '../../state/settings';
import type { Settings } from '../../api/types';
import { isNativeApp, isWinApp, BRAND } from '../../config';
import { nativePlace } from '../../bridge/native';

export type ObStep = 'welcome' | 'place' | 'subs' | 'main' | 'login' | 'me' | 'photo' | 'agent' | 'import' | 'tools' | 'obsidian' | 'phone' | 'mac' | 'done';

export interface ObMe {
  realname: string;
  job: string;
  city: string;
  notes: string;
}

// Where the app folder and the Obsidian vault live (the Mac and Windows apps answer risePlace; the web never does).
export interface ObPlace {
  home: string;
  vault: string;
  user: string;     // the computer's home folder, to show paths as ~/…
  moving: '' | 'home' | 'vault';
}

export interface ObState {
  active: boolean;     // the overlay is drawn
  preview: boolean;    // opened for checking (#/onboarding): nothing is saved, the owner's settings stay as they are
  started: boolean;    // the guide was opened on this page load; it does not open again by itself
  step: ObStep;
  subs: string[];      // picked AI subscriptions (brain ids)
  brain: string;       // main brain
  assistant: string;   // agent name being typed
  answer: string;      // answer language ('' = same as the screen language)
  me: ObMe;
  macOk: boolean;      // Accessibility on (Mac app)
  obsidian: boolean;   // vault opened in Obsidian
  loginOpen: string;   // brain whose login box is open
  busy: boolean;       // a save is running (a second click waits)
  place: ObPlace | null;   // null until the app answers (no app: no place step)
}

export const ob = createStore<ObState>({
  active: false,
  preview: false,
  started: false,
  step: 'welcome',
  subs: [],
  brain: '',
  assistant: '',
  answer: '',
  me: { realname: '', job: '', city: '', notes: '' },
  macOk: false,
  obsidian: false,
  loginOpen: '',
  busy: false,
  place: null,
});

// The Mac step exists only in the Mac app (classic L1549-1550: macApp && !winApp).
export const hasMacStep = isNativeApp && !isWinApp;

// Step order (classic obSteps, L1549). "main" appears only when more than one subscription is picked.
export function obSteps(s: ObState): ObStep[] {
  return [
    'welcome',
    ...(s.place || s.step === 'place' ? ['place' as const] : []),
    'subs',
    ...(s.subs.length > 1 ? ['main' as const] : []),
    'me', 'photo', 'agent', 'login', 'import',   // sign in after the short questions: the sign-in program downloads meanwhile
    'tools', 'obsidian', 'phone',
    ...(hasMacStep ? ['mac' as const] : []),
    'done',
  ];
}

// A move of the app folder or the vault restarts the brain; if the page reloads meanwhile, the guide comes back to that step.
export const OB_RESUME = 'rise-ob-step';

function resumeStep(preview: boolean): ObStep {
  if (preview) return 'welcome';
  try { return sessionStorage.getItem(OB_RESUME) === 'place' ? 'place' : 'welcome'; } catch { return 'welcome'; }
}

// Opens the first-run guide from settings (classic onboarding(s), L1543). `preview` is the checking mode.
export function openOnboarding(data: Settings | null, preview: boolean): void {
  const me = (data?.profile ?? {}) as Partial<ObMe>;
  if (isNativeApp) nativePlace('status');   // the app answers with risePlace; until then there is no place step
  ob.set({
    active: true,
    preview,
    started: true,
    step: resumeStep(preview),
    subs: [...(data?.subs ?? [])],
    brain: data?.brain ?? '',
    assistant: data?.assistant || BRAND,   // 빈칸이면 막히므로 프로그램 이름으로 미리 채움 (그대로 다음을 눌러도 됨)
    answer: data?.answer ?? '',
    me: { realname: me.realname ?? '', job: me.job ?? '', city: me.city ?? '', notes: me.notes ?? '' },
    macOk: false,
    obsidian: false,
    loginOpen: '',
    busy: false,
  });
}

// Moves one step (classic obGo, L1550).
export function obGo(d: number): void {
  const s = ob.get();
  const st = obSteps(s);
  const i = st.indexOf(s.step);
  ob.set({ step: st[Math.max(0, Math.min(st.length - 1, i + d))], loginOpen: '' });
}

// Saves onboarding answers (classic obSave, L1541). Checking mode saves nothing. The settings snapshot follows the answer.
export async function obSave(body: Record<string, unknown>): Promise<Settings | null> {
  if (ob.get().preview) return null;
  const d = await patchSettings(body);
  settings.set({ data: d });
  return d;
}
