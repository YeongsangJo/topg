// Popover menu (PARITY F14): chat-row menus, model and permission pickers, the / and @ lists.
// Built on Astryx DropdownMenu (keyboard arrows, Esc, outside click, submenus, one open at a time). Rows are passed as
// JSX children so each one takes the classic .menu look (CSS L465-476): 170 px wide, 6 px corners, 40 px rows, 16 px
// icons, the hint on the right in 12 px grey, 11 px section titles, 1 px dividers.
// Usage:
//   <Menu items={[{label:'이름 바꾸기', icon:'pen', onSelect: rename}, 'divider', {label:'삭제', danger:true, onSelect: del}]}
//         renderTrigger={p => <button {...p} aria-label="메뉴">…</button>} placement="above" />
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSubMenu } from '@astryxdesign/core/DropdownMenu';
import { Icon } from './Icon';
import { t } from '../i18n';

export interface MenuItem {
  label: string;          // Korean source string (t() applies) or any text
  icon?: string;          // icon name for <Icon>
  hint?: string;          // small text on the right (shortcut, model name)
  danger?: boolean;       // red row (delete)
  disabled?: boolean;
  items?: MenuEntry[];    // a submenu opens to the side
  onSelect?: () => void;  // a leaf runs this, then the menu closes
}
export type MenuEntry = MenuItem | 'divider' | { title: string; items: MenuItem[] };

export interface MenuProps {
  items: MenuEntry[];
  renderTrigger: (props: Parameters<NonNullable<Parameters<typeof DropdownMenu>[0]['renderTrigger']>>[0]) => ReactNode;
  isOpen?: boolean;                       // controlled open state (optional)
  onOpenChange?: (open: boolean) => void;
  menuWidth?: number | string;            // minimum width; classic is 170
  placement?: 'above' | 'below';          // the composer's menus open above the box, the sidebar's below the row
  alignment?: 'start' | 'center' | 'end';
}

// Classic .menu rules (index.html L465-476). Colours are tokens; the radius and the shadow are the classic values.
const styles = stylex.create({
  // Rows, the surface and the dividers are styled by the rise-menu* classes in styles/global.css: Astryx's menu classes
  // are precompiled into a layer above StyleX, so a StyleX override does not win there.
  icon: { width: 16, height: 16 },
  split: { display: 'flex', alignItems: 'center', width: '100%', minWidth: 0 },
  hint: { marginLeft: 'auto', paddingLeft: 16, fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' },
  title: {
    display: 'block',
    margin: '6px 10px 2px',
    fontSize: 11,
    fontWeight: 500,
    color: 'var(--color-text-secondary)',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif',
  },
});

function renderEntries(items: MenuEntry[]): ReactNode[] {
  return items.map((e, i) => {
    if (e === 'divider') return <DropdownMenuDivider key={`d${i}`} className="rise-menu-divider" />;
    if ('title' in e && 'items' in e && !('onSelect' in e)) {
      return (
        <DropdownMenuGroup key={`g${i}`} title={<span {...stylex.props(styles.title)}>{t(e.title)}</span>}>
          {e.items.map((m, j) => renderItem(m, `${i}-${j}`))}
        </DropdownMenuGroup>
      );
    }
    return renderItem(e as MenuItem, `i${i}`);
  });
}

function renderItem(m: MenuItem, key: string): ReactNode {
  const icon = m.icon ? <Icon name={m.icon} size={16} /> : undefined;
  if (m.items) {
    return (
      <DropdownMenuSubMenu
        key={key}
        label={(
          <span {...stylex.props(styles.split)}>
            <span>{t(m.label)}</span>
            {m.hint ? <span {...stylex.props(styles.hint)}>{t(m.hint)}</span> : null}
          </span>
        )}
        icon={icon}
        isDisabled={m.disabled}
        className="rise-menu-row"
      >
        {renderEntries(m.items)}
      </DropdownMenuSubMenu>
    );
  }
  return (
    <DropdownMenuItem
      key={key}
      label={t(m.label)}
      icon={icon}
      endContent={m.hint ? <span {...stylex.props(styles.hint)}>{t(m.hint)}</span> : undefined}
      isDisabled={m.disabled}
      variant={m.danger ? 'destructive' : 'default'}
      onClick={m.onSelect}
      className={m.danger ? 'rise-menu-row rise-menu-danger' : 'rise-menu-row'}
    />
  );
}

export function Menu({ items, renderTrigger, isOpen, onOpenChange, menuWidth = 170, placement = 'below', alignment }: MenuProps) {
  return (
    <DropdownMenu
      renderTrigger={renderTrigger}
      isMenuOpen={isOpen}
      onOpenChange={onOpenChange}
      menuWidth={menuWidth}
      menuMaxHeight={Math.round(window.innerHeight * 0.7)}   // classic .menu max-height: 70vh
      placement={placement}
      alignment={alignment}
      className="rise-menu"
    >
      {renderEntries(items)}
    </DropdownMenu>
  );
}
