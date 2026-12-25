// Left column (classic L596-611 markup, renderList L1026-1072, chatMenu, rename, delete L1134-1158, sidebar state
// L2505-2515). Head with the collapse toggle, the action rows, the dated list with the ⋯ menu, and the account foot.
// The list refreshes on connect and when the live channel says so (state/live.ts); it never polls.
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { ChatListItem, ChatMessage } from '../api/types';
import { createStore } from '../state/store';
import { chats, chatOf, pendingApprovals, renameChat, deleteChat, newChatId } from '../state/chats';
import { navigate, routes } from '../state/route';
import { ui, toggleSide, closeSideIfNarrow, NARROW_MAX } from '../state/ui';
import { startWarRoom, startCouncil, startCoding } from '../chat/WarRoom';
import { lastRoom, type RoomKind } from '../chat/rooms';
import { pick as say, t } from '../i18n';
import { Icon } from '../components/Icon';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Badge } from '@astryxdesign/core/Badge';
import { Spinner } from '@astryxdesign/core/Spinner';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Menu, type MenuEntry } from '../components/Menu';
import { showToast } from '../components/Toast';
import { BRAND } from '../config';
import { settings } from '../state/settings';
import { NocaButton } from './NocaButton';
import { Me } from './Me';
import { sidebarGroups, type GroupKey, type SideGroup } from './chatOrder';
import { seen, markRead, markUnread, adopt, isUnread } from './unread';
import { patchChat as patchChatApi } from '../api/endpoints';
import { refreshList } from '../state/chats';
import { keyLabel, LANG } from '../config';
import { accent } from '../theme/accent';
import { update } from '../state/update';
import { sideColor, sideStyle } from '../theme/sidebarColor';
import { openSearch, SearchModal } from './Search';
import { UsagePopover } from './Usage';
import { BrandMark } from '../components/BrandMark';

// ---- sidebar state: collapsed groups and the row being renamed ----
const SIDE_KEY = 'rise-side';
const FOLD_KEY = 'rise-folded';
const WIDE = () => window.innerWidth > NARROW_MAX;

function readStore(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }   // private window: no storage
}
function writeStore(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* no storage */ }
}
function readFolded(): GroupKey[] {
  try {
    const v = JSON.parse(readStore(FOLD_KEY) || '[]');
    return Array.isArray(v) ? (v as GroupKey[]) : [];
  } catch {
    return [];
  }
}

const sideUi = createStore<{ renaming: string | null; folded: GroupKey[] }>({ renaming: null, folded: readFolded() });

function toggleFold(g: GroupKey): void {
  const folded = sideUi.get().folded;
  const next = folded.includes(g) ? folded.filter(x => x !== g) : [...folded, g];
  writeStore(FOLD_KEY, JSON.stringify(next));
  sideUi.set({ folded: next });
}

// Wide screens remember the open or closed sidebar (classic side(), L2505-2508). Narrow screens start closed and
// overlay the page; the width is not remembered there. Crossing the 640 px line re-applies the remembered state.
ui.set({ sideOpen: WIDE() && readStore(SIDE_KEY) !== '0' });
ui.subscribe(() => {
  if (WIDE()) writeStore(SIDE_KEY, ui.get().sideOpen ? '1' : '0');
});
let wasWide = WIDE();
window.addEventListener('resize', () => {
  if (WIDE() === wasWide) return;
  wasWide = WIDE();
  ui.set({ sideOpen: wasWide && readStore(SIDE_KEY) !== '0' });
});

// ---- actions ----
function pick(id: string): void {
  navigate(`c/${id}`);
  closeSideIfNarrow();
}

function newChat(): void {
  navigate(`c/${newChatId()}`);
  closeSideIfNarrow();
}

// Classic chatMenu delete (L1134-1139): the chat goes to the archive, where it can be restored or deleted for good.
async function archiveChat(id: string): Promise<void> {
  try {
    await deleteChat(id);
  } catch (e) {
    showToast(e instanceof Error ? e.message : String(e));
    return;
  }
  showToast(t('아카이브로 보냄'));
  if (id === chats.get().current) navigate(`c/${newChatId()}`);
}

// Pin (Codex "Pin chat"): the chat moves to the Pinned group at the top.
async function togglePin(item: ChatListItem): Promise<void> {
  try { await patchChatApi(item.id, { pinned: !item.pinned }); } catch (e) { showToast(e instanceof Error ? e.message : String(e)); return; }
  void refreshList();
}

// Codex "Copy as Markdown": the whole chat, each message under its speaker.
async function copyMarkdown(id: string, title: string): Promise<void> {
  try {
    const d = await (await import('../api/endpoints')).getChat(id);
    const who = (m: { role: string; name?: string }) => (m.role === 'user' ? t('나') : m.name || (m.role === 'assistant' ? t('비서') : m.role));
    const md = [`# ${title}`, ...d.messages.filter(m => m.role !== 'note' && !(m.role === 'user' && (m as { auto?: boolean }).auto))
      .map(m => `**${who(m as { role: string; name?: string })}**\n\n${m.content}`)].join('\n\n');
    await navigator.clipboard.writeText(md);
    showToast(t('복사됨'));
  } catch (e) { showToast(e instanceof Error ? e.message : String(e)); }
}

// ---- styles ----
// Astryx Button, IconButton and Collapsible draw the control look (ghost rows, hover, chevron); these styles only set the
// layout, the sizes and the classic type.
const styles = stylex.create({
  unreadText: { fontWeight: 600 },
  side: {
    // Dragged with SideGrip (panels/Grip.tsx). At 270 the longest row ("Scheduled tasks" in the display font) fits; narrower, all row
    // names shrink together. A card of its own, with the corners of the chat card beside it.
    width: { default: 'max(220px, min(var(--rise-side-w, 270px), calc(100vw - 384px)))', '@media (max-width: 640px)': 270 },
    flex: 'none',
    boxSizing: 'border-box',
    containerType: 'inline-size',
    marginLeft: { default: 8, '@media (max-width: 640px)': 0 },
    marginBlock: { default: 8, '@media (max-width: 640px)': 0 },
    borderRadius: { default: 12, '@media (max-width: 640px)': '0 12px 12px 0' },
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--color-background-body)',   // sideStyle sets it for the sidebar
    borderWidth: { default: 1, '@media (max-width: 640px)': 0 },
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',   // the edge of the chat card; a coloured sidebar takes its own colour
    zIndex: 30,
    minHeight: 0,
    lineHeight: 1.7,   // classic body line-height: a 14 px row is 40 px tall, a chat row 38 px
  },
  overlay: {
    '@media (max-width: 640px)': {
      position: 'fixed',
      top: 0,
      bottom: 0,
      left: 0,
      boxShadow: '0 8px 30px var(--rise-pop-ink), 0 0 0 1px var(--rise-pop-ring-ink)',
    },
  },
  hidden: { display: 'none' },
  top: { height: 56, display: 'flex', alignItems: 'center', gap: 4, paddingInline: '14px 8px', flex: 'none' },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    marginRight: 'auto',
    fontFamily: '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif',
    fontWeight: 700,
    letterSpacing: '.08em',
    fontSize: 16,      // classic .side .top .brand (the header brand is 17)
    minWidth: 0,
  },
  iconBtn: { width: 36, height: 36, flex: 'none' },
  // Button padding and margin are zeroed by Astryx's reset layer, so the spacing lives on the wrapper and on inner spans.
  rowsWrap: { paddingInline: 8, display: 'flex', flexDirection: 'column' },
  rowBtn: {
    display: 'flex',
    paddingRight: 0,
    justifyContent: 'flex-start',
    width: '100%',
    borderRadius: 12,
    fontSize: 14,
    textAlign: 'left',
    minWidth: 0,
  },
  rowBtnOn: { backgroundColor: 'var(--color-background-muted)' },
  // The mark of the open page: a short bar inside the rounded row.
  mark: { position: 'absolute', left: 6, top: 11, bottom: 11, width: 3, borderRadius: 2, pointerEvents: 'none', backgroundColor: 'var(--hl, var(--color-text-primary))' },
  rowWrap: { position: 'relative', display: 'flex', width: '100%', minWidth: 0 },
  plus: { position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', width: 28, height: 28, borderRadius: 8 },
  rowPlus: { paddingRight: 34 },
  rowInner: { position: 'relative', display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, paddingBlock: 8, paddingLeft: 4, paddingRight: 2 },
  rowLabel: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  list: { overflowY: 'auto', flex: 1, minHeight: 0, marginTop: 6, paddingBottom: 16, paddingInline: 8 },
  // Classic .side h4: margin 16px 10px 4px (the list adds its own 8 px).
  groupHead: { marginTop: 16, marginBottom: 4, paddingInline: 10 },
  groupTrigger: {
    fontSize: 12,
    fontWeight: 500,
    color: 'var(--color-text-secondary)',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  // Classic li .item: padding 7px 6px 7px 10px, gap 6 (38 px a row).
  row: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    paddingBlock: 7,
    paddingInline: 6,
    paddingLeft: 10,
    borderRadius: 12,
    fontSize: 14,
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  rowOn: { backgroundColor: 'var(--color-background-muted)' },
  main: {
    flex: 1,
    minWidth: 0,
    display: 'flex',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 6,
    fontSize: 14,
    textAlign: 'left',
  },
  groupIcon: { display: 'inline-flex', verticalAlign: '-1px', marginRight: 6 },
  moreRows: { width: '100%', height: 32, borderRadius: 12 },
  itemText: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  more: { width: 26, height: 26, flex: 'none' },
  // Classic li input.rename. The row supplies the padding (inputs are zeroed by the reset layer too).
  rename: {
    flex: 1,
    minWidth: 0,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 6,
    backgroundColor: 'var(--color-background-surface)',
    color: 'inherit',
    outline: 'none',
    fontSize: 14,
    fontFamily: 'inherit',
    height: 30,
  },
  foot: { flex: 'none', display: 'flex', alignItems: 'center', gap: 4, padding: 8, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  // Classic .side .foot button: radius 10 (not squared like the rows), padding 8px 10px.
  accountBox: { flex: 1, minWidth: 0 },
  account: {
    width: '100%',
    height: 44,        // the 28 px photo and its 8 px above and below: at the button's own 32 px they hung out of it
    paddingBlock: 0,
    display: 'flex',
    justifyContent: 'flex-start',
    borderRadius: 12,
    fontSize: 14,
    textAlign: 'left',
    minWidth: 0,
  },
  accountInner: { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, paddingBlock: 8, paddingLeft: 4, paddingRight: 10 },
  meName: { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 },
  // Classic label fonts: the action rows and group headings are set in RISE Porsche with the classic stack. Latin names
  // only get the 13 px and .05em of :lang(en) .side .row-btn when the UI is English.
  latin: { fontFamily: '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif' },
  rowSize: { fontSize: 'clamp(10px, calc(7cqw - 4.9px), 14px)' },   // 14 px at 270; the icon beside it keeps its size, so the text gives a little more
  latinEn: { fontSize: 'clamp(9px, calc(6.8cqw - 5.36px), 13px)', letterSpacing: '.05em' },   // 13 px at 270
  groupEn: { letterSpacing: '.05em' },   // classic :lang(en) .side h4
  gear: { display: 'flex', flex: 'none', marginLeft: 'auto', color: 'var(--color-text-secondary)', width: 18, height: 18 },
});

// Classic gear icon (sidebar foot, L608).
const GEAR =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>';

// ---- components ----
// Every row has the same letter size (owner rule, 2026-12-22): a label must fit 270 px as it is, so keep translations short.
// on: the page this row opens is showing. Classic .side .row-btn.on: the list tint and a 3 px orange bar on the left.
// Shortcuts are listed in Settings, not here: over a row they covered its name.
function ActionRow({ icon, label, on, onClick, plus }: { icon: string; label: string; on?: boolean; onClick: () => void; plus?: boolean }) {
  return (
    <div {...stylex.props(styles.rowWrap)} data-on={on || undefined}>
      <Button
        label={label}
        variant="ghost"
        xstyle={on ? [styles.rowBtn, styles.rowBtnOn] : styles.rowBtn}
        onClick={onClick}
      >
        <span {...stylex.props(styles.rowInner, plus && styles.rowPlus)}>
          <Icon name={icon} size={18} />
          <span {...stylex.props(styles.rowLabel, styles.latin, styles.rowSize, LANG === 'en' && styles.latinEn)}>{label}</span>
        </span>
      </Button>
      {/* Outside the button, which cuts off what lies in its own margin. */}
      {on && <span aria-hidden="true" {...stylex.props(styles.mark)} />}
    </div>
  );
}

// War Room, Council, Coding: the row goes back to the room you were in (chat/rooms.ts), the + starts a new one.
// States: no room yet: the row makes the first, no + · a room, but another page is open: the row returns to it, + · in the room: the row
// is marked, + · in a room where nothing was said yet: marked, no + (this is the new one).
function RoomRow({ icon, label, kind, start, route }: { icon: string; label: string; kind: RoomKind; start: () => Promise<void>; route: string }) {
  const last = chats.useStore(s => lastRoom(s, kind));
  const here = chats.useStore(s => chatOf(s, s.current).kind === kind && route === `c/${s.current}`);
  const blank = chats.useStore(s => { const c = chatOf(s, s.current); return !c.messages.length && !c.running; });
  const plus = here ? !blank : !!last;
  const add = say('새로 시작', 'Start a new one');
  return (
    <div {...stylex.props(styles.rowWrap)} data-room-row={kind}>
      <ActionRow icon={icon} label={label} on={here} plus={plus} onClick={() => { if (here) closeSideIfNarrow(); else if (last) pick(last); else void start(); }} />
      {plus && <IconButton label={`${add}: ${label}`} tooltip={add} variant="ghost" size="sm" xstyle={styles.plus} icon={<Icon name="plus" size={15} />} onClick={() => void start()} />}
    </div>
  );
}

function RenameInput({ id, title }: { id: string; title: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  // Enter or blur saves (an empty name is ignored), Esc cancels. Whichever comes first wins.
  const finish = (ok: boolean) => {
    if (done.current) return;
    done.current = true;
    const v = ref.current?.value.trim() ?? '';
    sideUi.set({ renaming: null });
    if (ok && v && v !== title) {
      renameChat(id, v).catch(e => showToast(e instanceof Error ? e.message : String(e)));
    }
  };
  // Kept as a native input: the inline rename needs the blur save and the focus and select on mount, which TextInput does not expose.
  return (
    <input
      ref={ref}
      defaultValue={title}
      aria-label={t('이름 바꾸기')}
      {...stylex.props(styles.rename)}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

function ChatRow({ item, on, onPick }: { item: ChatListItem; on: boolean; onPick: (id: string) => void }) {
  const cached = chats.useStore(s => s.cache[item.id]);
  const renaming = sideUi.useStore(s => s.renaming === item.id);
  const [hover, setHover] = useState(false);
  // A room this window holds is exact; otherwise the list's own fields (classic renderList L1034-1044).
  const running = cached ? cached.running : item.running;
  const pending = cached ? pendingApprovals(cached) : item.pending;
  const title = item.title || t('새 대화');

  const unread = seen.useStore(s => isUnread(s.map, item, chats.get().current));
  const menu: MenuEntry[] = [
    { label: item.pinned ? '고정 해제' : '고정', icon: 'pin', onSelect: () => void togglePin(item) },
    { label: '이름 바꾸기', icon: 'pen', onSelect: () => sideUi.set({ renaming: item.id }) },
    { label: 'Markdown으로 복사', icon: 'icon_copy', onSelect: () => void copyMarkdown(item.id, title) },
    ...(on ? [] : [{ label: '읽지 않음으로 표시', icon: 'dot', onSelect: () => markUnread(item.id) }]),
    { label: '삭제', icon: 'trash', danger: true, onSelect: () => void archiveChat(item.id) },
  ];

  return (
    <div
      {...stylex.props(styles.row, on && styles.rowOn)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {renaming ? (
        <RenameInput id={item.id} title={item.title} />
      ) : (
        <Button
          label={title}
          variant="ghost"
          className="rise-fit rise-row-fill"
          xstyle={styles.main}
          onClick={() => onPick(item.id)}
          aria-current={on ? 'true' : undefined}
        >
          <span {...stylex.props(styles.itemText, unread && styles.unreadText)}>{title}</span>
          {pending > 0 ? (
            <Badge label={t('승인')} variant="info" />
          ) : running ? (
            <Spinner size="sm" aria-label={t('답하는 중')} />
          ) : unread ? (
            <StatusDot variant="accent" label={t('읽지 않음')} />
          ) : null}
        </Button>
      )}
      {!renaming && (
        <Menu
          items={menu}
          renderTrigger={p => (
            <IconButton
              {...p}
              label={t('대화 메뉴')}
              icon={<Icon name="more" size={16} />}
              variant="ghost"
              size="sm"
              xstyle={hover || on ? styles.more : [styles.more, styles.hidden]}
            />
          )}
        />
      )}
    </div>
  );
}

export function Sidebar() {
  const list = chats.useStore(s => s.list);
  const current = chats.useStore(s => s.current);
  const first = chats.useStore(s => chatOf(s, s.current).messages[0] as ChatMessage | undefined);
  const route = routes.useStore(s => s.route);
  const page = route.split('/')[0];
  const sideOpen = ui.useStore(s => s.sideOpen);
  const newer = update.useStore(s => s.info?.state === 'available');
  const tint = sideColor.useStore(s => s.value);
  const hl = accent.useStore(s => s.value);
  const folded = sideUi.useStore(s => s.folded);
  const groups = sidebarGroups(list, current, first);
  // Unread dots: new rows start read; the open chat is read up to its latest answer.
  useEffect(() => {
    adopt(list);
    const cur = list.find(r => r.id === current);
    if (cur && !cur.running) markRead(current, cur.updated);
  }, [list, current]);
  const name = settings.useStore(s => s.data?.assistant) || BRAND;   // the assistant's name the user chose

  // The search modal and the usage popover are fixed overlays: they sit outside the aside so a closed sidebar
  // does not hide them.
  return (
    <>
    <aside {...stylex.props(styles.side, styles.overlay, !sideOpen && styles.hidden)} style={sideStyle(tint, hl)} aria-label={name} data-rise-side>
        <div {...stylex.props(styles.top)}>
          <div {...stylex.props(styles.brand)}>
            <BrandMark width={34} />
            {name}
          </div>
          <IconButton
            label={t('목록 닫기')}
            icon={<Icon name="sidebarClose" />}
            variant="ghost"
            tooltip={`${t('목록 닫기')} ${keyLabel('⌘B')}`}
            onClick={toggleSide}
            xstyle={styles.iconBtn}
          />
        </div>
        <div {...stylex.props(styles.rowsWrap)}>
          <RoomRow icon="newWar" label={t('War Room')} kind="war" start={startWarRoom} route={route} />
          <RoomRow icon="council" label={t('Council')} kind="council" start={startCouncil} route={route} />
          <RoomRow icon="code" label={t('코딩')} kind="code" start={() => startCoding()} route={route} />
          <ActionRow icon="newChat" label={t('새 대화')} onClick={newChat} />
          <ActionRow icon="search" label={t('채팅 검색')} onClick={openSearch} />
          <ActionRow icon="projects" label={t('프로젝트')} on={page === 'projects'} onClick={() => { navigate('projects'); closeSideIfNarrow(); }} />
          <ActionRow icon="plugins" label={t('플러그인')} on={page === 'plugins'} onClick={() => { navigate('plugins'); closeSideIfNarrow(); }} />
          <ActionRow icon="clock" label={t('예약된 작업')} on={page === 'tasks'} onClick={() => { navigate('tasks'); closeSideIfNarrow(); }} />
          <ActionRow icon="archive" label={t('아카이브')} on={page === 'archive'} onClick={() => { navigate('archive'); closeSideIfNarrow(); }} />
        </div>

        <div {...stylex.props(styles.list)}>
          {groups.map(g => (
            <GroupBlock key={g.key} group={g} folded={folded.includes(g.key) !== !!g.origin} current={current} route={route} onPick={pick} />
          ))}
        </div>

        <div {...stylex.props(styles.foot)}>
          <div {...stylex.props(styles.accountBox)}>
          <Button label={t('설정')} variant="ghost" xstyle={styles.account} onClick={() => { navigate(newer ? 'settings/about' : 'settings/general'); closeSideIfNarrow(); }}>
            <span {...stylex.props(styles.accountInner)}>
              <span {...stylex.props(styles.meName)}>
                <Me variant="row" />
              </span>
              {newer && <StatusDot variant="accent" label={t('새 버전 있음')} />}
              <span aria-hidden="true" {...stylex.props(styles.gear)} dangerouslySetInnerHTML={{ __html: GEAR }} />
            </span>
          </Button>
          </div>
          <NocaButton />
        </div>
    </aside>
      <SearchModal />
      <UsagePopover />
    </>
  );
}

// A group is an Astryx Collapsible: its own chevron and aria-expanded; the fold state is kept as before (rise-folded).
function GroupBlock({
  group, folded, current, route, onPick,
}: { group: SideGroup; folded: boolean; current: string; route: string; onPick: (id: string) => void }) {
  const [shown, setShown] = useState(10);   // imported folders hold hundreds of chats: ten, then thirty more at a time
  return (
    <Collapsible
      isOpen={!folded}
      onOpenChange={() => toggleFold(group.key)}
      xstyle={styles.groupHead}
      className="rise-fold-group"
      trigger={(
        <span {...stylex.props(styles.groupTrigger, styles.latin, LANG === 'en' && styles.groupEn)}>
          {group.origin && <span {...stylex.props(styles.groupIcon)}><Icon name={group.origin === 'codex' ? 'openai' : group.origin === 'antigravity' ? 'gemini' : group.origin} size={12} /></span>}
          {group.fixed ? t(group.label) : group.label}
        </span>
      )}
    >
      {!(group.origin && folded) && group.items.slice(0, group.origin ? shown : undefined).map(it => (
        <ChatRow key={it.id} item={it} on={it.id === current && route === `c/${it.id}`} onPick={onPick} />
      ))}
      {group.origin && !folded && group.items.length > shown && (
        <Button label={say('더 보기', 'Show more')} variant="ghost" size="sm" xstyle={styles.moreRows} onClick={() => setShown(shown + 30)} />
      )}
    </Collapsible>
  );
}
