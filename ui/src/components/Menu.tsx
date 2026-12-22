// Popover menu (PARITY F14): chat-row menus, model and permission pickers, the / and @ lists.
// Built on Astryx DropdownMenu (keyboard arrows, Esc, outside click, one open at a time). A row with `items` replaces the
// rows in the same box, with a Back row on top. It never opens a second box beside the first: side flyouts covered each
// other in small windows, and crossing another row on the way to a flyout swapped it for that row's. Rows are passed as
// JSX children so each one takes the classic .menu look (CSS L465-476): 170 px wide, 6 px corners, 40 px rows, 16 px
// icons, the hint on the right in 12 px grey, 11 px section titles, 1 px dividers.
// Usage:
//   <Menu items={[{label:'이름 바꾸기', icon:'pen', onSelect: rename}, 'divider', {label:'삭제', danger:true, onSelect: del}]}
//         renderTrigger={p => <button {...p} aria-label="메뉴">…</button>} placement="above" />
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuGroup, DropdownMenuItem } from '@astryxdesign/core/DropdownMenu';
import { Icon } from './Icon';
import { t } from '../i18n';

export interface MenuItem {
  label: string;          // Korean source string (t() applies) or any text
  icon?: string;          // icon name for <Icon>
  hint?: string;          // small text on the right (shortcut, model name)
  danger?: boolean;       // red row (delete)
  disabled?: boolean;
  items?: MenuEntry[];    // a next step: these rows replace the list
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
  end: { display: 'inline-flex', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  arrow: { display: 'inline-block', width: 16, textAlign: 'center', fontSize: 18, lineHeight: '16px', color: 'var(--color-text-secondary)' },
  back: { fontWeight: 600 },
  list: { display: 'contents' },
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

// Where a row with `items` leads: its position in each list on the way down ("0-1" is the second row of the first group).
type Go = (path: string[]) => void;
const isGroup = (e: MenuEntry): e is { title: string; items: MenuItem[] } => e !== 'divider' && 'title' in e;

function rowAt(items: MenuEntry[], key: string): MenuItem | undefined {
  const [i, j] = key.split('-').map(Number);
  const e = items[i];
  if (!e || e === 'divider') return undefined;
  return isGroup(e) ? e.items[j] : e;
}

function renderEntries(items: MenuEntry[], path: string[], go: Go): ReactNode[] {
  return items.map((e, i) => {
    if (e === 'divider') return <DropdownMenuDivider key={`d${i}`} className="rise-menu-divider" />;
    if (isGroup(e)) {
      return (
        <DropdownMenuGroup key={`g${i}`} title={<span {...stylex.props(styles.title)}>{t(e.title)}</span>}>
          {e.items.map((m, j) => renderItem(m, `${i}-${j}`, path, go))}
        </DropdownMenuGroup>
      );
    }
    return renderItem(e, `${i}`, path, go);
  });
}

function renderItem(m: MenuItem, key: string, path: string[], go: Go): ReactNode {
  const next = m.items && !m.disabled ? () => go([...path, key]) : undefined;
  return (
    <DropdownMenuItem
      key={[...path, key].join('/')}
      label={t(m.label)}
      icon={m.icon ? <Icon name={m.icon} size={16} /> : undefined}
      endContent={m.hint || m.items ? (
        <span {...stylex.props(styles.end)}>
          {m.hint ? <span {...stylex.props(styles.hint)}>{t(m.hint)}</span> : null}
          {m.items ? <span aria-hidden="true" {...stylex.props(styles.arrow)}>›</span> : null}
        </span>
      ) : undefined}
      isDisabled={m.disabled}
      variant={m.danger ? 'destructive' : 'default'}
      hasCloseOnSelect={!m.items}
      onClick={next ?? m.onSelect}
      onKeyDown={next && ((e: KeyboardEvent) => { if (e.key === 'ArrowRight') { e.preventDefault(); next(); } })}
      className={m.danger ? 'rise-menu-row rise-menu-danger' : 'rise-menu-row'}
    />
  );
}

export function Menu({ items, renderTrigger, isOpen, onOpenChange, menuWidth = 170, placement = 'below', alignment }: MenuProps) {
  const [path, setPath] = useState<string[]>([]);
  const mark = useRef<HTMLSpanElement>(null);
  const from = useRef<string | null>(null);   // the row to return to after Back

  // Walk down; a list that changed meanwhile stops at the last step that still exists.
  let shown = items;
  let parent: MenuItem | undefined;
  const at: string[] = [];
  for (const key of path) {
    const row = rowAt(shown, key);
    if (!row?.items) break;
    parent = row;
    shown = row.items;
    at.push(key);
  }
  const here = at.join('/');

  const stepped = useRef(0);                  // when the list last changed
  const go: Go = p => { stepped.current = Date.now(); from.current = null; setPath(p); };
  const back = () => { stepped.current = Date.now(); from.current = parent ? t(parent.label) : null; setPath(at.slice(0, -1)); };

  // Whether a mouse or the keyboard drives the menu. Astryx sends its own click on release, so a click cannot tell.
  const mouse = useRef(false);
  useEffect(() => {
    const down = () => { mouse.current = true; };
    const key = () => { mouse.current = false; };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); };
  }, []);

  // The clicked row is gone: put focus in the new list, so the arrow keys and Esc keep working.
  const last = useRef(here);
  useEffect(() => {
    if (last.current === here) return;
    last.current = here;
    const menu = mark.current?.closest<HTMLElement>('[role="menu"]');
    if (!menu) return;
    menu.scrollTop = 0;
    if (mouse.current) { /* the list itself: no keyboard ring on a row */ menu.focus({ preventScroll: true }); return; }
    const rows = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')];
    const target = from.current ? rows.find(r => r.textContent?.startsWith(from.current!)) : rows[here ? 1 : 0];
    (target ?? rows[0])?.focus();
  }, [here]);

  const steps = items.some(e => e !== 'divider' && (isGroup(e) ? e.items.some(m => m.items) : e.items));
  return (
    <DropdownMenu
      renderTrigger={renderTrigger}
      isMenuOpen={isOpen}
      onOpenChange={open => { if (!open) { last.current = ''; from.current = null; setPath([]); } onOpenChange?.(open); }}
      menuWidth={steps && typeof menuWidth === 'number' ? Math.max(menuWidth, 240) : menuWidth}   // one width for every step
      menuMaxHeight={Math.round(window.innerHeight * 0.7)}   // classic .menu max-height: 70vh
      placement={placement}
      alignment={alignment}
      className="rise-menu"
    >
      <span ref={mark} hidden />
      {parent && (
        <DropdownMenuItem
          key={`back/${here}`}
          label={<span {...stylex.props(styles.back)}>{t(parent.label)}</span>}
          aria-label={`${t('뒤로')} · ${t(parent.label)}`}
          icon={<span aria-hidden="true" {...stylex.props(styles.arrow)}>‹</span>}
          hasCloseOnSelect={false}
          onClick={back}
          className="rise-menu-row"
        />
      )}
      {parent && <DropdownMenuDivider key="back-line" className="rise-menu-divider" />}
      {/* ArrowLeft goes back from any row; display: contents keeps the menu's own row spacing. */}
      <div
        {...stylex.props(styles.list)}
        onClickCapture={e => { if (mouse.current && Date.now() - stepped.current < 300) { e.preventDefault(); e.stopPropagation(); } }}   // the second half of a double click must not pick the row that slid under the pointer
        onKeyDown={e => { if (parent && e.key === 'ArrowLeft') { e.preventDefault(); back(); } }}
      >
        {renderEntries(shown, at, go)}
      </div>
    </DropdownMenu>
  );
}
