// Projects: a name, instructions (지침), reference files and the chats that belong to it. #/projects is the list
// (with create); #/projects/<id> is one project. Loaded when the page opens and after each change (no timers).
// The brain reads the instructions and file paths into each chat of the project (projects.py note()).
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Link } from '@astryxdesign/core/Link';
import { pillFont, pillXs } from './plugins/pill';
import { pageStyles as P } from './pageStyles';
import { routes, navigate } from '../state/route';
import { newChatId } from '../state/chats';
import { createStore } from '../state/store';
import { drop, useKept } from '../lib/kept';
import { projectList, refreshProjects } from '../state/projects';
import { confirmAction } from '../components/Confirm';
import { showToast } from '../components/Toast';
import { t } from '../i18n';
import { createProject, deleteProject, getProject, patchChat, patchProject, projectFileUrl, addProjectFile, removeProjectFile } from '../api/endpoints';
import type { ProjectDetail, ProjectListItem } from '../api/types';
import { pickFolder, projectFromFolder, makeWritable } from '../chat/ProjectPicker';
import { startCoding } from '../chat/WarRoom';

// StyleX resolves only local constants inside stylex.create, so the system font stack is written here.
const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

// Page frame (title, column, empty line): pageStyles, the Antigravity look shared with Tasks, Plugins and Archive.
const s = stylex.create({
  row: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' },
  grow: { flex: '1 1 180px', minWidth: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 26, minWidth: 0 },
  below: { marginBottom: 26 },
  label: { fontFamily: sans, fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' },
  area: {
    // Height comes from rows: a min-height here grew the frame but not the text box inside it.
    width: '100%', boxSizing: 'border-box', padding: 12, borderWidth: 1, borderStyle: 'solid',
    borderColor: 'var(--color-border)', borderRadius: 12, backgroundColor: 'var(--rise-composer)',
    color: 'var(--color-text-primary)', fontSize: 14, lineHeight: 1.6, resize: 'vertical', fontFamily: 'inherit',
  },
  // A list row (Antigravity): no rules between rows, a soft fill on hover, 8 px corners, the meta on the right.
  item: {
    display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, minHeight: 40, paddingBlock: 8, paddingInline: 10, boxSizing: 'border-box',
    borderRadius: 8, textAlign: 'left', color: 'var(--color-text-primary)', fontSize: 14, cursor: 'pointer', width: '100%',
    backgroundColor: { default: 'transparent', ':hover': 'var(--color-background-muted)' },
  },
  itemStatic: { cursor: 'default', backgroundColor: 'transparent' },
  itemName: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  meta: { fontSize: 13, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' },
  link: { color: 'var(--color-text-primary)', textDecoration: 'underline', textUnderlineOffset: 3, fontSize: 14, minWidth: 0, overflowWrap: 'anywhere' },
  back: { alignSelf: 'flex-start', fontSize: 13, color: 'var(--color-text-secondary)', borderWidth: 0, backgroundColor: 'transparent', padding: 0, cursor: 'pointer', marginBottom: 6 },
  empty: { fontFamily: sans, fontSize: 13, color: 'var(--color-text-secondary)', paddingBlock: 12 },
  hidden: { display: 'none' },
  path: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', direction: 'rtl', textAlign: 'left' },
});

// A clickable list row. A plain element with button semantics: Astryx's Button puts its children in one block box,
// which ran the name and the meta together.
function Row({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <div role="button" tabIndex={0} aria-label={label} onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } }} {...stylex.props(s.item)}>
      {children}
    </div>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div {...stylex.props(P.page)} data-page="projects">
      <div {...stylex.props(P.inner)}>
        <div {...stylex.props(P.head)}>
          <div role="heading" aria-level={2} {...stylex.props(P.title)}>{title}</div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ProjectsRoute() {
  const route = routes.useStore(x => x.route);
  const id = route.split('/')[1];
  return id ? <ProjectPage id={id} /> : <ProjectList />;
}

function ProjectList() {
  const { list, loaded } = projectList.useStore(x => x);
  const [name, setName] = useKept('draft:newproject', '');
  useEffect(() => { void refreshProjects(); }, []);
  const adding = useRef(false);   // a fast double press made two projects
  const add = async () => {
    const v = name.trim();
    if (!v || adding.current) return;
    adding.current = true;
    try {
      const d = await createProject(v);
      drop('draft:newproject');
      void refreshProjects();
      navigate(`projects/${d.id}`);
    } catch {
      showToast(t('오류'));
    } finally {
      adding.current = false;
    }
  };
  return (
    <Frame title={t('프로젝트')}>
      <div {...stylex.props(s.row, s.below)}>
        <div {...stylex.props(s.grow)}>
          <TextInput label={t('프로젝트 이름')} isLabelHidden placeholder={t('프로젝트 이름')} value={name} onChange={setName} onEnter={() => void add()} enterKeyHint="done" />
        </div>
        <Button label={t('새 프로젝트')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} isDisabled={!name.trim()} onClick={() => void add()} />
        <Button label={t('폴더 선택')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => pickFolder(async path => {
          const p = await projectFromFolder(path);
          if (p) { makeWritable(p); navigate(`projects/${p.id}`); }
        })} />
      </div>
      {list.map((p: ProjectListItem) => (
        <Row key={p.id} label={[p.name, p.folder ? p.folder.replace(/^(?:[A-Za-z]:)?\/(Users|home)\/[^/]+/, '~') : '', `${t('대화')} ${p.chats}`].filter(Boolean).join(' · ')}
          onClick={() => navigate(`projects/${p.id}`)}>
          <span {...stylex.props(s.itemName)}>{p.name}</span>
          {p.folder && <span {...stylex.props(s.meta, s.path)}>{p.folder.replace(/^(?:[A-Za-z]:)?\/(Users|home)\/[^/]+/, '~')}</span>}
          <span {...stylex.props(s.meta)}>{`${t('대화')} ${p.chats}`}</span>
        </Row>
      ))}
      {loaded && list.length === 0 && <div {...stylex.props(s.empty)}>{t('아무것도 없음')}</div>}
    </Frame>
  );
}

const uploads = createStore<Record<string, string>>({});   // project -> how far adding its files is

function ProjectPage({ id }: { id: string }) {
  const [d, setD] = useState<ProjectDetail | null>(null);
  const draft = `draft:project/${id}`;
  const [edit, setEdit] = useKept<{ name?: string; instructions?: string }>(draft, {});   // what was changed here and not saved yet
  const name = edit.name ?? d?.name ?? '', instr = edit.instructions ?? d?.instructions ?? '';
  const setName = (v: string) => setEdit(e => ({ ...e, name: v }));
  const setInstr = (v: string) => setEdit(e => ({ ...e, instructions: v }));
  const up = uploads.useStore(x => x[id] ?? '');   // "2 / 5" while files are added, also when that began before a visit to another tab
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = () => getProject(id).then(setD).catch(() => setFailed(true));
  useEffect(() => { setD(null); setFailed(false); }, [id]);
  useEffect(() => { void load(); }, [id, up]);   // and after each added file

  if (failed) return <Frame title={t('프로젝트')}><div {...stylex.props(s.empty)}>{t('아무것도 없음')}</div></Frame>;
  if (!d) return <Frame title={t('프로젝트')}>{null}</Frame>;

  // Each action shows a short error instead of failing silently (the brain may be restarting).
  const guard = (f: () => Promise<void>) => () => { f().catch((e: unknown) => showToast(e instanceof Error ? e.message : t('오류'))); };
  const save = guard(async () => {
    const v = name.trim() || d.name;
    setD(await patchProject(id, { name: v, instructions: instr }));
    drop(draft);
    void refreshProjects();
  });
  const addFiles = async (files: FileList | null) => {
    const all = Array.from(files ?? []);
    if (input.current) input.current.value = '';
    for (const [i, f] of all.entries()) {
      uploads.set({ [id]: `${i + 1} / ${all.length}` });
      try {
        await addProjectFile(id, f.name, f);
      } catch {
        showToast(`${t('오류')}: ${f.name}`);
      }
    }
    uploads.set({ [id]: '' });
  };
  const dropFile = (fname: string) => guard(async () => {
    if (!await confirmAction({ title: t('파일 삭제'), ok: t('삭제') })) return;
    await removeProjectFile(id, fname);
    await load();
  })();
  const newChat = guard(async () => {
    const cid = newChatId();
    await patchChat(cid, { project: id });   // the chat joins the project before its first message
    navigate(`c/${cid}`);
  });
  const setFolder = () => pickFolder(path => guard(async () => {
    const x = await patchProject(id, { folder: path });
    setD(x);
    makeWritable(x);
    void refreshProjects();
  })());
  const remove = guard(async () => {
    if (!await confirmAction({ title: t('프로젝트 삭제'), ok: t('삭제') })) return;
    await deleteProject(id);
    void refreshProjects();
    navigate('projects', { replace: true });
  });

  const dirty = name !== d.name || instr !== d.instructions;
  return (
    <Frame title={d.name}>
      <Button variant="ghost" size="sm" label={t('프로젝트')} xstyle={s.back} style={{ ...pillFont, paddingInline: 0, height: 'auto' }} onClick={() => navigate('projects')} />

      <div {...stylex.props(s.section)}>
        <TextInput label={t('프로젝트 이름')} isLabelHidden value={name} onChange={setName} onEnter={() => void save()} />
        <div {...stylex.props(s.label)}>{t('지침')}</div>
        <TextArea label={t('지침')} isLabelHidden rows={6} value={instr} onChange={v => setInstr(v)} width="100%" controlXstyle={s.area} />
        <div {...stylex.props(s.row)}>
          <Button label={t('저장')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} onClick={() => void save()} />
          {dirty && <span {...stylex.props(s.meta)}>{t('저장 안 됨')}</span>}
        </div>
      </div>

      <div {...stylex.props(s.section)}>
        <div {...stylex.props(s.row)}>
          <div {...stylex.props(s.label, s.grow)}>{t('폴더')}</div>
          <Button label={t('폴더 선택')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={setFolder} />
        </div>
        {d.folder
          ? <div {...stylex.props(s.item, s.itemStatic)}><span {...stylex.props(s.itemName)}>{d.folder}</span></div>
          : <div {...stylex.props(s.empty)}>{t('아무것도 없음')}</div>}
      </div>

      <div {...stylex.props(s.section)}>
        <div {...stylex.props(s.row)}>
          <div {...stylex.props(s.label, s.grow)}>{t('파일')}</div>
          {up && <span {...stylex.props(s.meta)} role="status">{t('첨부 파일 올리는 중')} · {up}</span>}
          <Button label={t('파일 추가')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} isDisabled={!!up} onClick={() => input.current?.click()} />
          <input ref={input} type="file" multiple {...stylex.props(s.hidden)} onChange={e => void addFiles(e.target.files)} />
        </div>
        {d.files.map(f => (
          <div key={f.name} {...stylex.props(s.item, s.itemStatic)}>
            <Link href={projectFileUrl(id, f.name)} xstyle={s.link}>{f.name}</Link>
            <span {...stylex.props(s.meta)}>{`${Math.max(1, Math.round(f.size / 1024))} KB`}</span>
            <Button label={t('삭제')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void dropFile(f.name)} />
          </div>
        ))}
        {d.files.length === 0 && <div {...stylex.props(s.empty)}>{t('아무것도 없음')}</div>}
      </div>

      <div {...stylex.props(s.section)}>
        <div {...stylex.props(s.row)}>
          <div {...stylex.props(s.label, s.grow)}>{t('대화')}</div>
          <Button label={t('새 코딩')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void startCoding(id)} />
          <Button label={t('새 대화')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} onClick={() => void newChat()} />
        </div>
        {d.chats.map(c => (
          <Row key={c.id} label={c.title || t('새 대화')} onClick={() => navigate(`c/${c.id}`)}>
            <span {...stylex.props(s.itemName)}>{c.title || t('새 대화')}</span>
          </Row>
        ))}
        {d.chats.length === 0 && <div {...stylex.props(s.empty)}>{t('아무것도 없음')}</div>}
      </div>

      <div {...stylex.props(s.row)}>
        <Button label={t('프로젝트 삭제')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void remove()} />
      </div>
    </Frame>
  );
}
