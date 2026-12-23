# RISE UI architecture (React + Astryx)

Status: foundation phase. The classic page (`brain/topg/index.html`) is still the product until this UI reaches parity.
Read `ui/PARITY.md` for the feature checklist and the work packages. This file is the rulebook.

## 1. Build, run, check

| Command (run in `ui/`) | What it does |
|---|---|
| `npm ci` | Install the pinned dependencies (exact versions in `package.json`). |
| `npm run build` | Typecheck, then Vite build into `../brain/topg/ui-dist/` (base `/ui/`). The brain serves it at `/` and `/ui/*`. |
| `npm run dev` | Vite dev server at `http://localhost:5173/ui/`. `/api`, `/fonts`, `/icons`, `/logo.png`, `/files` are proxied to the preview brain (`127.0.0.1:8766`). |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run check:bridge` | Bridge check (section 6). Fails when a shell global or a page message kind is missing from `src/`. |

`ui-dist/` is generated. Run `npm run build` before testing in the brain or packaging. If `ui-dist/index.html` is missing, the brain serves the classic page at `/`.
Never put `node_modules` inside a Docker bind mount: install and build on the host.

Pinned versions (verified in npm, all at least two weeks old except `@astryxdesign/*`, pinned by the owner): react 19.2.5, react-dom 19.2.5, @astryxdesign/core 0.7.17, @astryxdesign/theme-neutral 0.7.17 (base theme only), @astryxdesign/cli 0.7.17 (dev; `npm run astryx -- component <Name>` for any API), @stylexjs/stylex 0.19.1, @stylexjs/unplugin 0.19.1, vite 8.3.5, @vitejs/plugin-react 6.1.2, typescript 6.0.3.

## 2. Folder layout

```
ui/
  index.html              entry; placeholders __BRAND__ __BOOT__ __LANG__ are replaced by the brain
  vite.config.ts          base /ui/, outDir ../brain/topg/ui-dist, StyleX plugin, dev proxy
  scripts/check-bridge.mjs
  src/
    main.tsx              entry: bridge globals first, then Astryx CSS, then App
    App.tsx               Theme provider, connect effects (routes, list, settings, focus refresh)
    config.ts             BRAND, BOOT, LANG, KO, isNativeApp, isWinApp (read once at load)
    api/
      client.ts           request(), api.get/post/patch/del, ApiError, qs(). The only fetch helper.
      endpoints.ts        one typed function per brain endpoint the classic page calls
      events.ts           NDJSON stream per room: subscribe(id, from, onEvent, onEnd)
      types.ts            wire formats (chat list, detail, messages, events, settings)
    state/
      store.ts            createStore(): get / set / subscribe / useStore(selector)
      chats.ts            chat list, per-room cache, current room, live turn, send / stop / finish
      route.ts            hash routes and history (#/c/<id>, #/plugins, #/archive, #/settings/<tab>)
      settings.ts         settings snapshot and the language sync with the server
      ui.ts               layout state (sidebar open)
      draft.ts            unsent composer text (checked before a reload)
      brainLogin.ts       signing in to a brain: runs outside the screens, so opening another tab does not end it
    lib/
      kept.ts             useKept(): useState that outlives its screen (typed text, opened logs). Use it for anything a page must not lose
    bridge/
      window.d.ts         typings for window.webkit, riseOS, riseHotkey(s)
      native.ts           page -> shell: PageMessage union, postNative(), typed helpers
      bus.ts              shell -> page: ShellEvents, onShell(), emitShell()
      globals.ts          installs every window.riseX the shells call (and the classic-exposed ones)
      useShellEvent.ts    React hook for bus events
    i18n/
      index.ts            t(), pick(), saveLang()
      dictionary.ts       GENERATED once from classic: EN (317), KO_TITLES (45), LABEL_KO (13)
      extra.ts            strings the new screens added (EN_EXTRA)
    theme/
      topgTheme.ts        the ONLY colour definitions (Astryx tokens + localTokens for classic-only colours)
      useThemeMode.ts     light / dark / system, persisted as rise-theme
      breakpoints.ts      classic width breakpoints
    components/
      icons.ts            GENERATED once from classic SVG markup (ICONS). Add icons here by copying classic SVG.
      Icon.tsx            <Icon name> (markup id names or ICON map keys)
      Toast.tsx           showToast(), ToastLayer (Astryx ToastViewport)
    shell/
      AppShell.tsx        frame: sidebar | header + page/thread + composer | right panels | toasts
      Sidebar.tsx         rooms (War Room, Council, Coding go back to the last one; + starts a new one), new chat, page links, chat list, account row
      Header.tsx          sidebar toggle, back/forward, brand, new chat
      headerActions.tsx   extra header buttons (one line per worker)
      PluginsPage / ArchivePage / SettingsPage are mounted by AppShell (section 13)
      shortcuts.ts       page keys and riseKey actions (one handler, mounted in AppShell)
    chat/
      ChatView.tsx        thread: saved messages, live turn, Continue after a stop (from the same step in a coding loop)
      rooms.ts            which War Room, Council or coding chat was open last
      turns.ts            pure: events -> rows (buildTurn), waiting indicator
      Composer.tsx        input, Enter to send, stop while running
    pages/                full-page screens (WP D, E, F, C)
    panels/               right-hand panels (WP G)
  shots/                  screenshots from agent-browser checks (keep out of git)
```

Dependency direction: `components`, `pages`, `shell`, `chat`, `panels` may import `state`, `bridge`, `i18n`, `api/endpoints`, `theme`. `state` may import `api`, `bridge/native`, `i18n`, `config`. `api` imports nothing from the app. Nothing imports `App.tsx`.

## 3. Rules every screen follows

1. **No fetch in screens.** Call `api/endpoints.ts`. Add a function there first if the route is missing. Use `api/client.ts` for anything new.
2. **No timers.** Load on connect (App `useConnect`), on window focus, and at the moment of use (a click, a send). Never `setInterval`, never "refresh every N seconds". Live progress comes from the room's event stream, not from polling.
3. **State lives in stores.** Use `createStore` in `state/`. A component reads with `store.useStore(selector)`. Selectors must return existing references or primitives: never build a new object inside a selector (see `chatOf` and `EMPTY_CHAT`).
4. **No direct `window.webkit` or `window.riseX` calls in screens.** Native messages go through `bridge/native.ts` helpers. Native events arrive through `useShellEvent(name, fn)`.
5. **Styling.** Use StyleX (`stylex.create`, `stylex.props`) for page styles. Colours are `var(--color-…)` Astryx tokens or `var(--rise-…)` local tokens. No hex literals in screens. Media queries go in StyleX `@media` rules using the widths in `theme/breakpoints.ts`.
6. **Standard controls are Astryx.** Buttons, dialogs, menus, tabs, tooltips, toasts, inputs, lists, markdown. Import from `@astryxdesign/core/<Component>` (for example `@astryxdesign/core/Button`). Restyle through `topgTheme.ts` tokens or `xstyle`, not with a second stock look. Use `npx @astryxdesign/cli docs <topic>` for the component API.
   Since 2026-11-25 every control is Astryx (owner: "Astryx everywhere"): no raw `<button>`, `<select>`, `<details>`, `<kbd>` or `title=` hint. Kept raw on purpose: the composer and message-edit textareas (caret and tag overlay), hidden file inputs, `<img>`/`<iframe>`, links inside rendered markdown, the slash-menu option rows (they pick on mousedown), drag handles and the sidebar rename input. Hooks in `global.css`: `rise-fold` / `rise-fold-group` (Collapsible triggers at the classic 14 px muted size), `rise-row` (a Button or ToggleButton used as a left-aligned row), `rise-set-card` (gap between settings cards). A choice card is `SelectableCard` (not a ToggleButton: its fixed height breaks two-line content). Controls over the always-black computer screen sit in `<Theme mode="dark">`. On/off settings that apply at once are `Switch`.
7. **Copy.** Korean UI copy is informal 반말 (-다, -해라), never 존댓말. English is the default. No explanatory sentences: labels and states only. One Connect button per plugin.
8. **Narrow screens.** Behave like the web layout: one line, shrink text, never hide. Check 375, 420, 768 and 1280 with no horizontal page scroll.
9. **Display font.** Latin text that classic sets in "RISE Porsche" uses that family (`global.css` declares it). Korean text uses the system font. No Korean web font, no italics.
10. **Ownership.** Work packages own the files listed in `PARITY.md`. Shared files (see PARITY section 3) are changed in one small commit with the owner's sign-off.

## 4. API client and wire formats

- Source of truth for shapes: `brain/topg/chats.py`, `agent.py`, `app.py`. `api/types.ts` mirrors them. Keep them in sync.
- Headers: JSON bodies send `Content-Type: application/json` (`need_json` rejects anything else). `X-Rise: 1` is required on uploads, the profile photo, `/api/fs/*`, `/api/vm*`. Use `api.*({rise: true})` or the `rise` option.
- Errors: `ApiError(status, message)`. The message is FastAPI `detail` when present.
- `GET /api/chats` returns `X-Rise-Boot`. When it differs from `BOOT` (a brain restart), the page reloads, unless the composer has text (`state/draft.ts`).
- Event stream: `GET /api/chats/{id}/events?from=N[&mac=1]`, NDJSON. `api/events.ts` keeps one stream per room. `from` is the number of events already held, so a dropped stream resumes without loss. A room that is not on screen keeps its stream.
- Event types: see `types.ts` `ChatEvent` and PARITY section 1.3. `done` ends the turn: the room reloads its detail and the list refreshes.

## 5. State

| Store | File | Holds |
|---|---|---|
| `chats` | `state/chats.ts` | list, per-room cache (messages, events, running, voice, kind, agents, full, error), current room id |
| `routes` | `state/route.ts` | current route, history counter |
| `settings` | `state/settings.ts` | settings snapshot (name, assistant, lang, defaults) |
| `ui` | `state/ui.ts` | sidebar open |
| `themeMode` | `theme/useThemeMode.ts` | light / dark / system |

Actions: `startTurn`, `sendText`, `stopTurn`, `loadChat`, `refreshList`, `renameChat`, `deleteChat`, `newChatId`, `setCurrent`, `navigate`, `goBack`, `goForward`, `toggleSide`, `setThemeMode`, `loadSettings`.
Shared hooks (`usePlugins`, `useBrains`, `useModels`, `useAgents`, `useChats`, `useSettings`) are in `state/resources.ts`. See section 12.

To add a store: `export const thing = createStore({...})`, then actions as plain functions that call `thing.set`. Keep one store per concern.

## 6. Native bridge

Two directions. The contract is fixed by the shells (`app/TOPG.swift`, `TOP G/app-win/*.cs`, `pagetools.js`).

**Page to shell** (`bridge/native.ts`). `postNative(message)` sends through `window.webkit.messageHandlers.rise` (the Windows app shims the same name). Every kind is in the `PageMessage` union. The classic page sends exactly these kinds: `speak`, `notify`, `mac`, `browser`, `codex`, `obsidian`, `lang`, `theme`, `hotkey`, `macPerm`, `myPhone`, `call`, `panel`, `voice`. A new kind needs a shell case first, then a union entry, then a helper.

**Shell to page** (`bridge/globals.ts` and `bridge/bus.ts`). The shells call `window.riseX(...)`. `globals.ts` installs each name and forwards the payload to the bus. Screens subscribe with `useShellEvent('riseVoice', fn)`. Event names and payload types are in `ShellEvents`.
Globals installed: `riseKey`, `riseVoiceLevel`, `riseVoiceState`, `riseDictation`, `riseVoice`, `riseMacPerm`, `riseMyPhone`, `riseCodexUsage`, `risePanel`, `riseHotkeyChanged`, `riseToast`, `riseVM`, `riseFiles`, `riseAttachPath`, and the `riseHotkey` accessor. Read at load: `riseOS`, `riseHotkey`, `riseHotkeys`.

**Check.** `npm run check:bridge` reads the shell sources and the classic page and fails when: a name the shells call (or the classic page exposes) is not defined in `src/`; a kind the classic page posts is not declared in `native.ts`; `src/` declares or posts a kind the classic page never posted; a posted kind has no case in the Mac shell. Run it after any bridge change and paste its output in the report.

Shell-only behaviour that is not a page message (Windows `usage`, `codexModels`, `start`, `done`, `address`, `reload` and the zoom keys) is listed as informational by the check.

## 7. i18n

- Source strings are classic's: Korean is the key in code, English comes from `EN`. Markup strings are English keys mapped to Korean through `KO_TITLES` in Korean mode. Both work with `t()`.
- `t(s)`: English UI → `EN[s] ?? EN_EXTRA[s] ?? s`. Korean UI → `KO_TITLES[s] ?? s`.
- Adding a string: prefer an existing classic key. A new one goes in `i18n/extra.ts` with its English value, using the Korean source as key.
- Do not add keys to `dictionary.ts` by hand. It is generated from classic, so the keys stay byte-identical to classic.
- Language is fixed per page load. A change saves `rise-lang`, tells the native shell, saves the server setting (`PATCH /api/settings {lang}`), then reloads.
- On first load a browser with no saved choice follows the server setting, then reloads once (classic L2049-2052).
- Tool labels: `LABEL_KO` (classic) through `t()`. The Mac screen tool shows "PC 화면" on Windows.

## 8. Theme

- `theme/topgTheme.ts` is the only place colours are defined. It `extends` the neutral base theme and sets each classic colour as a `[light, dark]` token. `localTokens` hold the classic colours with no Astryx token (`--rise-bubble`, `--rise-code`, `--rise-skill`, `--rise-skill-bg`).
- The mode (`light`, `dark`, `system`) comes from `themeMode` and goes to `<Theme mode>`. Default is light (classic).
- The neutral base theme is only a starting point. Its Figtree font is not loaded: `--font-family-*` are set to the classic system stacks, so no external font request is made.
- Runtime injection is fine for this single-page app (no SSR). Verified: tokens are live, no external requests.
- Overlays (Dialog, Menu) may render outside the theme element: check them in dark mode when you add them. The toast was checked in light mode only.

## 9. How to add a screen (page or panel)

1. Find the rows in `PARITY.md` for your package and read the classic lines named there.
2. Add the endpoint functions to `api/endpoints.ts` (and types to `api/types.ts`).
3. Add state to `state/` only if several screens share it. Otherwise keep it in the component.
4. Build the screen in `pages/` (full page) or `panels/` (right side). Route it in `shell/AppShell.tsx` (the overlay test) or the panel slot, replacing the placeholder.
5. Add strings through `t()`; add missing English to `i18n/extra.ts`.
6. Add native calls through `bridge/native.ts` helpers, and native events through `useShellEvent`.
7. `npm run build`, `npm run check:bridge`, then test in the browser (section 10).
8. Update the checklist in `PARITY.md` (`[ ]` → `[x]`) and list any shared file you touched.

## 10. Testing

- Typecheck and build: `npm run build`.
- Bridge: `npm run check:bridge`.
- Browser, headless, inside the preview container (the Desktop is mounted at the same path there):
  `docker exec rise-preview agent-browser --session <name> open http://127.0.0.1:8765/`, then `snapshot -i`, `eval`, `screenshot <abs path under ui/shots/>`, `errors`, `console`, `set viewport 375 800`, `set media dark`.
- Overflow check per width: `document.documentElement.scrollWidth === innerWidth`.
- Chats use the owner's AI subscription. Keep prompts tiny ("say hi in 3 words"). Delete test chats afterwards: `curl -X DELETE -H 'X-Rise: 1' http://127.0.0.1:8766/api/chats/<id>`.
- Native shells are not run in this phase. Test the Mac app and the Windows app separately before shipping: the bridge check proves names and kinds match, not behaviour.

## 11. Known gaps (foundation)

- Classic polls: the sidebar every 5 s (`setInterval(refreshList, 5000)`), phone rings every 15 s, Mac permission every 2 s during onboarding, phone sign-in wait every 4 s. The owner's rule is no timers. The new UI refreshes on connect and on focus only. Live changes from other windows (a chat started in a browser) show up on the next focus or send. A push channel from the brain would fix that; see the backend note in `PARITY.md` section 5.
- Notification permission: classic asks for browser notification permission on the first send (L2221). The new UI does not ask, to match the owner's "no permission prompts at launch" rule. Confirm before shipping.
- Toast position: Astryx ToastViewport supports bottom-start/end only; classic centres its toast 110 px above the input. Lead to fix under foundation item F13 in PARITY.md.
- Build: one JS chunk of about 0.9 MB (minified). Split later with dynamic imports for the heavy pages.
- Korean display font (Tmon Monsori) is not in the preview copy (`brain/topg/fonts/` has only the Porscha files).

## 13. Wiring (final)

Mounted once in `shell/AppShell.tsx`: `OnboardingPage`, `WarRoomSettings` (the War Room dialog, opened by the header button), `PhoneRings`, `ToastLayer`, `ConfirmHost`, `RightPanels` (which registers Files and Computer, and the native browser and terminal buttons), and `useShortcuts()`.

Routes (`state/route.ts` → `AppShell`): `#/c/<id>` the chat; `#/plugins` `PluginsPage`; `#/archive` `ArchivePage`; `#/settings/<tab>` `SettingsPage`, which replaces the whole frame (no sidebar, no header), as classic showPage does. Plugins and archive keep the sidebar and header and hide the composer.

Modules that register header buttons or behaviour are imported by the screens that use them: `pages/settings/obsidian.ts` (from SettingsPage and DataTab), `panels/usePanels.tsx` (from RightPanels).

Stand-ins removed in integration: `shell/PagePlaceholder.tsx`, `shell/useShellKeys.ts`, `chat/shared-kit-stubs.tsx`, `chat/composer/WarRoomMembers.tsx`, `pages/onboarding/standins.tsx`, `pages/settings/modelChoice.ts`. The `/war` command, the sidebar War Room button, and the War Room row all call `startWarRoom()` (chat/WarRoom.tsx). The `@` connect calls `connectPlugin` (pages/plugins/flow.ts). Site login take-over uses `takeOver()` in panels/actions.ts. Native runs use `macRun()` (bridge/macRun.ts) and approval alerts use `notifyApproval()` (chat/ApprovalCard.tsx).

Theme: the Astryx primary button label was invisible because `global.css` had unlayered `button, input, textarea { color: inherit }`. Unlayered rules beat every cascade layer, so the layered Astryx colour (`--color-on-accent`) lost. The resets now sit in `@layer reset`, the lowest layer Astryx declares. The per-button `onAccent` and `textColor` inline styles were removed.

## 12. Shared kit

Import these from the files shown. Each name is used by more than one package. Do not copy them.

**Resources** (`state/resources.ts`). Each hook loads on first use and returns `refresh…()` to call on demand. Nothing refreshes on a timer. `data` keeps the last good value after a failed refresh.
- `usePlugins(): { data: unknown[]; loaded; loading; error?; refresh: () => Promise<void> }`. `data` is typed by WP D in `api/types.ts`.
- `useBrains()` and `useModels()` and `useAgents()`: same shape. Data is `Array<{id, name, loggedIn}>`, `{gpt?, gemini?}`, and `Array<{provider, model, name}>`.
- `refreshPlugins()`, `refreshBrains()`, `refreshModels()`, `refreshAgents()`: `() => Promise<void>`.
- `useChats(): { list: ChatListItem[]; loaded; refresh }` and `refreshChats()`: the sidebar list (wraps `refreshList`).
- `useSettings(): { data: Settings | null; refresh }` and `refreshSettings()`: wraps `loadSettings` (language sync included).
```tsx
const { data: plugins, refresh } = usePlugins();   // loads once, when first used
onClick={() => void refresh()}                      // on demand
```

**Live channel** (`state/live.ts`). `GET /api/live` is SSE. `{"type":"chats"}` refreshes the list. `{"type":"ring"}` notifies listeners.
- `connectLive(): () => void`: starts the stream for one consumer; the cleanup stops it when the last consumer leaves. App calls it once.
- `onLive(type: 'chats' | 'ring', fn): () => void`. `useLiveEvent(type, fn): void`: the latest `fn` is always called.
- Reconnects 5 times with a 1 to 16 s backoff, then waits for focus. On (re)open it refreshes the list and calls `ring` listeners once, so a missed ring is picked up.
```tsx
useLiveEvent('ring', () => void fetchRings());   // WP E: fetch GET /api/phone/rings on use
```

**Menu** (`components/Menu.tsx`). Wraps Astryx `DropdownMenu`. Arrow keys, Esc, outside click, and a submenu for any row that has `items`.
- `<Menu items={MenuEntry[]} renderTrigger={(p) => JSX} isOpen? onOpenChange? menuWidth?>`
- `MenuEntry = MenuItem | 'divider' | {title, items: MenuItem[]}`. `MenuItem = {label, icon?, hint?, danger?, disabled?, items?, onSelect?}`. `label` and `hint` go through `t()`.
```tsx
<Menu items={[{label: '이름 바꾸기', icon: 'pen', onSelect: rename}, 'divider', {label: '삭제', icon: 'trash', danger: true, onSelect: del}]}
      renderTrigger={p => <button {...p} aria-label="메뉴"><Icon name="more" /></button>} />
```

**Confirm** (`components/Confirm.tsx`). Astryx `AlertDialog`. `ConfirmHost` is mounted once in `AppShell`.
- `confirmAction(opts: {title, text?, ok, danger?}): Promise<boolean>`. Korean source strings. `true` on the action, `false` on Cancel, Esc, or outside click. A second call cancels the first.
```tsx
if (await confirmAction({ title: '삭제할까?', text: '되돌릴 수 없다.', ok: '삭제', danger: true })) del();
```

**Modal** (`components/Modal.tsx`). Astryx `Dialog` over a backdrop. Esc and outside click call `onClose`.
- `<Modal isOpen onClose title? width?>children</Modal>`. `title` is a Korean source string.

**Accent** (`theme/accent.ts`, `components/AccentSwatches.tsx`). Seven classic swatches. Saved as `rise-accent`, applied at load.
- `ACCENTS`, `accent` store (`accent.useStore(s => s.value)`), `setAccent(value, save = true)` sets `--hl` and `--hl-ob`.
- `<AccentSwatches />`: the row in settings (WP E).

**Header actions** (`shell/headerActions.tsx`). Buttons in classic order between the brand and New chat. Visibility is part of each entry, and owners register their behaviour.
- `registerHeaderAction(id: HeaderActionId, patch: Partial<{visible, label, icon, pressed, run}>): void`.
- `HeaderActionId`: `obsidian | panelBrowser | panelTerminal | panelFiles | panelVM | warSettings | usage | brief`. `panelBrowser` and `panelTerminal` are visible only in the Mac app. `panelVM` and `warSettings` start hidden: their owners set `visible` when it applies. `brief` runs `sendText('/brief')` until WP B replaces it.
- `HEADER_ORDER`, `headerActions` store, `headerStyles.iconBtn` (shared header button style).
```tsx
registerHeaderAction('panelVM', { visible: true, run: openComputer });   // WP G, after /api/vm says available
```

**Right panels** (`panels/RightPanels.tsx`). WP G registers each panel. `RightPanels` draws them after the main column, in `order`.
- `registerRightPanel({id: string, order?: number, render: () => ReactNode}): () => void` (the returned function unregisters).
```tsx
useEffect(() => registerRightPanel({ id: 'files', order: 1, render: () => <FilesPanel /> }), []);
```

**Account** (`shell/Me.tsx`). Avatar and name, and the hello line. The sidebar foot uses `<Me variant="row" />`.
- `<Me variant="row" | "hello" />`. `helloTitle(name: string): string` is the classic greeting (`pick`-based, 반말 in Korean).

**Toast** (`components/Toast.tsx`, unchanged). `showToast(message)`. One at a time, 2.4 s.

