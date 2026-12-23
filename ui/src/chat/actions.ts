// Message actions: retry the last answer, retry an interrupted answer, edit and resend a user message (classic retry
// L2234-2240, editMsg L2241-2257). They reuse the state turn helpers, so the stream and the list refresh stay in one place.
import * as ep from '../api/endpoints';
import { chats, chatOf, startTurn, type ChatState } from '../state/chats';

// Drop the messages after `keep` locally (the brain rewinds on its side).
function truncate(id: string, keep: number): void {
  chats.set(s => {
    const c = chatOf(s, id);
    return { cache: { ...s.cache, [id]: { ...c, messages: c.messages.slice(0, keep) } } };
  });
}

// The brain refused the resend (down, or the room is busy): put the cut-off messages back instead of losing them.
function keepOnFail(id: string, before: ChatState['messages'], send: () => Promise<unknown>): () => Promise<unknown> {
  return () => send().catch((err: unknown) => {
    chats.set(s => ({ cache: { ...s.cache, [id]: { ...chatOf(s, id), messages: before } } }));
    throw err;
  });
}

// Regenerate the last answer: keep everything up to the last user message.
export function retryLast(): void {
  const id = chats.get().current;
  const c = chatOf(chats.get(), id);
  if (c.running) return;
  const i = c.messages.map(m => m.role === 'user' && !m.go).lastIndexOf(true);   // the last request, not a "Continue" (chats.asked)
  if (i < 0) return;
  truncate(id, i + 1);
  void startTurn(keepOnFail(id, c.messages, () => ep.retryChat(id)), null);
}

// "다시 시도" on an interrupted answer: the user message is already the last one.
export function retryInterrupted(): void {
  const id = chats.get().current;
  void startTurn(() => ep.retryChat(id), null);
}

// Resend an edited user message from its index. `text` keeps the attachment block (see splitFiles).
export function editAndResend(index: number, text: string): void {
  const id = chats.get().current;
  const c = chatOf(chats.get(), id);
  if (c.running || index < 0) return;
  truncate(id, index);
  void startTurn(keepOnFail(id, c.messages, () => ep.editChat(id, index, text)), text);
}
