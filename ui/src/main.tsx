import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Order matters: the native shells may call window.riseX as soon as the page loads.
import './bridge/globals';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './styles/global.css';
import { App } from './App';
import { LANG } from './config';

document.documentElement.lang = LANG;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
