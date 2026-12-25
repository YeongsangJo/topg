// The page frame: sidebar on the left, then header, the thread or a page, and the composer. Right-hand panels mount in
// the slot after the column. Plugins, archive, tasks and projects replace the thread and hide the composer. Settings
// open as a window over the app (Antigravity), with the current chat left in place behind it.
import * as stylex from '@stylexjs/stylex';
import { Sidebar } from './Sidebar';
import { SideGrip } from '../panels/Grip';
import { Header } from './Header';
import { ChatView } from '../chat/ChatView';
import { CouncilView } from '../chat/CouncilView';
import { Composer } from '../chat/Composer';
import { RightPanels } from '../panels/RightPanels';
import { PluginsPage } from '../pages/PluginsPage';
import { ArchivePage } from '../pages/ArchivePage';
import { TasksPage } from '../pages/TasksPage';
import { ProjectsRoute } from '../pages/ProjectsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { WarRoomSettings } from '../pages/WarRoomPage';
import { FolderPicker } from '../chat/ProjectPicker';
import { PhoneRings } from '../pages/settings/PhoneRings';
import { ToastLayer } from '../components/Toast';
import { ConfirmHost } from '../components/Confirm';
import { ClientSetupHost } from '../pages/plugins/ClientSetup';
import { CookiePicker } from '../panels/CookiePicker';
import { SavedLogins } from '../panels/SavedLogins';
import { TalkWindow } from '../talk/TalkWindow';
import { navigate, routes } from '../state/route';
import { useShellEvent } from '../bridge/useShellEvent';
import { chats, chatOf } from '../state/chats';
import { ui, closeSideIfNarrow, NARROW_MAX } from '../state/ui';
import { useShortcuts } from './shortcuts';
import { useNocaWatch } from '../state/addons';
import { t } from '../i18n';

const styles = stylex.create({
  // Window chrome (Antigravity layout): the sidebar and the 40 px title strip sit on the chrome colour; the work area is an
  // inset card 8 px from the window's right and bottom edges, 12 px corners, a 1 px edge. Phones: the card fills the screen.
  root: { display: 'flex', height: '100%', overflow: 'hidden', position: 'relative', backgroundColor: 'var(--color-background-body)' },
  col: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', height: '100%', position: 'relative' },
  card: {
    flex: 1,
    minHeight: 0,
    minWidth: 0,
    display: 'flex',
    position: 'relative',
    backgroundColor: 'var(--color-background-surface)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',   // a token Astryx precompiles: a new variable here loses to the reset layer's currentcolor
    borderRadius: 12,
    marginRight: 8,
    marginBottom: 8,
    overflow: 'hidden',
    '@media (max-width: 640px)': { marginRight: 0, marginBottom: 0, borderRadius: 0, borderWidth: 0 },
  },
  cardNoSide: { marginLeft: 8, '@media (max-width: 640px)': { marginLeft: 0 } },
  scrim: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'var(--rise-scrim)',
    zIndex: 29,
    display: 'none',
    '@media (max-width: 640px)': { display: 'block' },
  },
  // The thread and the composer share one column. On an empty chat the column centres them as one block, like classic
  // body.empty (CSS L245-249: the greeting and the dock sit together in the middle of the page).
  // The thread and the composer share one column. The composer stays docked at the bottom of the card, also on an empty
  // chat (Antigravity); the greeting is centred in the space above it by the thread itself.
  // Beside an open panel the chat keeps a readable width (the panel gives way first, down to its own 340).
  body: { flex: 1, minHeight: 0, minWidth: { default: 0, '@media (min-width: 901px)': 'min(340px, calc(100vw - 640px))' }, display: 'flex', flexDirection: 'column' },
  main: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' },
});

function Page({ page }: { page: string }) {
  if (page === 'plugins') return <PluginsPage />;
  if (page === 'archive') return <ArchivePage />;
  if (page === 'tasks') return <TasksPage />;
  return <ProjectsRoute />;
}

// The open room: a Council has its own view (one pane per model); every other kind is one thread.
function Room() {
  const id = chats.useStore(s => s.current);
  const council = chats.useStore(s => chatOf(s, s.current).kind === 'council');
  return council ? <CouncilView key={id} id={id} /> : <ChatView />;
}

export function AppShell() {
  const route = routes.useStore(s => s.route);
  const sideOpen = ui.useStore(s => s.sideOpen);
  useShortcuts();
  useNocaWatch();
  useShellEvent('riseGo', navigate);
  const page = route.split('/')[0];
  const settings = page === 'settings';
  const overlay = page === 'plugins' || page === 'archive' || page === 'tasks' || page === 'projects';
  const globals = (
    <>
      <OnboardingPage />
      <WarRoomSettings />
      <FolderPicker />
      <PhoneRings />
      <ToastLayer />
      <CookiePicker />
      <SavedLogins />
      <ConfirmHost />
      <ClientSetupHost />
      <TalkWindow />
    </>
  );
  return (
    <div {...stylex.props(styles.root)}>
      <Sidebar />
      {sideOpen && <SideGrip />}
      {sideOpen && window.innerWidth <= NARROW_MAX && <div {...stylex.props(styles.scrim)} onClick={closeSideIfNarrow} aria-label={t('목록 닫기')} role="presentation" />}
      <div data-rise-col {...stylex.props(styles.col)}>
        <Header />
        <div data-rise-card {...stylex.props(styles.card, !sideOpen && styles.cardNoSide)}>
          <div {...stylex.props(styles.body)}>
            <div {...stylex.props(styles.main)}>
              {overlay ? <Page page={page} /> : <Room />}
            </div>
            {!overlay && <Composer />}
          </div>
          <RightPanels />
        </div>
      </div>
      {settings && <SettingsPage />}
      {globals}
    </div>
  );
}
