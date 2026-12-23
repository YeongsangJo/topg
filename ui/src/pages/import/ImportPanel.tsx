// Bring chats and settings over from the AI programs this computer already has: Claude Code, Codex and Gemini CLI
// (brain/…/importer.py). The brain reads their files and changes none of them. Used in Settings › Data controls and in the
// first-run guide.
// States (one screen each): idle → Find · scan → progress · ready → the list with boxes, Import (off while nothing is picked)
// · import → progress · done → the result, Close · error → the reason, Try again · nothing found → a line.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { drop, useKept } from '../../lib/kept';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { getImport, runImport, type ImportItem, type ImportState } from '../../api/endpoints';
import { refreshList } from '../../state/chats';
import { refreshSettings } from '../../state/resources';
import { Avatar } from '../../chat/parts';
import { LOCALE } from '../../config';
import { pick, pickf, t } from '../../i18n';

export const SOURCE: Record<string, { name: string; provider: string }> = {
  claude: { name: 'Claude Code', provider: 'claude' },
  codex: { name: 'Codex', provider: 'gpt' },
  gemini: { name: 'Gemini CLI', provider: 'gemini' },
  antigravity: { name: 'Antigravity', provider: 'gemini' },
};

const s = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0, fontSize: 14, lineHeight: 1.6 },
  muted: { fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  error: { fontSize: 13, color: 'var(--color-error)', overflowWrap: 'anywhere' },
  scroll: { maxHeight: 'min(52vh, 520px)', overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 },
  group: { borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, paddingBlock: 8, paddingInline: 12, minWidth: 0, flex: 'none' },
  head: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 },
  headText: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 600 },
  count: { flex: 'none', fontSize: 12, color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums' },
  items: { maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, paddingTop: 4 },
  item: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, paddingBlock: 3, cursor: 'pointer' },
  itemText: { flex: 1, minWidth: 0 },
  line: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 },
  sub: { fontSize: 12, color: 'var(--color-text-secondary)' },
  code: { fontFamily: 'ui-monospace, Menlo, monospace', overflowWrap: 'anywhere', whiteSpace: 'normal' },
  foot: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap', minWidth: 0 },
  footText: { flex: 1, minWidth: 160 },
});

type Kind = 'chats' | 'instructions' | 'model' | 'skills' | 'projects' | 'mcp';
interface Entry { id: string; title: string; sub?: string; mono?: boolean; end?: string; off?: string }   // off: why it cannot be picked
interface Group { key: string; kind: Kind; title: string; icon?: string; note?: string; entries: Entry[]; one?: boolean }

const day = (at: number) => new Date(at * 1000).toLocaleDateString(LOCALE, { year: 'numeric', month: 'short', day: 'numeric' });
const have = () => pick('이미 있음', 'Already here');

function groupsOf(st: ImportState): Group[] {
  const entry = (x: ImportItem, sub = x.text): Entry => ({ id: x.id, title: x.name ?? x.id, sub, off: x.state === 'have' ? have() : undefined });
  const chat = (x: NonNullable<ImportState['chats']>[number]): Entry => ({
    id: x.id, title: x.title, end: day(x.at), off: x.state === 'have' ? have() : undefined,
    sub: `${pickf('메시지 {n}개', '{n} messages', { n: x.n })}${x.cwd ? ` · ${x.cwd.split(/[\\/]/).pop()}` : ''}${x.state === 'more' ? ` · ${pick('새 메시지 있음', 'New messages')}` : ''}`,
  });
  const chats = st.chats ?? [];
  const out: Group[] = [];
  for (const [src, { name, provider }] of Object.entries(SOURCE)) {
    out.push({ key: src, kind: 'chats', title: name, icon: provider, entries: chats.filter(x => x.from === src && !x.auto).map(chat) });
  }
  out.push({
    key: 'auto', kind: 'chats', title: pick('자동으로 돌린 기록', 'Automatic runs'), entries: chats.filter(x => x.auto).map(chat),
    note: pick('다른 프로그램이 시킨 대화예요. 보통은 필요 없어요', 'Chats another program started. Usually not needed'),
  });
  out.push({
    key: 'instructions', kind: 'instructions', title: pick('내 지침', 'My instructions'), note: pick('모든 대화에 적용돼요', 'Used in every chat'),
    entries: (st.instructions ?? []).map(x => ({ id: x.id, title: `${x.name} · ${SOURCE[x.from]?.name ?? ''}`, sub: x.text, off: st.own && x.text && st.own.includes(x.text) ? have() : undefined })),
  });
  out.push({
    key: 'model', kind: 'model', one: true, title: pick('기본 모델', 'Default model'),
    entries: (st.models ?? []).map(x => ({ id: x.id, title: `${x.model}${x.effort ? ` · ${x.effort}` : ''}`, sub: SOURCE[x.from]?.name })),
  });
  out.push({ key: 'projects', kind: 'projects', title: t('프로젝트'), entries: (st.projects ?? []).map(x => entry(x)) });
  out.push({ key: 'skills', kind: 'skills', title: pick('스킬', 'Skills'), note: pick('많이 넣으면 답이 느려질 수 있어요', 'Many skills can slow the answers down'), entries: (st.skills ?? []).map(x => entry(x)) });
  out.push({
    key: 'mcp', kind: 'mcp', title: pick('MCP 서버', 'MCP servers'),
    note: pick('아래 명령이 이 컴퓨터에서 실행돼요. 아는 것만 켜세요. Claude에서만 쓰여요', 'These commands run on this computer. Turn on only what you know. Claude uses them'),
    entries: (st.mcp ?? []).map(x => ({ ...entry(x), mono: true, off: x.key ? pick('키가 필요해서 못 가져와요', 'Needs a key, so it cannot be imported') : x.state === 'have' ? have() : undefined })),
  });
  return out.filter(g => g.entries.length > 0);
}

// Chats the user had themselves and the instructions start picked; everything that adds weight or runs programs starts off.
function initial(groups: Group[]): Set<string> {
  const on = new Set<string>();
  for (const g of groups) if ((g.kind === 'chats' && g.key !== 'auto') || g.kind === 'instructions') for (const e of g.entries) if (!e.off) on.add(`${g.kind}:${e.id}`);
  return on;
}

function GroupBox({ g, on, set }: { g: Group; on: Set<string>; set: (next: Set<string>) => void }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(60);
  const free = g.entries.filter(e => !e.off);
  const n = free.filter(e => on.has(`${g.kind}:${e.id}`)).length;
  const all = (v: boolean) => {
    const next = new Set(on);
    free.forEach((e, i) => (v && (!g.one || i === 0) ? next.add(`${g.kind}:${e.id}`) : next.delete(`${g.kind}:${e.id}`)));
    set(next);
  };
  const one = (id: string, v: boolean) => {
    const next = new Set(on);
    if (g.one) free.forEach(e => next.delete(`${g.kind}:${e.id}`));
    if (v) next.add(`${g.kind}:${id}`); else next.delete(`${g.kind}:${id}`);
    set(next);
  };
  return (
    <div {...stylex.props(s.group)}>
      <div {...stylex.props(s.head)}>
        <CheckboxInput size="sm" isLabelHidden label={g.title} value={n === 0 ? false : n === free.length || g.one ? true : 'indeterminate'} isDisabled={!free.length} onChange={v => all(v)} />
        {g.icon && <Avatar provider={g.icon} />}
        <span {...stylex.props(s.headText)}>{g.title}</span>
        <span {...stylex.props(s.count)}>{free.length ? `${n} / ${free.length}` : have()}</span>
      </div>
      {g.note && <div {...stylex.props(s.muted)}>{g.note}</div>}
      <Collapsible isOpen={open} onOpenChange={setOpen} chevronPosition="start" className="rise-fold" trigger={<span>{pickf('목록 보기 ({n})', 'Show the list ({n})', { n: g.entries.length })}</span>}>
        {open && (
          <div {...stylex.props(s.items)}>
            {g.entries.slice(0, shown).map(e => (
              <label key={e.id} {...stylex.props(s.item)}>
                <CheckboxInput size="sm" isLabelHidden label={e.title} value={!e.off && on.has(`${g.kind}:${e.id}`)} isDisabled={!!e.off} onChange={v => one(e.id, v)} />
                <span {...stylex.props(s.itemText)}>
                  <span title={e.title} {...stylex.props(s.line)}>{e.title}</span>
                  {(e.off || e.sub) && <span title={e.mono ? undefined : e.sub?.slice(0, 600)} {...stylex.props(s.line, s.sub, e.mono && !e.off && s.code)}>{e.off || e.sub}</span>}
                </span>
                {e.end && <span {...stylex.props(s.count)}>{e.end}</span>}
              </label>
            ))}
            {g.entries.length > shown && <Button size="sm" variant="ghost" label={pick('더 보기', 'Show more')} onClick={() => setShown(shown + 200)} />}
          </div>
        )}
      </Collapsible>
    </div>
  );
}

function Bar({ label, st }: { label: string; st: ImportState }) {
  const total = st.total || 1;
  return (
    <div {...stylex.props(s.root)}>
      <ProgressBar label={label} value={Math.min(st.done ?? 0, total)} max={total} />
      <div {...stylex.props(s.muted)}>{st.total ? `${st.done ?? 0} / ${st.total}` : ' '}</div>
    </div>
  );
}

// The window was closed: a result that was seen is put away, work that still runs goes on.
export const closeImport = (): Promise<ImportState> => getImport().then(x => (x.phase === 'done' || x.phase === 'error' ? runImport('reset') : x));

export function ImportPanel({ onClose, preview }: { onClose?: () => void; preview?: boolean }) {
  const [st, setSt] = useState<ImportState | null>(null);
  const [err, setErr] = useState('');
  const [picked, setOn] = useKept<Set<string> | null>('import:picked', null);   // null: nothing changed yet, the usual choice
  const busy = st?.phase === 'scan' || st?.phase === 'import';
  const groups = useMemo(() => (st?.phase === 'ready' ? groupsOf(st) : []), [st]);
  const on = useMemo(() => picked ?? initial(groups), [picked, groups]);

  const act = async (what: 'scan' | 'run' | 'reset', body: Record<string, unknown> = {}) => {
    setErr('');
    drop('import:picked');
    try { setSt(await runImport(what, body)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  useEffect(() => {   // also a result that came while this was closed: it is put away when it is closed (closeImport)
    getImport().then(setSt).catch(e => setErr(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(() => {   // only while the brain works on it
    if (!busy) return;
    const i = setInterval(() => void getImport().then(setSt).catch(() => undefined), 400);
    return () => clearInterval(i);
  }, [busy]);
  useEffect(() => {
    if (st?.phase === 'done') { void refreshList(); void refreshSettings(); }
  }, [st?.phase]);

  const line = (x: ReactNode) => <div {...stylex.props(s.muted)}>{x}</div>;
  const problem = err && <div {...stylex.props(s.error)}>{err}</div>;
  if (!st) return <div {...stylex.props(s.root)}>{problem || line(t('불러오는 중…'))}</div>;
  if (!st.available) return <div {...stylex.props(s.root)}>{line(pick('이 설치에서는 가져올 수 없어요', 'Import is not available in this install'))}</div>;
  if (st.phase === 'scan') return <Bar label={pick('이 컴퓨터에서 찾는 중', 'Looking on this computer')} st={st} />;
  if (st.phase === 'import') return <Bar label={pick('가져오는 중', 'Importing')} st={st} />;

  if (st.phase === 'done' && st.result) {
    const r = st.result;
    return (
      <div {...stylex.props(s.root)}>
        <div>
          <b>{pick('가져왔어요', 'Imported')}</b>
          {line(pickf('대화 {n}개 · 설정 {m}개', '{n} chats · {m} settings', { n: r.added + r.updated, m: r.settings }))}
          {r.have > 0 && line(pickf('이미 있던 대화 {n}개는 그대로 뒀어요', '{n} chats were already here and stay as they are', { n: r.have }))}
          {(r.failed > 0 || r.missed.length > 0) && <div {...stylex.props(s.error)}>{pickf('못 가져온 것 {n}개', '{n} could not be imported', { n: r.failed + r.missed.length })}{r.missed.length > 0 && `: ${r.missed.join(', ')}`}</div>}
          {r.added + r.updated > 0 && line(pick('왼쪽 목록에 프로그램마다 폴더로 들어 있어요. 이어서 물어보면 내 대화로 올라와요', 'They are on the left, in one folder for each program. Continue one and it moves up to your own chats'))}
        </div>
        {onClose && <div {...stylex.props(s.foot)}><Button variant="primary" size="sm" label={t('완료')} onClick={onClose} /></div>}
      </div>
    );
  }

  if (st.phase === 'ready') {
    if (!groups.length) return <div {...stylex.props(s.root)}>{line(pick('가져올 것이 없어요', 'Nothing to import'))}</div>;
    const ids = (k: Kind) => [...on].filter(x => x.startsWith(`${k}:`)).map(x => x.slice(k.length + 1));
    const chats = ids('chats').length, rest = on.size - chats;
    return (
      <div {...stylex.props(s.root)}>
        <div {...stylex.props(s.scroll)}>{groups.map(g => <GroupBox key={g.key} g={g} on={on} set={setOn} />)}</div>
        {!!st.bad && line(pickf('읽지 못한 대화 파일 {n}개는 뺐어요', '{n} chat files could not be read and are left out', { n: st.bad }))}
        {line(pick('원본은 바뀌지 않아요. 로그인, API 키, 훅, 권한 설정은 가져오지 않아요', 'The originals do not change. Sign-ins, API keys, hooks and permission settings are not imported'))}
        {problem}
        <div {...stylex.props(s.foot)}>
          <span {...stylex.props(s.muted, s.footText)}>{pickf('대화 {n}개 · 설정 {m}개', '{n} chats · {m} settings', { n: chats, m: rest })}</span>
          <Button variant="primary" size="sm" label={pick('가져오기', 'Import')} isDisabled={!on.size || preview}
            onClick={() => void act('run', { chats: ids('chats'), instructions: ids('instructions'), skills: ids('skills'), projects: ids('projects'), mcp: ids('mcp'), model: ids('model')[0] ?? '' })} />
        </div>
      </div>
    );
  }

  return (
    <div {...stylex.props(s.root)}>
      {line(pick('이 컴퓨터의 Claude Code, Codex, Gemini CLI, Antigravity에서 대화와 설정을 찾아요. 찾은 뒤에 고를 수 있어요', 'Finds chats and settings of Claude Code, Codex, Gemini CLI and Antigravity on this computer. You choose what to bring'))}
      {st.phase === 'error' && <div {...stylex.props(s.error)}>{st.error}</div>}
      {problem}
      <div {...stylex.props(s.foot)}>
        <Button variant="primary" size="sm" label={st.phase === 'error' ? t('다시 시도') : pick('찾기', 'Find')} onClick={() => void act('scan')} />
      </div>
    </div>
  );
}
