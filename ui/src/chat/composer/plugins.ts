// Plugin rows for the @ menu and the @ highlight (B16-B20). Port of classic plRows (L1306-1310), acctLabel (L1303),
// mentionRe (L2444-2452) and the GitHub repo refresh in pickSlash (L2366). Plugin data is WP D's (usePlugins); it is read
// here by the fields the composer needs. The repo list refreshed at the moment of use is kept in this module.
import { createStore } from '../../state/store';
import * as ep from '../../api/endpoints';
import { pickf } from '../../i18n';

export interface PluginInfo {
  id: string;
  name: string;
  desc?: string;
  connected?: boolean;
  multi?: boolean;                       // several accounts (Google, Slack)
  google?: boolean;
  gh?: boolean;                          // GitHub: repos instead of accounts
  accounts?: string[];
  account?: string;
  repos?: Array<[string, string]>;
  logo?: boolean;                        // has its own icon (icons/<id>.svg), for plugins only this install has
}

// One row of the @ menu. Rows with `sub` belong to a plugin's account or repo list. `kids` rows open that list.
export interface MentionRow extends PluginInfo {
  sub?: boolean;
  kids?: boolean;
  allDesc?: string;
  repo?: string;
}

// Repo lists refreshed when "@GitHub/" is picked (classic L2366-2373). Overrides the plugin list until the next refresh.
export const repoOverlay = createStore<{ repos: Record<string, Array<[string, string]>> }>({ repos: {} });

export const LOGO_IDS = ['notion', 'slack', 'google', 'github', 'bland', 'home', 'x', 'reddit', 'instagram', 'facebook', 'linkedin'];

// "name@gmail.com" -> "name"; "name@acme.com" -> "acme".
export function acctLabel(email: string): string {
  const [u, d = ''] = email.split('@');
  return d === 'gmail.com' ? u : d.split('.')[0];
}

export function mentionRows(list: PluginInfo[], repos: Record<string, Array<[string, string]>>): MentionRow[] {
  return list.flatMap((raw): MentionRow[] => {
    const p: PluginInfo = repos[raw.id] ? { ...raw, repos: repos[raw.id] } : raw;
    if (p.multi && p.accounts?.length) {
      const n = p.accounts.length;
      return [
        { ...p, kids: true, allDesc: pickf('연결된 계정 {n}개 모두', n > 1 ? 'All {n} accounts' : 'All {n} account', { n }) },
        ...p.accounts.map(a => ({
          ...p,
          name: `${p.name}/${p.google ? acctLabel(a) : a.split(' · ')[0].replace(/\s+/g, '')}`,
          desc: a,
          account: a,
          sub: true,
        })),
      ];
    }
    if (p.gh && p.repos?.length) {
      return [
        { ...p, kids: true },
        ...p.repos.map(([r, v]) => ({ ...p, name: `${p.name}/${r}`, desc: v, repo: r, sub: true })),
      ];
    }
    return [p];
  });
}

// The @ menu's filter (classic updateSlash, L2322-2347). `typed` is the text after "@".
export function filterMentions(rows: MentionRow[], typed: string): MentionRow[] {
  const tl = typed.toLowerCase();
  const sub = tl.includes('/');   // "@Slack/" picked: only that plugin's accounts and repos
  return rows
    .filter(p => {
      if (p.sub) return (sub && p.name.toLowerCase().startsWith(tl)) || (!sub && tl.length > 1 && (p.repo || p.account || '').toLowerCase().includes(tl));
      if (sub) return !!p.allDesc && tl === `${p.name.toLowerCase()}/`;
      return p.id.startsWith(tl) || p.name.toLowerCase().startsWith(tl);
    })
    .map(p => (sub && p.allDesc ? { ...p, desc: p.allDesc } : p));
}

// Regex that finds "@Name" in the text, longest names first (classic mentionRe, L2444).
export function mentionRegex(rows: MentionRow[]): RegExp | null {
  if (!rows.length) return null;
  const names = rows.map(r => r.name).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(^|\\s)(@(?:${names.join('|')}))(?=\\s|$|[.,!?])`, 'gi');
}

// Applies a pick to the text (classic pickSlash, L2356-2380). Returns the new text, the caret, and whether the
// row opened its list (the text then ends in "/" and the menu stays open).
export function applyMentionPick(value: string, caret: number, row: MentionRow): { text: string; caret: number; more: boolean } {
  const start = value.slice(0, caret).lastIndexOf('@');
  const more = !!row.kids && !!row.connected && !value.slice(start + 1, caret).includes('/');
  const text = `${value.slice(0, start)}@${row.name}${more ? '/' : ' '}${value.slice(caret)}`;
  return { text, caret: start + row.name.length + 2, more };
}

// Repo list of GitHub, fetched when "@GitHub/" is picked (B19). Failure keeps the old list.
export async function refreshGithubRepos(): Promise<void> {
  try {
    const d = await ep.pluginDetail('github') as { items?: Array<{ name: string; note: string }> };
    repoOverlay.set(s => ({ repos: { ...s.repos, github: (d.items ?? []).map(i => [i.name, i.note] as [string, string]) } }));
  } catch { /* keep the list we have */ }
}

