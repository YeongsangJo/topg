// Start a chat in a project or in a folder of this computer (like Claude and Codex). The chip sits under the input of an
// empty chat; the folder dialog lists folders through /api/fs/list. Picking a folder makes (or reuses) a project with it.
// A folder outside the Desktop is mounted read-only until the app reconnects the brain with it (remount).
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Modal } from '../components/Modal';
import { Menu, type MenuEntry } from '../components/Menu';
import { Icon } from '../components/Icon';
import { showToast } from '../components/Toast';
import { createStore } from '../state/store';
import { chats, chatOf } from '../state/chats';
import { navigate } from '../state/route';
import { projectList, refreshProjects } from '../state/projects';
import { refreshChats } from '../state/resources';
import * as ep from '../api/endpoints';
import type { ProjectDetail } from '../api/types';
import { nativePickFolder, nativeRemount } from '../bridge/native';
import { onShell } from '../bridge/bus';
import { isNativeApp } from '../config';
import { t, LANG } from '../i18n';
import { styles } from './composer/styles';

// ---- folder dialog ----
const picker = createStore<{ open: boolean; onPick: ((path: string) => void) | null }>({ open: false, onPick: null });
// In the Mac and Windows apps the computer's own folder window opens (a new folder can be made there); in a plain
// browser the list dialog below.
export function pickFolder(onPick: (path: string) => void): void {
  if (!isNativeApp) { picker.set({ open: true, onPick }); return; }
  const off = onShell('riseFolderPicked', path => { off(); if (path) onPick(path); });
  nativePickFolder();
}

interface Listing { path: string; crumbs: Array<{ name: string; path: string }>; items: Array<{ name: string; path: string; dir: boolean }> }

const s = stylex.create({
  body: { display: 'flex', flexDirection: 'column', gap: 10, paddingBlock: 16, paddingInline: 22, boxSizing: 'border-box' },
  crumbs: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--color-text-secondary)', minWidth: 0 },
  crumb: { padding: 0, color: 'inherit', fontSize: 13, ':hover': { color: 'var(--color-text-primary)' } },
  list: { height: 320, overflowY: 'auto', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 6 },
  row: {
    display: 'flex', alignItems: 'center', gap: 8, width: '100%', paddingBlock: 7, paddingInline: 10,
    color: 'var(--color-text-primary)', fontSize: 14, textAlign: 'left', boxSizing: 'border-box',
  },
  name: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  foot: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
});

export function FolderPicker() {
  const { open, onPick } = picker.useStore(x => x);
  const [d, setD] = useState<Listing | null>(null);
  const asked = useRef(0);   // only the newest listing is shown (a slow earlier folder must not replace the one just opened)
  const go = (path: string) => { const n = ++asked.current; return ep.fsList(path).then(x => { if (n === asked.current) setD(x as Listing); }).catch(() => showToast(t('오류'))); };
  useEffect(() => { if (open) void go(''); }, [open]);
  if (!open) return null;
  const close = () => { picker.set({ open: false, onPick: null }); setD(null); };
  const choose = () => { if (d) onPick?.(d.path); close(); };
  return (
    <Modal isOpen onClose={close} title="폴더 선택" width={560}>
      <div {...stylex.props(s.body)}>
        <div {...stylex.props(s.crumbs)}>
          <Button label="~" variant="ghost" size="sm" onClick={() => void go('')} xstyle={s.crumb} />
          {d?.crumbs.map(c => (
            <span key={c.path}>/ <Button label={c.name} variant="ghost" size="sm" onClick={() => void go(c.path)} xstyle={s.crumb} /></span>
          ))}
        </div>
        <div {...stylex.props(s.list)}>
          {d?.items.filter(x => x.dir).map(x => (
            <Button key={x.path} label={x.name} variant="ghost" size="sm" icon={<Icon name="folder" size={16} />} onClick={() => void go(x.path)} xstyle={s.row}>
              <span {...stylex.props(s.name)}>{x.name}</span>
            </Button>
          ))}
        </div>
        <div {...stylex.props(s.foot)}>
          <Button label={t('취소')} variant="secondary" size="sm" onClick={close} />
          <Button label={t('이 폴더 선택')} variant="primary" size="sm" isDisabled={!d?.crumbs.length} onClick={choose} />
        </div>
      </div>
    </Modal>
  );
}

// A project whose folder the brain cannot change yet: the app reconnects the brain with that folder writable.
export function makeWritable(p: ProjectDetail): void {
  if (p.writable) return;
  if (isNativeApp) {
    nativeRemount();
    showToast(t('폴더 연결 중'));
  } else showToast(t('읽기 전용 폴더'));
}

// Put the open chat in a project (before its first message).
async function attach(pid: string): Promise<void> {
  const id = chats.get().current;
  try {
    const d = await ep.patchChat(id, { project: pid });
    chats.set(st => ({ cache: { ...st.cache, [id]: { ...chatOf(st, id), project: d.project ?? '', projectName: d.projectName ?? '', folder: d.folder ?? '' } } }));
    void refreshChats();
    if (pid) makeWritable(await ep.getProject(pid));
  } catch (e) {
    showToast(e instanceof Error ? e.message : String(e));
  }
}

export async function projectFromFolder(path: string): Promise<ProjectDetail | null> {
  try {
    const p = await ep.createProject('', '', path);
    void refreshProjects();
    return p;
  } catch (e) {
    showToast(t(e instanceof Error ? e.message : String(e)));   // the brain's short reasons are Korean labels: shown in the screen's language
    return null;
  }
}

// Chip under the input of an empty chat: pick a project, a folder, or make a new project.
export function ProjectPicker({ code }: { code?: boolean }) {
  const list = projectList.useStore(x => x.list);
  const name = chats.useStore(st => chatOf(st, st.current).projectName);
  const pid = chats.useStore(st => chatOf(st, st.current).project);
  useEffect(() => { void refreshProjects(); }, []);
  const menu: MenuEntry[] = [
    {
      title: '프로젝트',
      items: [
        ...list.map(p => ({ label: p.name, icon: p.folder ? 'folder' : 'projects', hint: p.id === pid ? '✓' : undefined, onSelect: () => void attach(p.id) })),
        { label: '폴더 선택', icon: 'folder', onSelect: () => pickFolder(async path => { const p = await projectFromFolder(path); if (p) await attach(p.id); }) },
        { label: '새 프로젝트', icon: 'newChat', onSelect: () => navigate('projects') },
        ...(pid ? [{ label: '프로젝트 빼기', icon: 'icon_x', onSelect: () => void attach('') }] : []),
      ],
    },
  ];
  return (
    <div {...stylex.props(styles.chipWrap)}>
      <Menu
        items={menu}
        placement="above"
        renderTrigger={p => (
          <Button {...p} label={name || (code ? t('작업할 폴더 고르기') : t('프로젝트'))} variant="ghost" size="sm" xstyle={styles.chip}>
            <span {...stylex.props(styles.chipText, LANG === 'en' && styles.chipEn)}>
              <Icon name="folder" size={14} />
              <span {...stylex.props(styles.chipLabel)}>{name || (code ? t('작업할 폴더 고르기') : t('프로젝트'))}</span>
              <span aria-hidden="true" {...stylex.props(styles.chipCaret)}>▾</span>
            </span>
          </Button>
        )}
      />
    </div>
  );
}
