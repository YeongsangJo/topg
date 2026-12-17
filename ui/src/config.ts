// Values the brain writes into index.html at serve time (see brain/rise/app.py `index` and `classic`).
// Placeholders are replaced by the server; in plain `vite dev` they stay as the literal text.

function meta(name: string): string {
  return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? '';
}

// Program name shown to the user: "RISE" for the owner, "TOP G" for the friends' build.
export const BRAND: string = (() => {
  const v = meta('rise-brand');
  return v && v !== '__BRAND__' ? v : 'RISE';
})();

// Changes each time the brain starts. The page reloads itself when the brain restarted (stale page).
export const BOOT: string = meta('rise-boot');

// Default UI language from the server. The user's choice (localStorage `rise-lang`) wins.
// Every language the screen can be shown in, with its own name (the pickers list them this way in every language).
export const LANGS = ['ko', 'en', 'es', 'pt', 'ja', 'zh', 'it'] as const;
export type Lang = typeof LANGS[number];
export const LANG_NAMES: Record<Lang, string> = { ko: '한국어', en: 'English', es: 'Español', pt: 'Português', ja: '日本語', zh: '中文', it: 'Italiano' };
export const isLang = (v: unknown): v is Lang => (LANGS as readonly string[]).includes(v as string);
function readLang(): Lang {
  let saved: string | null = null;
  try { saved = localStorage.getItem('rise-lang'); } catch { /* private window: no storage */ }
  const v = saved || document.documentElement.lang;
  return isLang(v) ? v : 'en';
}
export const LANG: Lang = readLang();
export const KO: boolean = LANG === 'ko';
// Locale for toLocaleString/toLocaleDateString and speech: each screen language uses its own locale.
export const LOCALES: Record<Lang, string> = { ko: 'ko-KR', en: 'en-US', es: 'es-ES', pt: 'pt-BR', ja: 'ja-JP', zh: 'zh-CN', it: 'it-IT' };
export const LOCALE: string = LOCALES[LANG];

// The native shells. The Mac app (WKWebView) and the Windows app (WebView2, via a shim in MainForm.cs)
// both expose window.webkit.messageHandlers.rise. Windows also sets window.riseOS = 'win'.
export const isNativeApp: boolean = !!window.webkit?.messageHandlers?.rise;
export const isWinApp: boolean = window.riseOS === 'win';

// Shortcut labels use ⌘ on Mac and Ctrl elsewhere (Windows app and Windows or Linux browsers). Classic converts them only in the Windows app.
export const isMacOS: boolean = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

// Mac-glyph key label (⌘ ⌥ ⌃ ⇧ ↩) to the label for this platform (classic KEYS, index.html L1494).
export function keyLabel(s: string): string {
  if (isMacOS) return s;
  return s.replace(/⌥\s*⌘/g, 'Ctrl+Alt+').replace(/[⌘⌃]/g, 'Ctrl+').replace(/⌥/g, 'Alt+').replace(/⇧/g, 'Shift+').replace(/↩/g, 'Enter').replace(/\+\s+/g, '+');
}
