// Top bar of the right column: sidebar toggle, back and forward, brand, new chat.
// Classic L611-645. Other header buttons (Obsidian, panels, War Room settings, usage, brief) are added by their
// workers in HeaderActions (shared list: keep one line per button).
import * as stylex from '@stylexjs/stylex';
import { useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Icon } from '../components/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { toggleSide, ui, closeSideIfNarrow } from '../state/ui';
import { canBack, canForward, goBack, goForward, navigate, routes } from '../state/route';
import { newChatId, chats, chatOf } from '../state/chats';
import { keyLabel } from '../config';
import { t } from '../i18n';
import { BRAND } from '../config';
import { settings } from '../state/settings';
import { HeaderActions, headerActions, headerStyles } from './headerActions';
import { fitOneLine } from '../lib/fitText';

// Classic body:not(.noside) header .brand: the name is hidden while a wide screen shows the list (L96), not on narrow ones.
// Decided in script, not by a StyleX media rule: Astryx's precompiled display:flex sits in a higher layer and would win.
const WIDE_QUERY = '(min-width: 641px)';
function useWide(): boolean {
  return useSyncExternalStore(
    cb => {
      const mq = window.matchMedia(WIDE_QUERY);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

const styles = stylex.create({
  // The 40 px title strip on the window chrome, above the inset card (Antigravity): toggles, back and forward, then the
  // breadcrumb (project / chat), the panel buttons on the right.
  header: {
    height: 40,
    flex: 'none',
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 8,
    paddingRight: 10,
    overflowX: 'clip',
    minWidth: 0,
  },
  brand: {
    display: 'flex',
    flex: '0 1 auto',       // shrinks when the buttons need the room; its text shrinks to fit (useFitOneLine)
    alignItems: 'center',
    gap: 10,
    marginLeft: 4,
    whiteSpace: 'nowrap',
    fontFamily: '"TopG Display", -apple-system, sans-serif',
    fontWeight: 700,
    letterSpacing: '.08em',
    fontSize: 15,
    minWidth: 0,
  },
  logo: { width: 22, height: 22, borderRadius: '50%' },
  // Breadcrumb: "Project / Chat title" in plain text, the chat part brighter (Antigravity title strip).
  crumbs: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: '0 1 auto', marginLeft: 8, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden' },
  crumbProject: {
    borderWidth: 0, padding: 0, backgroundColor: 'transparent', cursor: 'pointer', font: 'inherit',
    color: 'var(--color-text-secondary)', flex: 'none', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis',
    ':hover': { color: 'var(--color-text-primary)' },
  },
  crumbSep: { color: 'var(--color-text-secondary)', flex: 'none' },
  crumbTitle: { color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 },
  hidden: { display: 'none' },
  navBtns: { display: 'flex', gap: 2 },
  actions: { marginLeft: 'auto', display: 'flex', gap: 2, alignItems: 'center' },
});

export function Header() {
  const sideOpen = ui.useStore(s => s.sideOpen);
  const route = routes.useStore(s => s);
  // Classic body.paged header .actions (CSS L461): plugins and archive hide the right-hand buttons.
  const paged = ['plugins', 'archive', 'projects'].includes(route.route.split('/')[0]);
  const st = headerActions.useStore(s => s);
  // The screen shows the assistant's name the user chose; the program name (Dock, system settings) stays the brand.
  const name = settings.useStore(s => s.data?.assistant) || BRAND;
  const wide = useWide();
  // Breadcrumb of the open chat (Antigravity title strip). The project opens the project page.
  const current = chats.useStore(s => s.current);
  const chatTitle = chats.useStore(s => s.list.find(x => x.id === s.current)?.title || '');
  const pid = chats.useStore(s => chatOf(s, s.current).project);
  const pname = chats.useStore(s => chatOf(s, s.current).projectName);
  const inChat = route.route.split('/')[0] === 'c' || route.route === '';
  const headRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  // Narrow screens (classic fitLines L970-978): shrink the name to 11 px; if the row still overflows, shrink the header
  // buttons (36 down to 22 px); then shrink the name again. Nothing is hidden. Runs on resize and when the buttons change.
  useLayoutEffect(() => {
    const head = headRef.current;
    const brand = brandRef.current;
    if (!head || !brand) return;
    // The brand is the flexible part: when the buttons leave it no room, its text runs over them, so test the brand's box.
    // A brand box squeezed to no width at all (very narrow phones) does not fit either: the buttons must shrink first.
    const fits = () => brand.clientWidth > 0 && brand.scrollWidth <= brand.clientWidth + 1;
    const run = () => {
      head.style.removeProperty('--hb');
      if (brand.offsetParent === null) return;   // the name is hidden while the list shows it (wide screens)
      brand.style.fontSize = '';
      if (!(brand.clientWidth > 0 && fitOneLine(brand, 11, brand))) {
        for (let b = 30; !fits() && b >= 20; b--) head.style.setProperty('--hb', `${b}px`);
      }
      if (!fits()) fitOneLine(brand, 8, brand);
    };
    run();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run);
    ro?.observe(head);
    // The name's own font arrives after the first paint and is wider than the fallback: fit again then (the name ran
    // over the first header button on phones).
    document.fonts?.addEventListener?.('loadingdone', run);
    return () => { ro?.disconnect(); document.fonts?.removeEventListener?.('loadingdone', run); };
  }, [st, name]);
  return (
    <header ref={headRef} {...stylex.props(styles.header)}>
      <IconButton
        label={t('목록 열기')}
        icon={<Icon name="sidebarOpen" size={17} />}
        variant="ghost"
        tooltip={`${t('목록 열기')} ${keyLabel('⌘B')}`}
        onClick={toggleSide}
        xstyle={sideOpen ? [headerStyles.size, styles.hidden] : headerStyles.size}
      />
      <div {...stylex.props(styles.navBtns)}>
        {/* Classic .nav-btns .icon-btn:disabled: the Astryx disabled state dims the arrows */}
        <IconButton
          label={t('뒤로')}
          icon={<Icon name="back" size={17} />}
          variant="ghost"
          tooltip={`${t('뒤로')} ${keyLabel('⌘[')}`}
          isDisabled={!canBack(route)}
          onClick={goBack}
          xstyle={headerStyles.size}
        />
        <IconButton
          label={t('앞으로')}
          icon={<Icon name="forward" size={17} />}
          variant="ghost"
          tooltip={`${t('앞으로')} ${keyLabel('⌘]')}`}
          isDisabled={!canForward(route)}
          onClick={goForward}
          xstyle={headerStyles.size}
        />
      </div>
      <div ref={brandRef} {...stylex.props(styles.brand, sideOpen && wide && styles.hidden)}>
        <img src="/logo.png" alt="" {...stylex.props(styles.logo)} />
        {name}
      </div>
      {/* The chat's place in the strip only while the list shows the name: with the name in the strip there is no room. */}
      {inChat && sideOpen && wide && (chatTitle || pid) && (
        <div key={current} {...stylex.props(styles.crumbs)}>
          {pid && <button type="button" onClick={() => navigate(`projects/${pid}`)} {...stylex.props(styles.crumbProject)}>{pname || t('프로젝트')}</button>}
          {pid && chatTitle && <span aria-hidden="true" {...stylex.props(styles.crumbSep)}>/</span>}
          {chatTitle && <span {...stylex.props(styles.crumbTitle)}>{chatTitle}</span>}
        </div>
      )}
      <div {...stylex.props(styles.actions, paged && styles.hidden)}>
        <HeaderActions />
        <IconButton
          label={t('새 대화')}
          icon={<Icon name="newChat" size={17} />}
          variant="ghost"
          tooltip={`${t('새 대화')} ${keyLabel('⌘⇧O')}`}
          onClick={() => { navigate(`c/${newChatId()}`); closeSideIfNarrow(); }}
          xstyle={headerStyles.size}
        />
      </div>
    </header>
  );
}
