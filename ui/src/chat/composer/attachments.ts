// Pending attachments (B6-B10). Port of classic `pending`, attach() (L2267-2288), renderAtts (L2267), riseAttachPath (L2437).
// An item has a path once the upload finished; sends use the paths. Files come from the + menu, paste, drag and drop,
// and the Files panel (window.riseAttachPath, G).
import { createStore } from '../../state/store';
import { chats } from '../../state/chats';
import * as ep from '../../api/endpoints';
import { onShell } from '../../bridge/bus';
import { showToast } from '../../components/Toast';
import { pick, t } from '../../i18n';

export interface Attachment {
  key: number;
  name: string;
  path: string | null;     // null while uploading
  preview: string | null;  // image thumbnail URL (object URL, or /api/fs/raw for a local path)
  ownsPreview: boolean;    // an object URL this module must revoke
}

export const attachments = createStore<{ items: Attachment[] }>({ items: [] });

let seq = 0;
export const isImageName = (name: string): boolean => /\.(png|jpe?g|gif|webp|heic|bmp|svg)$/i.test(name);

function update(key: number, patch: Partial<Attachment>): void {
  attachments.set(s => ({ items: s.items.map(i => (i.key === key ? { ...i, ...patch } : i)) }));
}

export function removeAttachment(key: number): void {
  const gone = attachments.get().items.find(i => i.key === key);
  if (gone?.ownsPreview && gone.preview) URL.revokeObjectURL(gone.preview);
  attachments.set(s => ({ items: s.items.filter(i => i.key !== key) }));
}

export function clearAttachments(): void {
  for (const i of attachments.get().items) if (i.ownsPreview && i.preview) URL.revokeObjectURL(i.preview);
  attachments.set({ items: [] });
}

// Upload each file to the current room. A failed upload removes its chip and says why (classic L2285).
export async function attachFiles(files: File[]): Promise<void> {
  const chat = chats.get().current;
  // Every chip shows at once and the uploads run side by side (one after another made three files take three times as long).
  await Promise.all(files.map(async file => {
    const key = ++seq;
    const name = file.name || pick('붙여넣은 이미지.png', 'pasted-image.png');
    const preview = file.type.startsWith('image/') || isImageName(name) ? URL.createObjectURL(file) : null;
    attachments.set(s => ({ items: [...s.items, { key, name, path: null, preview, ownsPreview: !!preview }] }));
    try {
      const r = await ep.uploadFile(chat, name, file);
      update(key, { path: r.path });
    } catch (err) {
      removeAttachment(key);
      showToast(t('첨부 실패: ') + (err instanceof Error ? err.message : String(err)));
    }
  }));
}

// A local path from the Files panel: no upload, the path is already on this machine.
export function attachPath({ name, path }: { name: string; path: string }): void {
  if (attachments.get().items.some(i => i.path === path)) return;
  const key = ++seq;
  const preview = isImageName(name) ? `/api/fs/raw?path=${encodeURIComponent(path)}` : null;
  attachments.set(s => ({ items: [...s.items, { key, name, path, preview, ownsPreview: false }] }));
}

export function uploading(items: Attachment[]): boolean {
  return items.some(i => !i.path);
}

// The native Files panel attaches a path (G owns the panel, B owns the pending list).
onShell('riseAttachPath', p => attachPath(p));
