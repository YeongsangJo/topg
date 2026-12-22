import { useEffect } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { topgTheme } from './theme/topgTheme';
import { AppShell } from './shell/AppShell';
import { initRoute } from './state/route';
import { refreshChats } from './state/resources';
import { connectLive } from './state/live';
import { startUpdates } from './state/update';
import { loadSettings } from './state/settings';
import { isNativeApp, LANG } from './config';
import { nativeSetLang, nativeSetTheme } from './bridge/native';
import { themeMode } from './theme/useThemeMode';
import './theme/accent';   // applies the saved accent colour before first paint

// Loads on connect, and the settings again when the window comes back to the front. The chat list is pushed (live.ts). No timers.
function useConnect(): void {
  useEffect(() => {
    if (isNativeApp) {   // the shell paints its panels in the same language and theme (classic L2047-2048)
      nativeSetLang(LANG);
      nativeSetTheme(themeMode.get().mode);
    }
    initRoute();
    void refreshChats();
    void loadSettings();
    void startUpdates();
    const stopLive = connectLive();   // chat list pushes (state/live.ts); also refreshes the list on focus
    const back = () => {
      if (document.visibilityState === 'visible') void loadSettings();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => {
      stopLive();
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('focus', back);
    };
  }, []);
}

export function App() {
  const mode = themeMode.useStore(s => s.mode);
  useConnect();
  return (
    <Theme theme={topgTheme} mode={mode}>
      <AppShell />
    </Theme>
  );
}
