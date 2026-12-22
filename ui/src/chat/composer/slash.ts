// The / menu (skills and commands, B11-B13) and the command actions (B12). Port of classic BUILTIN (L2310-2320),
// updateSlash (L2322-2355) and skillOf (L2432). Rows are data; the Composer draws them and handles the keys.
import { createStore } from '../../state/store';
import * as ep from '../../api/endpoints';
import { newChatId } from '../../state/chats';
import { navigate } from '../../state/route';
import { emitShell } from '../../bridge/bus';
import { nativePanel, nativeVoice } from '../../bridge/native';
import { isNativeApp, KO, LANG } from '../../config';
import { clearAttachments } from './attachments';
import { filterMentions, type MentionRow } from './plugins';
import { startCouncil, startWarRoom } from '../WarRoom';

// Mac and Windows apps (classic macApp, L2319-2322): the browser and terminal panels and dictation by command.
export const hasNativeCommands = isNativeApp;

export interface SkillRow { name: string; label?: string; description?: string; ko?: string; en?: string; notes?: Record<string, string> }
// The easy one-line note shown beside a skill name (brain/topg/skill_notes.json), in the screen language.
export const skillNote = (s: SkillRow): string => s.notes?.[LANG] || (KO ? s.ko : s.en) || s.label || '';
export const skillList = createStore<{ items: SkillRow[] }>({ items: [] });

// The skills list: loaded when the + or / menu opens (at the moment of use), and on connect.
export async function loadSkills(): Promise<void> {
  try {
    skillList.set({ items: (await ep.getSkills()) as unknown as SkillRow[] });
  } catch { /* keep the list we have */ }
}

// A leading "/skill" that is a loaded skill (classic skillOf, L2432). Returns the matched text or null.
// Tags drawn in the skill colour: every saved /skill and every @plugin, anywhere in the text (like Claude: a skill in the
// middle of a sentence counts too). Group 1 is the space before the tag, group 2 the tag itself.
export function tagRegex(skills: SkillRow[], mentionNames: string[]): RegExp | null {
  const esc = (n: string) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = [
    ...(skills.length ? [`/(?:${skills.map(s => s.name).sort((a, b) => b.length - a.length).map(esc).join('|')})`] : []),
    ...(mentionNames.length ? [`@(?:${[...mentionNames].sort((a, b) => b.length - a.length).map(esc).join('|')})`] : []),
  ];
  return parts.length ? new RegExp(`(^|\\s)((?:${parts.join('|')}))(?=\\s|$|[.,!?])`, 'gi') : null;
}

export interface Command { name: string; label: string; run: () => void }

export function commands(): Command[] {
  return [
    { name: 'new', label: '새 대화', run: newChatRoom },
    { name: 'search', label: '채팅 검색', run: () => emitShell('riseKey', 'search') },
    { name: 'war', label: 'War Room', run: () => void startWarRoom() },
    { name: 'council', label: 'Council', run: () => void startCouncil() },
    { name: 'plugins', label: '플러그인', run: () => navigate('plugins') },
    ...(hasNativeCommands ? [
      { name: 'browser', label: '브라우저 열기', run: () => nativePanel('browser') },
      { name: 'terminal', label: '터미널 열기', run: () => nativePanel('terminal') },
      { name: 'voice', label: '받아쓰기', run: () => nativeVoice('start') },
    ] : []),
  ];
}

// "New chat" from the menu: same as the sidebar button (state/chats.ts newChatId, state/route.ts navigate).
export function newChatRoom(): void {
  clearAttachments();
  navigate(`c/${newChatId()}`);
}

export interface SlashRow {
  key: string;
  kind: 'skill' | 'command' | 'plugin';
  name: string;          // "/name" for skills and commands, the @ name for plugins
  label: string;         // Korean source for commands (t() applies), a label or description otherwise
  connected?: boolean;   // plugins: not connected shows "연결 필요"
  plugin?: MentionRow;
  run?: () => void;
}
export interface SlashGroup { title: string; rows: SlashRow[] }

// The menu for the text before the caret, or null when no menu applies (classic updateSlash).
export function slashGroups(
  text: string,
  caret: number,
  skills: SkillRow[],
  mentions: MentionRow[],
  cmds: Command[],
): SlashGroup[] {
  const at = text.slice(0, caret).match(/(?:^|\s)@([^\s@]*)$/);
  if (at) {
    const rows = filterMentions(mentions, at[1]).map((p): SlashRow => ({
      key: `p:${p.id}:${p.name}`, kind: 'plugin', name: p.name, label: p.desc ?? '', connected: p.connected, plugin: p,
    }));
    return rows.length ? [{ title: 'Plugins', rows }] : [];
  }
  // "/" at the start or after a space, up to the caret: the skill menu opens mid-sentence too. Commands only at the start.
  const m = text.slice(0, caret).match(/(?:^|\s)\/([^\s/]*)$/);
  if (!m) return [];
  const atStart = /^\/[^\s/]*$/.test(text.slice(0, caret));
  const typed = m[1].toLowerCase();
  const hit = (name: string, label: string) => name.startsWith(typed) || label.includes(typed);
  const sk: SlashRow[] = skills
    .filter(s => hit(s.name, `${s.label || ''} ${skillNote(s)}`.toLowerCase()))
    .map(s => ({ key: `s:${s.name}`, kind: 'skill', name: `/${s.name}`, label: skillNote(s) }));
  const cm: SlashRow[] = cmds
    .filter(c => atStart && hit(c.name, c.label))
    .map(c => ({ key: `c:${c.name}`, kind: 'command', name: `/${c.name}`, label: c.label, run: c.run }));
  return [
    ...(sk.length ? [{ title: 'Skills', rows: sk }] : []),
    ...(cm.length ? [{ title: 'Commands', rows: cm }] : []),
  ];
}

