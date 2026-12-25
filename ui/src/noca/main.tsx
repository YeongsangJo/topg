// The NOCA bar's own page (GET /noca-bar): the Mac app shows it in a small panel over every app (TOPG.swift Popout).
// Separate from the app's page, so nothing of it (sidebar, composer, dictation into a chat) runs here.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../bridge/globals';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '../styles/global.css';
import { Theme } from '@astryxdesign/core/theme';
import { topgTheme } from '../theme/topgTheme';
import { themeMode } from '../theme/useThemeMode';
import '../theme/accent';
import { LANG } from '../config';
import { Bar } from './Bar';

document.documentElement.lang = LANG;
document.body.style.background = 'var(--color-background-card)';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Theme theme={topgTheme} mode={themeMode.get().mode}>
      <Bar />
    </Theme>
  </StrictMode>,
);
