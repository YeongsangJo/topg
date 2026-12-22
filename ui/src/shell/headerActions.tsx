// Extra header buttons (PARITY S2), in classic order between the brand and New chat (classic L616-641).
// Each button is a registry entry. Its owner fills it in from their own module, with one call at load or on use:
//   registerHeaderAction('panelFiles', { run: () => openFilesPanel() })            // WP G
//   registerHeaderAction('panelVM', { visible: true, run: openComputer })          // WP G, after /api/vm says available
//   registerHeaderAction('warSettings', { visible: isWarRoom, run: openWarSettings }) // WP F, follows the open room
//   registerHeaderAction('usage', { run: toggleUsage })                            // WP C
//   registerHeaderAction('obsidian', { run: () => nativeOpenObsidian(vaultPath) }) // WP E
//   registerHeaderAction('brief', { run: () => void sendText('/brief') })         // WP B composer API
// Until an owner registers, the button shows and does nothing (labels and visibility are final here).
import * as stylex from '@stylexjs/stylex';
import { createStore } from '../state/store';
import { Icon } from '../components/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { sendText } from '../state/chats';
import { t } from '../i18n';
import { isNativeApp } from '../config';
import { keyLabel } from '../config';

export type HeaderActionId = 'work' | 'obsidian' | 'panelBrowser' | 'panelTerminal' | 'panelFiles' | 'panelVM' | 'warSettings' | 'usage' | 'brief';

export interface HeaderActionState {
  visible: boolean;   // the visibility rule: hidden buttons are not drawn
  label: string;      // Korean source string (t() applies)
  icon: string;       // <Icon> name
  pressed?: boolean;  // a toggle that is on (panel open)
  run: () => void;
}

// Mac and Windows apps (classic macApp, L2389): the shell's own browser and terminal panels (the Windows app has them too, Panel.cs).
const hasNativePanels = isNativeApp;
const noop = () => undefined;

// Classic order. Keep one line per button.
export const HEADER_ORDER: readonly HeaderActionId[] = ['work', 'obsidian', 'panelBrowser', 'panelTerminal', 'panelFiles', 'panelVM', 'warSettings', 'usage', 'brief'];

const defaults: Record<HeaderActionId, HeaderActionState> = {
  work: { visible: false, label: '작업', icon: 'icon_diff', run: noop },   // coding chats only (panels/usePanels.tsx)
  obsidian: { visible: true, label: 'Obsidian에서 기억 열기', icon: 'obsidian', run: noop },
  panelBrowser: { visible: hasNativePanels, label: '브라우저', icon: 'panelBrowser', run: noop },
  panelTerminal: { visible: hasNativePanels, label: '터미널', icon: 'panelTerminal', run: noop },
  panelFiles: { visible: true, label: '파일', icon: 'panelFiles', run: noop },
  panelVM: { visible: false, label: '컴퓨터', icon: 'panelVM', run: noop },        // shown only when /api/vm is available
  warSettings: { visible: false, label: 'War Room 설정', icon: 'war', run: noop }, // shown only in a War Room
  usage: { visible: true, label: '구독 사용량', icon: 'usage', run: noop },
  brief: { visible: true, label: '브리핑', icon: 'brief', run: () => void sendText('/brief') },
};

export const headerActions = createStore<Record<HeaderActionId, HeaderActionState>>(defaults);

// Owners call this to set what they need. Only the given fields change.
export function registerHeaderAction(id: HeaderActionId, patch: Partial<HeaderActionState>): void {
  headerActions.set(s => ({ [id]: { ...s[id], ...patch } } as Partial<Record<HeaderActionId, HeaderActionState>>));
}

// Header icon-button style, shared with Header.tsx.
export const headerStyles = stylex.create({
  // Size only: the Astryx button keeps its own colours. The width follows --hb (a narrow screen shrinks the buttons).
  size: {
    width: 'var(--hb, 30px)',
    height: 'var(--hb, 30px)',
    borderRadius: 8,
  },
  iconBtn: {
    width: 'var(--hb, 30px)',      // set by Header.tsx on a narrow screen (classic fitLines shrinks the buttons last)
    height: 'var(--hb, 30px)',
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--color-text-secondary)',
    backgroundColor: 'transparent',
    borderWidth: 0,
    cursor: 'pointer',
    flex: 'none',
    ':hover': { backgroundColor: 'var(--color-background-muted)', color: 'var(--color-text-primary)' },
    ':disabled': { opacity: 0.35, cursor: 'default' },
  },
  on: { color: 'var(--color-text-primary)', backgroundColor: 'var(--color-background-muted)' },
});

// Classic data-tip texts (L616-641). The usage button has none in classic.
const TIPS: Partial<Record<HeaderActionId, string>> = {
  work: '바뀐 파일 · 되돌리기 · git',
  obsidian: 'Obsidian · 기억 그래프',
  panelBrowser: `브라우저 · ${keyLabel('⌘J')} 패널`,
  panelTerminal: `터미널 · ${keyLabel('⌘J')} 패널`,
  panelFiles: '파일',
  panelVM: '컴퓨터',
  warSettings: 'War Room 설정',
  brief: '브리핑',
};

export function HeaderActions() {
  const st = headerActions.useStore(s => s);
  return (
    <>
      {HEADER_ORDER.map(id => {
        const a = st[id];
        if (!a.visible) return null;
        const tip = TIPS[id] ? t(TIPS[id] as string) : undefined;
        const icon = <Icon name={a.icon} size={17} />;
        // A toggle (a panel that is open) is a ToggleButton; the others are plain IconButtons.
        if (id === 'usage' || a.pressed !== undefined) {
          return (
            <ToggleButton
              key={id}
              label={t(a.label)}
              isIconOnly
              icon={icon}
              isPressed={!!a.pressed}
              onPressedChange={() => a.run()}
              tooltip={tip}
              size="md"
              xstyle={headerStyles.size}
            />
          );
        }
        return (
          <IconButton
            key={id}
            label={t(a.label)}
            icon={icon}
            variant="ghost"
            tooltip={tip}
            onClick={a.run}
            xstyle={headerStyles.size}
          />
        );
      })}
    </>
  );
}
