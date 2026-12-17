// Artifacts of a chat: what an answer shows that can be looked at on its own. Derived from the messages, nothing stored.
// A version is one answer that shows the artifact: (1) a picture, video, sound, PDF, HTML app or 3D line (Media.tsx),
// (2) a code block longer than CODE_LINES lines, (3) a Markdown or HTML file the agent wrote with the Write tool (its
// text is kept, so an older version can still be shown). Versions with the same key are one artifact.
import type { ChatMessage, ToolCall } from '../api/types';
import { MEDIA_LINE, mediaKind, type MediaKind } from '../chat/Media';
import { pathKey } from './artifactState';

export const CODE_LINES = 20;   // a code block longer than this is an artifact

export type ArtifactKind = MediaKind | 'md' | 'code';

export interface Version {
  key: string;        // normalised file path, or 'code:' + hash of the code
  kind: ArtifactKind;
  path: string;       // the path as the answer gave it ('' for code)
  title: string;      // file name, or the code's language
  text?: string;      // the text this answer wrote (Write content, code body); undefined when only the file is known
  msg: number;        // index of the answer in the chat's messages
}

export function hashText(s: string): string {   // djb2: the same code gives the same key in the answer and the panel
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const FENCE = /```([^\n`]*)\n([\s\S]*?)```/g;

function written(tools: ToolCall[]): Map<string, { path: string; text: string }> {
  const out = new Map<string, { path: string; text: string }>();
  for (const t of tools) {
    if (t.name !== 'Write') continue;
    try {
      const a = JSON.parse(t.args) as { file_path?: string; content?: unknown };
      if (a.file_path && typeof a.content === 'string') out.set(pathKey(a.file_path), { path: a.file_path, text: a.content });
    } catch { /* not JSON */ }
  }
  return out;
}

export function versionsOf(messages: ChatMessage[]): Version[] {
  const out: Version[] = [];
  messages.forEach((m, msg) => {
    if (m.role !== 'assistant' && m.role !== 'agent') return;
    const files = written(m.tools ?? []);
    const seen = new Set<string>();
    for (const line of m.content.split('\n')) {
      const x = line.match(MEDIA_LINE);
      const kind = x && mediaKind(x[2]);
      if (!x || !kind) continue;
      const key = pathKey(x[2]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ key, kind, path: x[2], title: fileName(x[2]), text: files.get(key)?.text, msg });
    }
    for (const [key, f] of files) {
      const kind = /\.(md|markdown)$/i.test(f.path) ? 'md' : mediaKind(f.path);
      if (!kind || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, kind, path: f.path, title: fileName(f.path), text: f.text, msg });
    }
    for (const f of m.content.matchAll(FENCE)) {
      const body = f[2].replace(/\n$/, '');
      if (body.split('\n').length <= CODE_LINES) continue;
      out.push({ key: 'code:' + hashText(body), kind: 'code', path: '', title: f[1].trim() || 'code', text: body, msg });
    }
  });
  return out;
}

// All answers that showed one artifact, newest first.
export function sameKey(all: Version[], key: string): Version[] {
  return all.filter(v => v.key === key).reverse();
}
