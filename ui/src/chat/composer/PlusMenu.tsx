// The + button (B4-B5): add photos and files, Plugins, and the Skills submenu. Opening it loads the skills (moment of use).
// Port of classic attach.onclick (L2293-2300).
import { Menu, type MenuEntry } from '../../components/Menu';
import { navigate } from '../../state/route';
import { t } from '../../i18n';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Glyph, PLUS_SVG } from './glyphs';
import { loadSkills, skillList, skillNote } from './slash';
import { styles } from './styles';
import { usePlugins } from '../../state/resources';
import { connectPlugin } from '../../pages/plugins/flow';
import { input, setInputText, placeCaret, focusInput } from './input';
import type { PluginInfo } from '../../pages/plugins/types';

export function PlusMenu({ onFiles, onSkill }: { onFiles: () => void; onSkill: (name: string) => void }) {
  const skills = skillList.useStore(s => s.items);
  const plugins = (usePlugins().data as PluginInfo[]) ?? [];
  // Plugins without leaving the chat (Codex and Grok Bot): a connected one goes into the message as @Name, one that is not
  // connected starts its sign-in right here; the full list stays one row away.
  const mention = (name: string) => {
    const cur = input.get().text;
    const next = `${cur}${cur && !cur.endsWith(' ') ? ' ' : ''}@${name} `;
    setInputText(next);
    placeCaret(next.length);
    focusInput();
  };
  const pluginRows: MenuEntry[] = [
    ...plugins.map(p => ({ label: p.name, hint: p.connected ? undefined : t('연결'),
                           onSelect: () => (p.connected ? mention(p.name) : void connectPlugin(p.id, p.name)) })),
    'divider' as const,
    { label: '플러그인 관리', icon: 'plug', onSelect: () => navigate('plugins') },
  ];
  const items: MenuEntry[] = [
    { label: '사진 및 파일 추가', icon: 'clip', onSelect: onFiles },
    { label: '플러그인', icon: 'plug', items: pluginRows },
    // Classic L2302: a titled section of rows, not a submenu.
    ...(skills.length ? ['divider' as const, {
      title: 'Skills',
      items: skills.map(s => ({ label: `/${s.name}`, icon: 'spark', hint: skillNote(s), onSelect: () => onSkill(s.name) })),
    }] : []),
  ];
  return (
    <Menu
      items={items}
      placement="above"
      onOpenChange={open => { if (open) void loadSkills(); }}
      renderTrigger={p => (
        <IconButton {...p} label={t('파일 추가 및 기타')} tooltip={t('파일 추가 및 기타')} variant="ghost" size="sm" xstyle={styles.round} icon={<Glyph markup={PLUS_SVG} />} />
      )}
    />
  );
}
