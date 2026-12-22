// Search modal (classic openSearch L2106-2136). One box: chats first (GET /api/search), and from two characters the
// files and folders (GET /api/fs/find) appended when they arrive. Up and Down move, Enter picks, Esc closes.
// Picking a chat opens it; picking a file attaches it to the composer (riseAttachPath, classic L2116-2117).
import { Icon } from '../components/Icon';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { SOURCE } from '../pages/import/ImportPanel';
import { Modal } from '../components/Modal';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { createStore } from '../state/store';
import { chats } from '../state/chats';
import { navigate } from '../state/route';
import { closeSideIfNarrow } from '../state/ui';
import { searchChats, fsFind } from '../api/endpoints';
import type { ChatListItem } from '../api/types';
import { emitShell } from '../bridge/bus';
import { t } from '../i18n';

export const searchUi = createStore({ open: false });

// One modal at a time: a second call while open does nothing.
export function openSearch(): void {
  if (!searchUi.get().open) searchUi.set({ open: true });
}

function closeSearch(): void {
  searchUi.set({ open: false });
}

interface FoundFile {
  name: string;
  path: string;
  dir?: boolean;
  where?: string;
}

type Row =
  | { kind: 'chat'; id: string; title: string; snippet?: string; origin?: string }
  | { kind: 'file'; name: string; path: string; dir: boolean; where: string };

const styles = stylex.create({
  input: {
    width: '100%',
    boxSizing: 'border-box',
    paddingBlock: 10,
    paddingInline: 18,
  },
  results: { maxHeight: '50vh', overflowY: 'auto', padding: 6 },
  row: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    gap: 2,
    paddingBlock: 9,
    paddingInline: 12,
    borderRadius: 10,
    textAlign: 'left',
    fontSize: 14,
    minWidth: 0,
  },
  rowOn: { backgroundColor: 'var(--color-background-muted)' },
  name: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 },
  lines: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: '100%', minWidth: 0, textAlign: 'start' },
  from: { marginLeft: 8, fontWeight: 400, fontSize: 12, color: 'var(--color-text-secondary)' },   // the program an imported chat came from
  sub: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, color: 'var(--color-text-secondary)' },
  empty: { padding: 12, fontSize: 14, color: 'var(--color-text-secondary)' },
});

function recentRows(): Row[] {
  const list: ChatListItem[] = [...chats.get().list].sort((a, b) => b.updated - a.updated).slice(0, 12);
  return list.map(it => ({ kind: 'chat', id: it.id, title: it.title, origin: it.origin }));
}

function SearchBody() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [sel, setSel] = useState(0);
  const seq = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Typing waits 300 ms (classic debounce) before it searches. Each query gets a number; a stale answer is dropped.
  useEffect(() => {
    const n = ++seq.current;
    const text = q.trim();
    const run = async () => {
      if (!text) {
        setRows(recentRows());
        setSel(0);
        return;
      }
      const found = await searchChats(text).catch(() => [] as ChatListItem[]);
      if (n !== seq.current) return;
      const chatRows: Row[] = found.map(it => ({
        kind: 'chat' as const,
        id: it.id,
        title: it.title,
        snippet: (it as ChatListItem & { snippet?: string }).snippet,
        origin: it.origin,
      }));
      setRows(chatRows);
      setSel(0);
      if (text.length < 2) return;   // files from two characters (classic L2121): the folder walk is slow
      const files = await fsFind(text).then(r => (r.items as unknown as FoundFile[]) ?? []).catch(() => [] as FoundFile[]);
      if (n !== seq.current) return;
      const fileRows: Row[] = files.slice(0, 30).map(f => ({
        kind: 'file' as const,
        name: f.name,
        path: f.path,
        dir: !!f.dir,
        where: f.where ?? '',
      }));
      setRows([...chatRows, ...fileRows]);
    };
    const timer = setTimeout(() => void run(), text ? 300 : 0);
    return () => clearTimeout(timer);
  }, [q]);

  // Keep the highlighted row in view when the arrow keys move it.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const pick = (i: number) => {
    const r = rows[i];
    if (!r) return;
    closeSearch();
    if (r.kind === 'file') {
      emitShell('riseAttachPath', { name: r.name + (r.dir ? '/' : ''), path: r.path });
    } else {
      navigate(`c/${r.id}`);
      closeSideIfNarrow();
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel(i => Math.min(i + 1, rows.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      pick(sel);
    } else if (e.key === 'Escape') {
      closeSearch();
    }
  };

  return (
    <>
      <div {...stylex.props(styles.input)}>
        <TextInput
          label={t('검색')}
          isLabelHidden
          value={q}
          onChange={v => setQ(v)}
          onKeyDown={onKey}
          placeholder={t('검색…')}
          hasAutoFocus
          size="lg"
        />
      </div>
      <div ref={listRef} id="rise-search-results" role="listbox" {...stylex.props(styles.results)}>
        {rows.length === 0 && <div {...stylex.props(styles.empty)}>{t('아무것도 없음')}</div>}
        {rows.map((r, i) => {
          const label = r.kind === 'file' ? r.name + (r.dir ? '/' : '') : r.title || t('새 대화');
          const sub = r.kind === 'file' ? r.where : r.snippet;
          return (
            <Button
              key={r.kind === 'file' ? `f:${r.path}` : `c:${r.id}`}
              label={label}
              variant="ghost"
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onClick={() => pick(i)}
              xstyle={i === sel ? [styles.row, styles.rowOn] : styles.row}
            >
              <span {...stylex.props(styles.lines)}>   {/* the title, then the found text under it */}
              <span {...stylex.props(styles.name)}>
                {label}
                {r.kind === 'chat' && r.origin && SOURCE[r.origin] && <small {...stylex.props(styles.from)}><Icon name={SOURCE[r.origin].provider === 'gpt' ? 'openai' : SOURCE[r.origin].provider} size={11} /> {SOURCE[r.origin].name}</small>}
              </span>
              {sub ? <span {...stylex.props(styles.sub)}>{sub}</span> : null}
              </span>
            </Button>
          );
        })}
      </div>
    </>
  );
}

// Mounted once in the sidebar. It is always in the tree; the body mounts only while open, so each open starts fresh.
export function SearchModal() {
  const open = searchUi.useStore(s => s.open);
  return (
    <Modal isOpen={open} onClose={closeSearch} width={560}>
      {open ? <SearchBody /> : null}
    </Modal>
  );
}
