// War Room (classic L1184-1299: newWar, patchChat, memberChip, agentMenu, drawMembers, warSettings; renderChat war branch
// L1012-1020; apply speaker/spoke/note L922-938). Exports for the other packages:
//   WarRoomRow({ row })          the speaker and hand-over rows of the live turn. A's event switch (ChatView TurnRowView) renders it.
//   WarMembers()                 member chips and "+ Call agent" under the composer. B's dock renders it; it shows only in a War Room.
//   WarRoomSub()                 the sub-line under the War Room title. A's empty state renders it.
//   warPlaceholder()             {full, short} input placeholder in a War Room (B's composer uses it).
//   startWarRoom()               creates a room and opens it. The sidebar row and the "/war" command call it.
//   patchWarRoom(body)           PATCH the open room (agents, full, title) and keep the answer.
//   warDialog                    open state of the War Room settings dialog (WarRoomPage.tsx draws it).
import * as stylex from '@stylexjs/stylex';
import type { ReactNode } from 'react';
import { Menu, type MenuEntry } from '../components/Menu';
import { Icon } from '../components/Icon';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { showToast } from '../components/Toast';
import { chats, chatOf } from '../state/chats';
import { createStore } from '../state/store';
import { navigate } from '../state/route';
import { closeSideIfNarrow } from '../state/ui';
import { refreshChats } from '../state/resources';
import * as ep from '../api/endpoints';
import type { WarAgent } from '../api/types';
import { KO, pick, t } from '../i18n';
import { Avatar, Who } from './parts';
import type { TurnRow } from './turns';
import { setConversationModel, useModelCatalog, type Conversation } from './composer/conversation';
import { modelTree } from './composer/Chips';
import {
  brainOn, brandOf, defaultEffort, effortName, effortsOf, modelGroups, modelName, type Brand, type ModelCatalog,
} from './composer/models';

export const COUNCIL_MAX = 8;   // council.py MAX

export const warDialog = createStore<{ open: boolean }>({ open: false });

const BRAND_TITLE: Record<Brand, string> = { claude: 'Claude', gpt: 'GPT · Codex', gemini: 'Gemini · Antigravity' };

const s = stylex.create({
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, minWidth: 0 },
  oneLine: { flexWrap: 'nowrap', flex: 'none', '@media (max-width: 640px)': { flexWrap: 'wrap', flex: '1 1 100%' } },
  noShrink: { flexShrink: 0, maxWidth: 'none' },
  lead: { backgroundColor: 'transparent', color: 'inherit', cursor: 'pointer', height: 30, ':hover': { backgroundColor: 'var(--color-background-muted)' } },   // the row scales as a whole instead of cutting a name   // coding chat: its own row under the chips, scaled to fit one line (Composer useZoomFit)
  edit: { paddingBlock: 0, paddingInline: 0, paddingRight: 4, gap: 0, height: 30 },
  editBtn: { height: 28, minWidth: 0, flex: '0 1 auto', borderRadius: 8 },
  leadInner: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 },
  member: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minWidth: 0,
    paddingBlock: 3,
    paddingInline: 8,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 8,
    fontSize: 13,
    boxSizing: 'border-box',
  },
  // classic .member > span (L32): the display font for the name
  memberName: { fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 },
  memberEffort: { color: 'var(--color-text-secondary)', marginLeft: 4 },
  memberX: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    padding: 0,
    borderWidth: 0,
    borderRadius: 8,
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)',
    cursor: 'pointer',
    flex: 'none',
    ':hover': { color: 'var(--color-text-primary)', backgroundColor: 'var(--color-background-muted)' },
  },
  // Classic `.add-agent` (L1xx): dashed line, 15 px radius (3 px in the Porsche block). The label is a span: see permText.
  add: {
    height: 30,
    borderWidth: 1, borderStyle: 'dashed', borderColor: 'var(--color-border)',
    borderRadius: 8,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    flex: 'none',
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  addText: {
    display: 'block',
    paddingInline: 12,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif',
    fontSize: 12,
    fontWeight: 500,
    letterSpacing: 'normal',
    textTransform: 'none',
    color: 'var(--color-text-secondary)',
  },
  addTextKo: { fontSize: 13 },   // Hangul at 12 looked smaller than the English names beside it
  sub: { color: 'var(--color-text-secondary)', fontSize: 14 },
});

// Speaker line: who speaks next, with the summary labelled (classic apply `speaker`, L930-933). The waiting line is A's.
export function WarRoomRow({ row }: { row: Extract<TurnRow, { kind: 'speaker' | 'spoke' }> }): ReactNode {
  if (row.kind === 'spoke') return null;
  return <Who provider={row.provider} name={row.name} sub={row.provider === 'rise' ? t('정리') : undefined} />;
}

// Sub-line under the War Room title (classic renderChat, L1013-1016). The name is the agent's name.
export function WarRoomSub({ name }: { name: string }): ReactNode {
  const text = t('여러 에이전트가 토론하고, 결론은 {name}{josa} 정리해요');
  return <div {...stylex.props(s.sub)}>{text.split('{name}').join(name).split('{josa}').join(josaOf(name))}</div>;
}

// Korean subject particle (classic josa, L1517), or nothing in English.
export function josaOf(word: string): string {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가';
}

// Placeholder of the input in a War Room (classic renderChat, L1017-1019).
export function warPlaceholder(): { full: string; short: string } {
  return { full: t('목표 입력  ·  에이전트 토론'), short: t('목표 입력') };
}

// Creates a War Room on the brain (classic newWar, L1187-1194): the brain adds the default members.
export async function startWarRoom(): Promise<void> {
  const id = crypto.randomUUID();
  let d: Awaited<ReturnType<typeof ep.createWarRoom>>;
  try {
    d = await ep.createWarRoom(id);
  } catch {
    showToast(t('War Room 만들기 실패'));
    return;
  }
  chats.set(st => ({
    cache: {
      ...st.cache,
      [id]: {
        messages: [], events: [], running: false, voice: false, kind: 'war',
        agents: d.agents, full: d.full, model: d.model, effort: d.effort, loaded: true,
      },
    },
  }));
  void refreshChats();
  navigate(`c/${id}`);
  closeSideIfNarrow();
}

// A Council: every member answers the same question at the same time, then the assistant sums up (council.py).
export async function startCouncil(): Promise<void> {
  const id = crypto.randomUUID();
  let d: Awaited<ReturnType<typeof ep.createCouncil>>;
  try {
    d = await ep.createCouncil(id);
  } catch {
    showToast(pick('Council 만들기 실패', "Couldn't create the Council"));
    return;
  }
  chats.set(st => ({
    cache: {
      ...st.cache,
      [id]: { messages: [], events: [], running: false, voice: false, kind: 'council', agents: d.agents, full: false, model: d.model, effort: d.effort, loaded: true },
    },
  }));
  navigate(`c/${id}`);
  closeSideIfNarrow();
}

// A coding chat (sidebar 코딩): the main assistant codes alone until agents are called under the input; then the
// assistant restates the request and the agents work on it in turn (chats.py war_turn, kind "code").
export async function startCoding(project = ''): Promise<void> {
  const id = crypto.randomUUID();
  let d: Awaited<ReturnType<typeof ep.createCodeChat>>;
  try {
    d = await ep.createCodeChat(id);
    if (project) d = await ep.patchChat(id, { project });
  } catch {
    showToast(t('오류'));
    return;
  }
  chats.set(st => ({
    cache: {
      ...st.cache,
      [id]: {
        messages: [], events: [], running: false, voice: false, kind: 'code', agents: d.agents, full: d.full,
        model: d.model, effort: d.effort, loaded: true, project: d.project ?? '', projectName: d.projectName ?? '',
      },
    },
  }));
  void refreshChats();
  navigate(`c/${id}`);
  closeSideIfNarrow();
}

// Title of a room from the sidebar list (the dialog's name field starts with it).
export function useWarTitle(id: string): string {
  return chats.useStore(st => st.list.find(r => r.id === id)?.title ?? '') || 'War Room';
}

// PATCH the open room (classic patchChat, L1195-1211). Failures show a toast; the room keeps its last good answer.
// One PATCH at a time: a body built from the member list (a function) is made only when the PATCH before it has
// answered, so two members added quickly both stay (the second used to be built from the list before the first).
type WarPatch = { agents?: unknown[]; full?: boolean; title?: string };
let warQueue: Promise<void> = Promise.resolve();
export function patchWarRoom(body: WarPatch | (() => WarPatch)): Promise<void> {
  const id = chats.get().current;
  const run = () => (id === chats.get().current ? sendWarPatch(id, typeof body === 'function' ? body() : body) : Promise.resolve());
  return (warQueue = warQueue.then(run, run));
}

async function sendWarPatch(id: string, body: WarPatch): Promise<void> {
  try {
    const d = await ep.patchChat(id, body);
    chats.set(st => ({
      cache: { ...st.cache, [id]: { ...chatOf(st, id), agents: d.agents, full: d.full, model: d.model, effort: d.effort } },
    }));
    if (body.title) void refreshChats();
  } catch (err) {
    showToast(t('변경 실패: ') + (err as Error).message);
  }
}

function currentAgents(): WarAgent[] {
  return chatOf(chats.get(), chats.get().current).agents;
}
const asIds = (list: WarAgent[]) => list.map(a => ({ id: a.id }));

function addMember(model: string, effort: string, name: string): void {
  void patchWarRoom(() => ({ agents: [...asIds(currentAgents()), { model, effort, name }] }));
}

function removeMember(id: string): void {
  void patchWarRoom(() => ({ agents: asIds(currentAgents().filter(a => a.id !== id)) }));
}

// Icon of a company in the call menu (the same marks as the member avatars).
const BRAND_ICON: Record<Brand, string> = { claude: 'claude', gpt: 'openai', gemini: 'gemini' };

// "+ Call agent" menu under a "에이전트 부르기" heading: company, then model, then thinking depth (classic agentMenu,
// L1212-1214, with modelTree).
export function callAgentMenu(cat: ModelCatalog): MenuEntry[] {
  return [{
    title: t('에이전트 부르기'),
    items: modelGroups(cat).map(g => ({
      label: BRAND_TITLE[g.brand],
      icon: BRAND_ICON[g.brand],
      items: g.models.map(model => {
        const efforts = effortsOf(cat, model);
        const def = defaultEffort(cat, model);
        const name = modelName(cat, model);
        if (!efforts.length) return { label: name, onSelect: () => addMember(model, def, name) };
        return {
          label: name,
          items: efforts.map(e => ({
            label: effortName(model, e),
            hint: e === def ? '기본' : undefined,
            onSelect: () => addMember(model, e, name),
          })),
        };
      }),
    })),
  }];
}

function MemberChip({ a, cat, fixed }: { a: WarAgent; cat: ModelCatalog; fixed?: boolean }) {
  const effort = effortName(a.model, a.effort || defaultEffort(cat, a.model));
  return (
    <span {...stylex.props(s.member, fixed && s.noShrink)}>
      <Avatar provider={a.provider || brandOf(a.model)} />
      <span {...stylex.props(s.memberName)}>
        {a.name}
        {effort && <small {...stylex.props(s.memberEffort)}>{effort}</small>}
      </span>
      <IconButton
        label={`${a.name} ${t('빼기')}`}
        tooltip={t('빼기')}
        variant="ghost"
        size="sm"
        onClick={() => removeMember(a.id)}
        xstyle={s.memberX}
        icon={<Icon name="icon_x" size={12} />}
      />
    </span>
  );
}

// Council member: the chip opens the model and depth menu, so a member can be changed after it was called.
function CouncilChip({ a, cat, only }: { a: WarAgent; cat: ModelCatalog; only: boolean }) {
  const brand = brandOf(a.model);
  const effort = brand === 'gemini' ? '' : a.effort || defaultEffort(cat, a.model);   // Gemini: the depth is in the model name
  const change = (model: string, k: string) => void patchWarRoom(() => ({
    agents: currentAgents().map(x => (x.id === a.id ? { id: x.id, model, effort: k, name: modelName(cat, model) } : { id: x.id })),
  }));
  return (
    <span {...stylex.props(s.member, s.edit)}>
      <Menu
        items={modelTree(cat, a.model, effort, change)}
        placement="above"
        renderTrigger={p => (
          <Button {...p} label={`${a.name} · ${t('모델 · 생각 깊이')}`} variant="ghost" size="sm" className="rise-fit" xstyle={s.editBtn}>
            <span {...stylex.props(s.leadInner)}>
              <Avatar provider={brand} />
              <span {...stylex.props(s.memberName)}>
                {a.name.replace(/^Claude /, '')}   {/* the mark says Claude; eight chips fit in fewer rows */}
                {effort && <small {...stylex.props(s.memberEffort)}>{effortName(a.model, effort)}</small>}
              </span>
              <span aria-hidden="true" {...stylex.props(s.memberEffort)}>▾</span>
            </span>
          </Button>
        )}
      />
      {!only && (
        <IconButton
          label={`${a.name} ${t('빼기')}`}
          tooltip={t('빼기')}
          variant="ghost"
          size="sm"
          onClick={() => removeMember(a.id)}
          xstyle={s.memberX}
          icon={<Icon name="icon_x" size={12} />}
        />
      )}
    </span>
  );
}

// Members and "+ Call agent" (classic renderBar war branch, L1225-1229 and drawMembers, L1278-1284). Renders nothing outside a War Room.
// Coding chat: the main agent leads the member row as a chip like the others (click: model and depth; no ×).
function LeadChip({ conv, cat }: { conv: Conversation; cat: ModelCatalog }) {
  const effort = conv.effort ? effortName(conv.model, conv.effort) : '';
  return (
    <Menu
      items={modelTree(cat, conv.model, conv.effort, (m, k) => void setConversationModel(conv.id, m, k))}
      placement="above"
      renderTrigger={p => (
        <Button {...p} label={t('모델 · 생각 깊이')} variant="ghost" size="sm" xstyle={[s.member, s.noShrink, s.lead]}>
          {/* One inline row: Astryx's Button puts its children in a block box, which stacked the avatar over the name. */}
          <span {...stylex.props(s.leadInner)}>
            <Avatar provider={brandOf(conv.model)} />
            <span {...stylex.props(s.memberName)}>
              {modelName(cat, conv.model)}
              {effort && <small {...stylex.props(s.memberEffort)}>{effort}</small>}
            </span>
            <span aria-hidden="true" {...stylex.props(s.memberEffort)}>▾</span>
          </span>
        </Button>
      )}
    />
  );
}

export function WarMembers({ conv }: { conv?: Conversation } = {}) {
  const id = chats.useStore(st => st.current);
  const kind = chats.useStore(st => chatOf(st, st.current).kind);
  const agents = chats.useStore(st => chatOf(st, st.current).agents);
  const cat = useModelCatalog();
  if (kind !== 'war' && kind !== 'code' && kind !== 'council') return null;
  const shown = agents.filter(a => brainOn(cat, a.provider || brandOf(a.model)));
  return (
    <div {...stylex.props(s.row, kind === 'code' && s.oneLine)} data-room={id} data-zoom-skip>
      {kind === 'code' && conv && <LeadChip conv={conv} cat={cat} />}
      {shown.map(a => (kind === 'council'
        ? <CouncilChip key={a.id} a={a} cat={cat} only={shown.length === 1} />
        : <MemberChip key={a.id} a={a} cat={cat} fixed={kind === 'code'} />))}
      {!(kind === 'council' && agents.length >= COUNCIL_MAX) && <Menu
        items={callAgentMenu(cat)}
        renderTrigger={p => (
          <Button {...p} label={t('에이전트 부르기')} variant="ghost" size="sm" xstyle={s.add}>
            <span {...stylex.props(s.addText, KO && s.addTextKo)}>+ {t('에이전트 부르기')}</span>
          </Button>
        )}
      />}
    </div>
  );
}
