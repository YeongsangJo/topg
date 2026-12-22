// Settings as a window over the app (Antigravity): a dimmed backdrop, then a panel with the tab search, the tabs and the
// profile on the left and the tab on the right, with a close button. Esc, the close button or a click on the backdrop
// closes it, back to the page it was opened from, whichever tab is showing. Route: #/settings/<tab>. Narrow (760 px or less): the tabs show icons only. Phones: the panel fills the screen.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import * as stylex from '@stylexjs/stylex';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { pillFont } from './plugins/pill';
import { t } from '../i18n';
import { routes, navigate, goBack } from '../state/route';
import { chats } from '../state/chats';
import { settings } from '../state/settings';
import { profilePhotoUrl } from '../api/endpoints';
import { Icon } from '../components/Icon';
import { TABS, TAB_ICON, tabOf } from './settings/tabs';
import { GeneralTab } from './settings/GeneralTab';
import { DefaultsTab } from './settings/DefaultsTab';
import { BrainsTab } from './settings/BrainsTab';
import { PhoneForm } from './settings/PhoneForm';
import { VoiceTab } from './settings/VoiceTab';
import { ShortcutsTab } from './settings/ShortcutsTab';
import { DataTab } from './settings/DataTab';
import { MemoryTab } from './settings/MemoryTab';
import { AboutTab } from './settings/AboutTab';
import { NotificationsTab } from './settings/NotificationsTab';
import { SettingsTitle } from './settings/shared';
import './settings/obsidian';   // registers the Obsidian header action

const styles = stylex.create({
  backdrop: {
    position: 'fixed', inset: 0, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
    padding: 24, boxSizing: 'border-box', backgroundColor: 'rgba(0,0,0,.45)',
    '@media (max-width: 640px)': { padding: 0 },
  },
  root: {
    display: 'flex',
    width: 'min(1040px, 100%)',
    height: 'min(720px, 100%)',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    position: 'relative',
    color: 'var(--color-text-primary)',
    backgroundColor: 'var(--color-background-popover)',
    borderRadius: 16,
    boxShadow: '0 24px 64px var(--rise-pop-ink), 0 0 0 1px var(--color-border)',
    outline: 'none',
    '@media (max-width: 640px)': { width: '100%', height: '100%', borderRadius: 0, boxShadow: 'none' },
  },
  // Classic .page .set nav (L488, L496, L533, L580-581): grey column, 240 wide (56 on narrow screens), 18px 10px padding.
  nav: {
    width: 220,
    flex: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    paddingTop: 14,
    paddingBottom: 10,
    paddingLeft: 10,
    paddingRight: 10,
    boxSizing: 'border-box',
    overflowY: 'auto',
    overflowX: 'hidden',
    minWidth: 0,
    backgroundColor: 'var(--color-background-body)',
    '@media (max-width: 760px)': { width: 56, paddingTop: 14, paddingBottom: 14, paddingLeft: 6, paddingRight: 6 },
  },
  // Small section label over the tabs (Antigravity "Settings"), hidden with the labels on narrow screens.
  navHead: { marginTop: 6, marginBottom: 2, marginLeft: 10, fontSize: 12, fontWeight: 500, color: 'var(--color-text-secondary)', '@media (max-width: 760px)': { display: 'none' } },
  // The profile at the foot of the tab column (Antigravity): photo or initial, then the name.
  me: {
    marginTop: 'auto', paddingTop: 10, paddingInline: 8, display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, fontSize: 13, fontWeight: 500,
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)',
    '@media (max-width: 760px)': { display: 'none' },
  },
  meAv: {
    width: 28, height: 28, borderRadius: '50%', flex: 'none', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 13, fontWeight: 600, color: '#ffffff', backgroundColor: 'var(--rise-avatar)',
  },
  mePhoto: { width: 28, height: 28, objectFit: 'cover', display: 'block' },
  meName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // The close button has a strip of its own, 16 px from the corner; the tab scrolls under the strip, so its scrollbar never meets the button.
  side: { flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' },
  close: { flex: 'none', display: 'flex', justifyContent: 'flex-end', paddingTop: 16, paddingInline: 16 },
  iconBtn: {
    width: 36, height: 36, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    borderWidth: 0, borderRadius: 8, padding: 0, backgroundColor: 'transparent', color: 'var(--color-icon-secondary)', cursor: 'pointer',
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  // classic `.page .set nav .set-find {display:none}` at 760 and below (L580)
  find: { marginBottom: 6, minWidth: 0, width: '100%', overflow: 'hidden', '@media (max-width: 760px)': { display: 'none' } },
  // Classic .set-find (L491): 32px, 3px corners, muted fill, no border, 13px.
  findBox: { height: 32, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 999, paddingInline: 12, backgroundColor: 'var(--rise-composer)', fontSize: 13, boxShadow: 'none' },
  // Classic .set nav button (L320-323, L532): 13px Porsche, 0.03em, 3px corners, 8px 10px, 17px icon, 10px gap.
  tab: {
    display: 'flex', alignItems: 'center', gap: 10, paddingTop: 6, paddingBottom: 6, paddingLeft: 10, paddingRight: 10, borderRadius: 8, borderWidth: 0,
    backgroundColor: 'transparent', color: 'inherit', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif', fontSize: 13, letterSpacing: 'normal', lineHeight: 1.6,
    textAlign: 'left', whiteSpace: 'nowrap', cursor: 'pointer',
    minWidth: 0, width: '100%', boxSizing: 'border-box',
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
    '@media (max-width: 760px)': { justifyContent: 'center', paddingTop: 9, paddingBottom: 9, paddingLeft: 0, paddingRight: 0, fontSize: 0 },
  },
  // classic .set nav button.on: hover fill and a 3px accent bar on the left (L524)
  // Antigravity: the selected row is a soft fill, no bar.
  tabOn: { backgroundColor: 'var(--rise-selected)' },
  tabLabel: { overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, '@media (max-width: 760px)': { display: 'none' } },
  tabIcon: { display: 'inline-flex', flex: 'none', width: 17, height: 17, alignItems: 'center', justifyContent: 'center' },
  pane: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    overflowY: 'auto',
    overflowX: 'hidden',
    boxSizing: 'border-box',
    paddingTop: 4,
    paddingBottom: 48,
    paddingLeft: 40,
    paddingRight: 40,
    '@media (max-width: 760px)': { paddingTop: 4, paddingBottom: 48, paddingLeft: 16, paddingRight: 16 },
  },
  inner: { maxWidth: 680, marginLeft: 'auto', marginRight: 'auto', minWidth: 0 },
});

// Astryx's field fill is set in the same layer as xstyle and wins over it, so the classic muted fill goes inline.
// Inline: Astryx's field and button classes sit in a layer above StyleX (see pageStyles searchPill).
const findFill = { backgroundColor: 'var(--rise-composer)', borderRadius: 999 } as const;
const tabOnFill = { backgroundColor: 'var(--rise-selected)' } as const;

function Profile() {
  const name = settings.useStore(x => x.data?.name ?? '');
  const photo = settings.useStore(x => x.data?.photo ?? 0);
  return (
    <div {...stylex.props(styles.me)}>
      <span {...stylex.props(styles.meAv)}>{photo ? <img src={profilePhotoUrl(photo)} alt="" {...stylex.props(styles.mePhoto)} /> : (name || '?').slice(0, 1)}</span>
      <span {...stylex.props(styles.meName)}>{name}</span>
    </div>
  );
}

export function SettingsPage() {
  const route = routes.useStore(s => s.route);
  const navI = routes.useStore(s => s.navI);
  const current = chats.useStore(s => s.current);
  const [find, setFind] = useState('');
  const tab = tabOf(route);
  const f = find.trim().toLowerCase();
  const shown = TABS.filter(x => !f || x.label.toLowerCase().includes(f) || t(x.label).toLowerCase().includes(f) || x.words.toLowerCase().includes(f));

  const back = () => { if (navI > 0) goBack(); else navigate(`c/${current}`); };
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { panel.current?.focus(); }, []);
  // Esc closes, unless a menu or picker inside handled it first. A window opened from here (My instructions, a question)
  // sends its keys through React to this one too: its Esc closes only itself.
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => { if (e.key === 'Escape' && !e.defaultPrevented && (e.target as Element).closest('dialog, [role="dialog"], [role="alertdialog"]') === e.currentTarget) { e.preventDefault(); back(); } };

  return (
    <div {...stylex.props(styles.backdrop)} data-rise-settings onMouseDown={e => { if (e.target === e.currentTarget) back(); }}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('설정')} onKeyDown={onKey} {...stylex.props(styles.root)} data-page="settings">
      <nav {...stylex.props(styles.nav)} aria-label={t('설정')}>
        <div {...stylex.props(styles.find)}>
          <TextInput label={t('검색')} isLabelHidden type="search" size="sm" placeholder={t('검색')} value={find} onChange={setFind} hasClear controlXstyle={styles.findBox} controlStyle={findFill} />
        </div>
        <div {...stylex.props(styles.navHead)}>{t('설정')}</div>
        {shown.map(x => {
          return (
          <Button
            key={x.id}
            variant="ghost"
            size="sm"
            data-tab={x.id}
            label={t(x.label)}
            aria-current={x.id === tab ? 'page' : undefined}
            onClick={() => navigate(`settings/${x.id}`)}
            xstyle={[styles.tab, x.id === tab && styles.tabOn]}
            className="rise-row"
            style={x.id === tab ? { ...pillFont, ...tabOnFill } : pillFont}
            icon={/* .rise-icon (global.css) sets 20px outside any layer, so the classic 17px size goes inline */
              <span className="rise-icon" style={{ width: 17, height: 17 }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: TAB_ICON[x.id] ?? '' }} />}
          >
            <span {...stylex.props(styles.tabLabel)}>{t(x.label)}</span>
          </Button>
          );
        })}
        <Profile />
      </nav>
      <div {...stylex.props(styles.side)}>
      <div {...stylex.props(styles.close)}>
        <IconButton variant="ghost" size="sm" label={t('닫기')} xstyle={styles.iconBtn} onClick={back} icon={<Icon name="x" />} />
      </div>
      <div {...stylex.props(styles.pane)}>
        <div {...stylex.props(styles.inner)}>
          {tab === 'general' && <GeneralTab />}
          {tab === 'defaults' && <DefaultsTab />}
          {tab === 'brains' && <BrainsTab />}
          {tab === 'phone' && (<><SettingsTitle>Phone</SettingsTitle><PhoneForm /></>)}
          {tab === 'voice' && <VoiceTab />}
          {tab === 'keys' && <ShortcutsTab />}
          {tab === 'memory' && <MemoryTab />}
          {tab === 'data' && <DataTab />}
          {tab === 'notify' && <NotificationsTab />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
      </div>
    </div>
    </div>
  );
}
