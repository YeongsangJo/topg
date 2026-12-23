// Work panel of a coding chat: what changed since the chat began (whichever brain or command changed it), each file's
// difference, undo, and the folder's git: branch, commit, push. States: no folder · nothing changed · changed · answering
// (look only) · no git here · git without a commit name · no remote · ahead of the remote.
import { useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Icon } from '../components/Icon';
import { confirmAction } from '../components/Confirm';
import { showToast } from '../components/Toast';
import { chats, chatOf } from '../state/chats';
import { work, refreshWork, workAct, reason, type WorkFile } from '../state/work';
import * as ep from '../api/endpoints';
import { nativePanelAt, nativePreview, nativeReveal } from '../bridge/native';
import { isNativeApp } from '../config';
import { t, pick, pickf } from '../i18n';
import { Grip } from './Grip';
import { showFiles, showWork } from './actions';
import { StatPair } from '../chat/ToolRow';
import { localLinks } from '../chat/links';
import { drop, useKept } from '../lib/kept';

const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
const s = stylex.create({
  panel: {
    flex: '0 1 auto', width: 'var(--rise-panel-w, min(46vw, 640px))', position: 'relative', minWidth: 340, height: '100%', boxSizing: 'border-box',
    display: 'flex', flexDirection: 'column', backgroundColor: 'var(--color-background-surface)', zIndex: 25,
    '@media (min-width: 901px)': { boxShadow: 'inset 1px 0 0 var(--color-border)', maxWidth: 'calc(100vw - 360px)' },
    '@media (max-width: 900px)': { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: 'auto', height: 'auto', maxWidth: 'none', minWidth: 0 },
  },
  hidden: { display: 'none' },
  bar: { flex: 'none', minHeight: 52, display: 'flex', alignItems: 'center', gap: 8, paddingInline: 16, minWidth: 0, boxShadow: 'inset 0 -1px 0 var(--color-border)' },
  title: { flex: 1, minWidth: 0, fontFamily: sans, fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--color-text-primary)' },
  body: { flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: 16, display: 'flex', flexDirection: 'column', gap: 20 },
  sec: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 },
  head: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, minHeight: 30, fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' },
  grow: { flex: 1, minWidth: 0 },
  muted: { fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  card: { borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, overflow: 'hidden', minWidth: 0 },
  file: { borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)', ':first-child': { borderTopWidth: 0 } },
  row: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 40, paddingInline: 12, minWidth: 0, fontSize: 13 },
  // The name's own highlight reaches the card's edge; the undo button keeps its distance from it.
  fileRow: { display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, paddingInlineEnd: 8, minWidth: 0, fontSize: 13 },
  open: { flex: 1, minWidth: 0, height: 40, borderRadius: 0 },
  openIn: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, fontSize: 13 },
  mark: { flex: 'none', width: 14, textAlign: 'center', fontWeight: 700, fontSize: 12 },
  add: { color: 'var(--color-success)' },
  del: { color: 'var(--color-error)' },
  mod: { color: 'var(--color-text-secondary)' },
  path: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', direction: 'rtl', textAlign: 'left' },
  diff: { maxHeight: 420, overflow: 'auto', fontFamily: 'var(--font-family-code)', fontSize: 12, lineHeight: 1.6, backgroundColor: 'var(--rise-code)', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  lines: { display: 'inline-block', minWidth: '100%', paddingBlock: 6 },
  line: { display: 'block', paddingInline: 12, whiteSpace: 'pre' },
  lineAdd: { backgroundColor: 'light-dark(rgba(46,158,91,.14), rgba(46,158,91,.22))' },
  lineDel: { backgroundColor: 'light-dark(rgba(213,0,28,.10), rgba(213,0,28,.24))' },
  lineAt: { color: 'var(--color-text-secondary)' },
  btn: { flex: 'none' },
  acts: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  icon: { width: 32, height: 32, flex: 'none' },
  branch: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontWeight: 500, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  form: { display: 'flex', flexDirection: 'column', gap: 10 },
});

const MARK = { A: '+', M: '•', D: '−' } as const;

function Diff({ path }: { path: string }) {
  const id = chats.useStore(x => x.current);
  const stamp = work.useStore(x => x.data);   // reload when the folder was looked at again
  const [text, setText] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  useEffect(() => {
    let on = true;
    ep.getWorkDiff(id, path).then(d => { if (on) { setText(d.diff); setWhy(''); } }).catch(e => { if (on) setWhy(reason(e)); });
    return () => { on = false; };
  }, [id, path, stamp]);
  // Drop git's own header lines: the row above names the file.
  const lines = useMemo(() => { const all = (text ?? '').split('\n'); const at = all.findIndex(x => x.startsWith('@@')); return at < 0 ? [] : all.slice(at, at + 3000); }, [text]);
  if (why) return <div {...stylex.props(s.diff)}><span {...stylex.props(s.line)}>{why}</span></div>;
  if (text === null) return <div {...stylex.props(s.row)}><Spinner size="sm" aria-label={t('불러오는 중…')} /></div>;
  return (
    <div {...stylex.props(s.diff)} tabIndex={0} role="region" aria-label={path}>
      <span {...stylex.props(s.lines)}>
        {lines.length === 0 && <span {...stylex.props(s.line, s.lineAt)}>{pick('글로 볼 수 없는 파일이거나 내용이 비어 있어요', 'Not a text file, or empty')}</span>}
        {lines.map((x, i) => (
          <span key={i} {...stylex.props(s.line, x[0] === '+' && s.lineAdd, x[0] === '-' && s.lineDel, (x[0] === '@' || x[0] === '\\') && s.lineAt)}>{x || ' '}</span>
        ))}
      </span>
    </div>
  );
}

function FileRow({ f, locked }: { f: WorkFile; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const undo = async () => {
    const ok = await confirmAction({ title: '이 파일을 처음으로 되돌릴까요?', text: f.path, ok: '되돌리기' });
    if (!ok) return;
    if (await workAct('undo', { path: f.path })) { setOpen(false); undone(1); }
  };
  return (
    <div {...stylex.props(s.file)}>
      <div {...stylex.props(s.fileRow)}>
        <Button label={f.path} variant="ghost" size="sm" className="rise-fit rise-row-fill" xstyle={s.open} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span {...stylex.props(s.openIn)}>
            <span {...stylex.props(s.mark, f.status === 'A' ? s.add : f.status === 'D' ? s.del : s.mod)}>{MARK[f.status] ?? '•'}</span>
            <span {...stylex.props(s.path)}>{`‎${f.path}`}</span>
            {!f.bin && <StatPair add={f.add ?? 0} del={f.del ?? 0} />}
          </span>
        </Button>
        {!locked && <IconButton label={`${t('되돌리기')}: ${f.path}`} tooltip={t('되돌리기')} variant="ghost" size="sm" xstyle={s.icon} icon={<Icon name="icon_undo" size={15} />} onClick={() => void undo()} />}
      </div>
      {open && <Diff path={f.path} />}
    </div>
  );
}

let lastUndo = '';   // the snapshot taken just before the last undo, for "Redo"
function undone(n: number, before?: string): void {
  if (before) lastUndo = before;
  showToast(pickf('파일 {n}개를 되돌렸어요', '{n} files restored', { n }));
}

// Put the folder back to how it was before a question (Message.tsx) after showing which files that touches.
export async function undoTo(index: number): Promise<void> {
  const p = await workAct<{ files: WorkFile[] }>('preview', { index });
  if (!p) return;
  if (!p.files.length) { showToast(pick('되돌릴 파일이 없어요', 'No files to restore')); return; }
  const names = p.files.slice(0, 8).map(f => f.path).join('\n') + (p.files.length > 8 ? '\n…' : '');
  const ok = await confirmAction({ title: '파일을 이 질문 전으로 되돌릴까요?', text: names, ok: '되돌리기' });
  if (!ok) return;
  const r = await workAct<{ files: string[]; before: string }>('undo', { index });
  if (r) undone(r.files.length, r.before);
}

function Git({ locked }: { locked: boolean }) {
  const d = work.useStore(x => x.data);
  // Kept per chat: closing the panel or opening another chat loses neither the message nor "Committing…" of one that still runs.
  const room = chats.useStore(x => x.current);
  const [msg, setMsg] = useKept(`draft:commit/${room}/text`, '');
  const [who, setWho] = useKept<{ name: string; email: string } | null>(`draft:commit/${room}/who`, null);   // asked only when git has no name yet
  const [busy, setBusy] = useKept(`busy:git/${room}`, '');
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); try { await fn(); } finally { setBusy(''); } };
  if (!d) return null;
  if (d.gitWhy) return <div {...stylex.props(s.sec)}><div {...stylex.props(s.head)}>Git</div><div {...stylex.props(s.muted)}>{t(d.gitWhy)}</div></div>;
  const g = d.git;
  if (!g) {
    return (
      <div {...stylex.props(s.sec)}>
        <div {...stylex.props(s.head)}>Git</div>
        <div {...stylex.props(s.muted)}>{pick('이 폴더는 아직 git을 쓰지 않아요. 바뀐 파일과 되돌리기는 git 없이도 돼요.', 'This folder does not use git yet. Changed files and undo work without it.')}</div>
        <div><Button label={pick('git 시작하기', 'Start using git')} variant="secondary" size="sm" isDisabled={locked || !!busy} onClick={() => void run('init', async () => { await workAct('init'); })} /></div>
      </div>
    );
  }
  const commit = () => run('commit', async () => {
    const r = await workAct<{ commit: string }>('commit', { message: msg, ...(who ?? {}) }, why => { if (why !== '커밋 이름 필요') return false; setWho({ name: '', email: '' }); return true; });
    if (r) { drop(`draft:commit/${room}/*`); showToast(pickf('커밋했어요 · {id}', 'Committed · {id}', { id: r.commit })); }
  });
  const push = async () => {
    const ok = await confirmAction({ title: '이 브랜치를 푸시할까요?', text: `${g.branch} → ${g.remote}`, ok: '푸시', calm: true });
    if (ok) await run('push', async () => { if (await workAct('push')) showToast(pick('푸시했어요', 'Pushed')); });
  };
  const n = g.files.length;
  const canPush = !!g.remote && (g.ahead > 0 || !g.upstream);
  return (
    <div {...stylex.props(s.sec)}>
      <div {...stylex.props(s.head)}>
        <span>Git</span>
        <span {...stylex.props(s.branch)}>{g.branch}{g.ahead > 0 ? ` ↑${g.ahead}` : ''}{g.behind > 0 ? ` ↓${g.behind}` : ''}</span>
      </div>
      {n === 0
        ? <div {...stylex.props(s.muted)}>{pick('커밋할 것이 없어요', 'Nothing to commit')}</div>
        : (
          <div {...stylex.props(s.form)}>
            <TextArea label={pick('커밋 메시지', 'Commit message')} isLabelHidden rows={2} placeholder={pickf('커밋 메시지 · 파일 {n}개', 'Commit message · {n} files', { n })} value={msg} onChange={setMsg} />
            {who && (
              <>
                <div {...stylex.props(s.muted)}>{pick('git에 남길 이름과 이메일을 적어 주세요. 이 폴더에만 저장돼요.', 'Enter the name and email git should record. Saved for this folder only.')}</div>
                <TextInput label={t('이름')} isLabelHidden size="sm" placeholder={t('이름')} value={who.name} onChange={v => setWho({ ...who, name: v })} />
                <TextInput label={pick('이메일', 'Email')} isLabelHidden size="sm" placeholder="you@example.com" value={who.email} onChange={v => setWho({ ...who, email: v })} />
              </>
            )}
          </div>
        )}
      <div {...stylex.props(s.acts)}>
        {n > 0 && <Button label={busy === 'commit' ? pick('커밋하는 중…', 'Committing…') : pick('커밋', 'Commit')} variant="primary" size="sm" isDisabled={locked || !!busy || !msg.trim() || (!!who && (!who.name.trim() || !/^\S+@\S+$/.test(who.email.trim())))} onClick={() => void commit()} />}
        {canPush && <Button label={busy === 'push' ? pick('푸시하는 중…', 'Pushing…') : t('푸시')} variant="secondary" size="sm" isDisabled={locked || !!busy} onClick={() => void push()} />}
        {g.web && g.upstream && g.ahead === 0 && g.branch !== 'main' && g.branch !== 'master' && (
          <Button label={pick('PR 만들기', 'Open a pull request')} variant="secondary" size="sm" onClick={() => window.open(`${g.web}/compare/${encodeURIComponent(g.branch)}?expand=1`, '_blank')} />
        )}
      </div>
    </div>
  );
}

export function WorkPanel() {
  const open = work.useStore(x => x.open);
  const d = work.useStore(x => x.data);
  const loading = work.useStore(x => x.loading);
  const id = chats.useStore(x => x.current);
  const c = chats.useStore(x => chatOf(x, x.current));
  useEffect(() => { if (open) void refreshWork(); }, [open, id, c.running, c.folder]);
  useEffect(() => { lastUndo = ''; }, [id]);
  const links = useMemo(() => localLinks(c.messages), [c.messages]);
  if (!open) return <div {...stylex.props(s.hidden)} />;
  const name = c.folder?.split(/[\\/]/).filter(Boolean).pop() ?? '';
  const locked = c.running;
  const sum = (d?.changes ?? []).reduce((a, f) => ({ add: a.add + (f.add ?? 0), del: a.del + (f.del ?? 0) }), { add: 0, del: 0 });
  const undoAll = async () => {
    if (!d?.base) return;
    const ok = await confirmAction({ title: '이 대화에서 바뀐 파일을 모두 되돌릴까요?', text: pickf('파일 {n}개', '{n} files', { n: d.changes.length }), ok: '모두 되돌리기' });
    if (!ok) return;
    const r = await workAct<{ files: string[]; before: string }>('undo', { sha: d.base });
    if (r) undone(r.files.length, r.before);
  };
  const redo = async () => { const sha = lastUndo; lastUndo = ''; const r = await workAct<{ files: string[] }>('undo', { sha }); if (r) undone(r.files.length); };
  return (
    <div {...stylex.props(s.panel)} data-work-panel>
      <Grip />
      <div {...stylex.props(s.bar)}>
        <span {...stylex.props(s.title)} title={c.folder}>{name || t('작업')}</span>
        {loading && <Spinner size="sm" aria-label={t('불러오는 중…')} />}
        <IconButton label={t('닫기')} variant="ghost" xstyle={s.icon} icon={<Icon name="icon_x" />} onClick={() => showWork(false)} />
      </div>
      <div {...stylex.props(s.body)}>
        {!c.folder ? (
          <div {...stylex.props(s.muted)}>{pick('채팅 상자 위에서 폴더를 고르면 바뀐 파일, 되돌리기, git이 여기 보여요.', 'Choose a folder above the message box to see changed files, undo and git here.')}</div>
        ) : (
          <>
            <div {...stylex.props(s.acts)}>
              {isNativeApp && <Button label={t('터미널')} variant="secondary" size="sm" icon={<Icon name="panelTerminal" size={15} />} onClick={() => nativePanelAt(c.folder!)} />}
              <Button label={t('파일')} variant="secondary" size="sm" icon={<Icon name="panelFiles" size={15} />} onClick={() => showFiles(true, c.folder)} />
              {isNativeApp && <Button label={pick('폴더 열기', 'Open folder')} variant="secondary" size="sm" icon={<Icon name="folder" size={15} />} onClick={() => nativeReveal(c.folder!)} />}
              {links.map(u => <Button key={u} label={`${t('미리보기')} ${u.replace(/^https?:\/\//, '')}`} variant="secondary" size="sm" icon={<Icon name="panelBrowser" size={15} />} onClick={() => { if (!nativePreview(u)) window.open(u, '_blank'); }} />)}
            </div>
            <div {...stylex.props(s.sec)}>
              <div {...stylex.props(s.head)}>
                <span>{pick('이 대화에서 바뀐 파일', 'Changed in this chat')}</span>
                {!!d?.changes.length && <StatPair add={sum.add} del={sum.del} />}
                <span {...stylex.props(s.grow)} />
                {!locked && lastUndo && <Button label={pick('되돌리기 취소', 'Redo')} variant="ghost" size="sm" xstyle={s.btn} onClick={() => void redo()} />}
                {!locked && !!d?.changes.length && <Button label={t('모두 되돌리기')} variant="ghost" size="sm" xstyle={s.btn} onClick={() => void undoAll()} />}
              </div>
              {d?.why ? <div {...stylex.props(s.muted)}>{t(d.why)}</div>
                : d && !d.changes.length ? <div {...stylex.props(s.muted)}>{pick('아직 바뀐 파일이 없어요', 'No files changed yet')}</div>
                  : d && <div {...stylex.props(s.card)}>{d.changes.slice(0, 300).map(f => <FileRow key={f.path} f={f} locked={locked} />)}</div>}
              {d && d.changes.length > 300 && <div {...stylex.props(s.muted)}>… {d.changes.length - 300}</div>}
              {locked && !!d?.changes.length && <div {...stylex.props(s.muted)}>{pick('답이 끝나면 되돌리고 커밋할 수 있어요', 'You can undo and commit when the answer ends')}</div>}
            </div>
            <Git key={id} locked={locked} />
          </>
        )}
      </div>
    </div>
  );
}
