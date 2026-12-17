// Archive page (classic drawArchive L1411-1439): deleted chats, War Rooms, files, folders and memory.
// Restore brings a chat back to the list (or a file to the Desktop). Delete for good and Delete all ask first.
// Loads when the page opens and after each action (no timer).
import { useCallback, useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Spinner } from '@astryxdesign/core/Spinner';
import { pillFont, pillXs } from './plugins/pill';
import { listArchive, restoreArchive, deleteArchive } from '../api/endpoints';
import { refreshChats } from '../state/resources';
import { confirmAction } from '../components/Confirm';
import { showToast } from '../components/Toast';
import { ICONS } from '../components/icons';
import { t } from '../i18n';
import { LOCALE } from '../config';
import { pageStyles as P } from './pageStyles';

interface ArchiveItem {
  id: string;
  type: 'chat' | 'war' | 'file' | 'folder' | 'memory' | string;
  name?: string;
  at: number;          // unix seconds
  size?: number;       // bytes (files)
}

const KIND_LABEL: Record<string, string> = { chat: '대화', war: 'War Room', file: '파일', folder: '폴더', memory: '기억' };
const KIND_ICON: Record<string, string> = { chat: 'pen', war: 'swords', memory: 'spark', file: 'file', folder: 'file' };

// Rows of archived chats, files and memories, each with Restore and Delete. Page frame: pageStyles (Antigravity look).
const styles = stylex.create({
  spin: { paddingTop: 28 },
  danger: {
    backgroundColor: 'var(--rise-danger)',
    color: 'var(--rise-on-danger)',
  },
  card: {
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 12,
    overflow: 'hidden',
    minWidth: 0,
    backgroundColor: 'var(--color-background-card)',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingBlock: 10,
    paddingInline: 14,
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)',
    fontSize: 14,
    boxSizing: 'border-box',
    minWidth: 0,
  },
  rowFirst: { borderTopWidth: 0 },
  ic: {
    width: 32, height: 32, borderRadius: 8,
    backgroundColor: 'var(--rise-bubble)', color: 'var(--color-text-secondary)',
    display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
  },
  lab: { flex: 1, minWidth: 0, lineHeight: 1.4 },
  name: { display: 'block', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  sub: { display: 'block', fontSize: 12, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  acts: { display: 'flex', gap: 6, flex: 'none' },
});

function size(n: number): string {
  return n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}

function day(at: number): string {
  return new Date(at * 1000).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' });
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function ArchivePage() {
  const [items, setItems] = useState<ArchiveItem[] | null>(null);

  const load = useCallback(() => {
    listArchive()
      .then(v => setItems((v as ArchiveItem[]) ?? []))
      .catch(e => showToast(errText(e)));
  }, []);

  useEffect(() => { load(); }, [load]);

  const restore = async (it: ArchiveItem) => {
    try {
      const d = await restoreArchive(it.id);
      showToast(d.chat ? t('복구 완료') : t('바탕화면으로 복구됨'));
      if (d.chat) void refreshChats();
      load();
    } catch (e) {
      showToast(errText(e));
    }
  };

  const remove = async (it: ArchiveItem) => {
    const name = it.type === 'memory' ? t('이전 기억') : it.name || t('제목 없음');
    if (!(await confirmAction({ title: '영구 삭제할까요?', text: name, ok: '삭제', danger: true }))) return;
    try {
      await deleteArchive({ id: it.id });
      load();
    } catch (e) {
      showToast(errText(e));
    }
  };

  const burn = async () => {
    if (!(await confirmAction({ title: '전부 지울까요?', ok: '모두 삭제', danger: true }))) return;
    try {
      await deleteArchive({ all: true });
      showToast(t('전부 지움'));
      load();
    } catch (e) {
      showToast(errText(e));
    }
  };

  return (
    <div data-page="archive" {...stylex.props(P.page)}>
      <div {...stylex.props(P.inner)}>
      <div {...stylex.props(P.head)}>
        <div role="heading" aria-level={2} {...stylex.props(P.title)}>{t('아카이브')}</div>
        {items && items.length > 0 && (
          <Button label={t('모두 삭제')} variant="destructive" size="sm" xstyle={[pillXs.secondary, styles.danger]} style={pillFont} onClick={() => void burn()} />
        )}
      </div>
      {items === null && <Spinner label={t('불러오는 중…')} xstyle={styles.spin} />}
      {items && items.length === 0 && <div {...stylex.props(P.empty)}>{t('비어 있음')}</div>}
      {items && items.length > 0 && (
        <Card variant="transparent" padding={0} xstyle={styles.card}>
          {items.map((it, i) => {
            const label = it.type === 'memory' ? t('이전 기억') : it.name || t('제목 없음');
            const meta = [t(KIND_LABEL[it.type] ?? it.type), day(it.at), it.size != null ? size(it.size) : ''].filter(Boolean).join(' · ');
            return (
              <div key={it.id} {...stylex.props(styles.row, i === 0 && styles.rowFirst)}>
                <span {...stylex.props(styles.ic)}>
                  {/* classic .crow .ic svg is 16px (L478-479); the global .rise-icon is 20px, so the size goes inline */}
                  <span className="rise-icon" style={{ width: 16, height: 16 }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[KIND_ICON[it.type] ?? 'file'] ?? ICONS[`icon_${KIND_ICON[it.type] ?? 'file'}`] ?? '' }} />
                </span>
                <div {...stylex.props(styles.lab)}>
                  <span {...stylex.props(styles.name)}>{label}</span>
                  <span {...stylex.props(styles.sub)}>{meta}</span>
                </div>
                <div {...stylex.props(styles.acts)}>
                  {it.type !== 'memory' && (
                    <Button label={t('되살리기')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void restore(it)} />
                  )}
                  <Button label={t('삭제')} variant="destructive" size="sm" xstyle={[pillXs.secondary, styles.danger]} style={pillFont} onClick={() => void remove(it)} />
                </div>
              </div>
            );
          })}
        </Card>
      )}
      </div>
    </div>
  );
}
