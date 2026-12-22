// Keyboard (classic L2486-2501). One handler for the page keys and the native riseKey actions. The page's own keys: sidebar (Mod+B), search (Mod+K, Mod+F, Ctrl+F), new chat
// (Mod+Shift+O), Esc cancels dictation. Web only (not in the native apps, where the menus own them): Mod+[ and Mod+]
// back and forward, Mod+, settings, Mod+Alt+Up and Down previous and next chat.
// runShellKey(k) is the table behind window.riseKey (the native menus call it).
import { openCookies } from '../panels/CookiePicker';
import { openLogins } from '../panels/SavedLogins';
import { useEffect } from 'react';
import { onShell } from '../bridge/bus';
import { useShellEvent } from '../bridge/useShellEvent';
import { nativeVoice } from '../bridge/native';
import { navigate, goBack, goForward } from '../state/route';
import { chats, newChatId } from '../state/chats';
import { toggleSide, closeSideIfNarrow } from '../state/ui';
import { isNativeApp, isMacOS } from '../config';
import { openSearch } from './Search';
import { sidebarGroups } from './chatOrder';


// Only the Esc key needs the voice state (the wave is listening).
let voiceListening = false;
onShell('riseVoiceState', s => { voiceListening = s === 'listening'; });

function newChat(): void {
  navigate(`c/${newChatId()}`);
  closeSideIfNarrow();
}

// Previous or next chat in the order the sidebar shows (classic stepChat L2496-2499 clicks the list rows).
function stepChat(delta: 1 | -1): void {
  const s = chats.get();
  const ids = sidebarGroups(s.list, s.current, s.cache[s.current]?.messages[0]).filter(g => !g.origin).flatMap(g => g.items.map(it => it.id));
  if (!ids.length) return;
  const i = ids.indexOf(s.current);
  const next = ids[Math.max(0, Math.min(ids.length - 1, i < 0 ? 0 : i + delta))];
  navigate(`c/${next}`);
  closeSideIfNarrow();
}

// window.riseKey(k): the native menus and the Windows keymap send these.
export function runShellKey(k: string): void {
  switch (k) {
    case 'sidebar': return toggleSide();
    case 'search': return openSearch();
    case 'newChat': return newChat();
    case 'settings': return navigate('settings/general');
    case 'voice': return navigate('settings/voice');
    case 'prevChat': return stepChat(-1);
    case 'nextChat': return stepChat(1);
    case 'back': return goBack();
    case 'forward': return goForward();
    case 'cookies': return openCookies('app');   // the Mac app's browser menu
    case 'logins': return openLogins();
    default: return;
  }
}

function onKeyDown(e: KeyboardEvent): void {
  const k = e.key.toLowerCase();
  const mod = isMacOS ? e.metaKey : e.ctrlKey;
  const anyMod = e.metaKey || e.ctrlKey;
  if (mod && !e.shiftKey && !e.altKey && k === 'b') {
    e.preventDefault();
    toggleSide();
  } else if ((mod && k === 'k') || (anyMod && !e.shiftKey && !e.altKey && k === 'f')) {
    e.preventDefault();
    openSearch();
  } else if (mod && e.shiftKey && !e.altKey && k === 'o') {
    e.preventDefault();
    newChat();
  } else if (!isNativeApp && mod && (e.key === '[' || e.key === ']')) {
    e.preventDefault();
    if (e.key === '[') goBack();
    else goForward();
  } else if (!isNativeApp && mod && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    stepChat(e.key === 'ArrowUp' ? -1 : 1);
  } else if (!isNativeApp && mod && e.key === ',') {
    e.preventDefault();
    navigate('settings/general');
  } else if (e.key === 'Escape' && voiceListening) {
    nativeVoice('cancel');
  }
}

// Mounted once by AppShell. Installs the page keys and answers window.riseKey (the native menus and the Windows keymap).
export function useShortcuts(): void {
  useEffect(() => {
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, []);
  useShellEvent('riseKey', runShellKey);
}
