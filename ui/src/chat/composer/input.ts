// The composer's text and the send path (B1-B3, B25, B14). Port of classic form.onsubmit (L2461-2470), useSkill (L2289)
// and riseDictation (L2260). Sends go through state/chats.ts (sendText, stopTurn): nothing here talks to the stream.
import { createStore } from '../../state/store';
import { draft } from '../../state/draft';
import { chats, chatOf, injectText, queueText, sendText } from '../../state/chats';
import { settings } from '../../state/settings';
import { showToast } from '../../components/Toast';
import { t } from '../../i18n';
import { attachments, clearAttachments, uploading } from './attachments';

export const input = createStore<{ text: string }>({ text: '' });

// The textarea is registered by Composer so picks can move the caret and focus.
let el: HTMLTextAreaElement | null = null;
export function bindInput(node: HTMLTextAreaElement | null): void { el = node; }
export function focusInput(): void { el?.focus(); }
export function getInputEl(): HTMLTextAreaElement | null { return el; }

// Every change goes through here so the boot check sees unsent text (state/draft.ts).
export function setInputText(text: string): void {
  draft.text = text;
  input.set({ text });
}

// Codex "Follow-up behavior" (Settings > General): while a turn runs, a message is queued (default) or steers the turn.
// invert: Cmd/Ctrl+Shift+Enter does the opposite for this one message.
export function followUpMode(invert = false): 'queue' | 'steer' {
  const mode = settings.get().data?.followUp === 'steer' ? 'steer' : 'queue';
  return invert ? (mode === 'queue' ? 'steer' : 'queue') : mode;
}

// Enter, the send button. While a room runs, the text is queued or steers the running turn (followUpMode).
export function submitInput(invert = false): void {
  const running = chatOf(chats.get(), chats.get().current).running;
  const files = attachments.get().items;
  if (uploading(files)) {
    showToast(t('첨부 파일 올리는 중'));
    return;
  }
  const text = input.get().text.trim();
  if (!text && !files.length) return;
  const paths = files.map(f => f.path ?? '');
  const full = text + (paths.length ? (text ? '\n\n' : '') + '[첨부 파일]\n' + paths.map(p => `- ${p}`).join('\n') : '');
  setInputText('');
  clearAttachments();
  void (!running ? sendText(full) : followUpMode(invert) === 'queue' ? queueText(full) : injectText(full));
}

// A skill from the + menu or the / menu: "/name " goes first, the typed text after it (classic useSkill, L2289).
export function useSkillText(name: string): void {
  const rest = input.get().text.replace(/^\/[\w-]+\s*/, '');
  setInputText(`/${name} ${rest}`);
}

// Dictated text: appended with a space; sent at once when the native shell says so (classic L2260-2265).
export function insertDictation(text: string, sendNow: boolean): void {
  const cur = input.get().text;
  setInputText(cur ? `${cur} ${text}` : text);
  focusInput();
  if (sendNow) submitInput();
}

// Where the caret goes after a programmatic change (a pick). Composer applies it after the text is drawn.
let caretAt: number | null = null;
export function placeCaret(pos: number): void { caretAt = pos; }
export function takeCaret(): number | null {
  const p = caretAt;
  caretAt = null;
  return p;
}
