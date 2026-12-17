// Globals the native shells read or call. See ui/ARCHITECTURE.md section 6 and ui/scripts/check-bridge.mjs.
export {};

declare global {
  interface Window {
    // Set by the Mac app (WKWebView) and by the Windows app's document shim (WebView2).
    webkit?: { messageHandlers?: { rise?: { postMessage(message: unknown): void } } };
    // Windows app only: 'win'. Read at load.
    riseOS?: string;
    // Read at load by both apps: current voice hotkey label and the list of choices.
    riseHotkey?: string;
    riseHotkeys?: string[];
  }
}
