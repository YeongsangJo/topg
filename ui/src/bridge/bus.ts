// Native shell -> page. The shells call window.riseX(...) (globals installed in globals.ts). Those calls land here and
// are fanned out to React components with onShell()/useShellEvent(). Subscribers may ask for the last payload (replay).

export interface ShellEvents {
  riseKey: string;                                              // 'sidebar' | 'search' | 'newChat' | 'settings' | 'voice' | 'prevChat' | 'nextChat' | 'back' | 'forward'
  riseVoiceLevel: number;                                       // 0..1 microphone level for the wave
  riseVoiceState: 'idle' | 'listening' | 'transcribing';
  riseDictation: { text: string; sendNow: boolean };            // insert dictated text; send if sendNow
  riseVoice: string;                                            // send dictated text immediately
  riseEndTalk: undefined;                                       // the Mac window was closed: end the English talk call
  riseMacPerm: boolean;                                         // accessibility permission (onboarding Mac step)
  riseNocaPerm: { screen: boolean; access: boolean };           // which macOS permissions TOP G has now (NOCA's card)
  riseBar: boolean;                                             // the NOCA bar was shown or put away (told to both pages)
  riseGo: string;                                               // open this page (the NOCA bar's Open chat)
  riseMyPhone: { number: string; ok: boolean };                 // Contacts "my card" number; ok=false: no permission
  riseCodexUsage: unknown;                                      // Codex usage push ({rateLimits} or the rateLimits object)
  risePanel: { tab: string; open: boolean };                    // native browser/terminal panel state
  riseHotkeyChanged: string;                                    // voice hotkey label changed in the native menu
  riseToast: string;                                            // show a toast
  riseVM: { on?: boolean } | undefined;                         // Computer panel show/hide (toggle when no arg)
  riseFiles: { on?: boolean } | undefined;                      // Files panel show/hide (toggle when no arg)
  riseMacVM: { step: string; pct: number };                  // Mac VM start: lume|download|install|setup|start|done|fail:<why>
  riseVmPower: { target: string; on?: boolean; ack?: boolean; error?: string };   // an agent computer finished turning on or off
  riseMacState: { installed: boolean; partial: boolean };     // what is on this Mac's disk: the Mac VM, or only downloaded pieces
  riseCookies: { browsers?: Array<{ id: string; name: string; profiles: Array<{ id: string; name: string }> }>; browser?: string; profile?: string; hosts?: Array<{ host: string; count: number }>; blocked?: string[] };
  riseLogins: { items?: Array<{ host: string; user: string }>; never?: string[]; copied?: boolean; error?: string };
  riseCookiesDone: { app?: number; vm?: number; total?: number; error?: string };
  riseAttachPath: { name: string; path: string };
  riseUninstall: { app?: number; data?: number; error?: string };   // Mac and Windows TOP G apps: bytes the app and the TOP G folder take, or why deleting stopped
  risePlace: { home?: string; vault?: string; user?: string; moving?: string; error?: string };   // app folder and vault paths (Mac and Windows apps); moving: 'home' | 'vault' while a move runs
  riseFolderPicked: string;                                     // folder chosen in the native picker, as the brain sees it ('' = cancelled)               // attach a local path to the composer
}

type Handler<K extends keyof ShellEvents> = (payload: ShellEvents[K]) => void;

const handlers = new Map<keyof ShellEvents, Set<(p: never) => void>>();
const last = new Map<keyof ShellEvents, { payload: unknown }>();

// replay: pass true only for state events (voice level, panel state). One-shot events (dictation, toasts) never replay.
export function onShell<K extends keyof ShellEvents>(name: K, fn: Handler<K>, replay = false): () => void {
  let set = handlers.get(name);
  if (!set) handlers.set(name, (set = new Set()));
  set.add(fn as (p: never) => void);
  const seen = last.get(name);
  if (replay && seen) fn(seen.payload as ShellEvents[K]);
  return () => { set?.delete(fn as (p: never) => void); };
}

export function emitShell<K extends keyof ShellEvents>(name: K, payload: ShellEvents[K]): void {
  last.set(name, { payload });
  for (const fn of handlers.get(name) ?? []) (fn as (p: ShellEvents[K]) => void)(payload);
}
