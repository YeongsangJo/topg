// Addresses of this computer (a dev server the assistant started) named in the latest answers: offered as a preview.
import type { ChatMessage } from '../api/types';

const LOCAL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{2,5})?(?:\/[\w\-./?=&%#]*)?/g;

export function localLinks(messages: ChatMessage[]): string[] {
  const out: string[] = [];
  for (const m of messages.slice(-6).reverse()) {
    if (m.role !== 'assistant' && m.role !== 'agent') continue;
    const text = [m.content, ...(m.tools ?? []).map(x => x.out ?? '')].join('\n');
    for (const u of text.match(LOCAL) ?? []) { const clean = u.replace(/[./]+$/, ''); if (!out.includes(clean)) out.push(clean); }
  }
  return out.slice(0, 3);
}
