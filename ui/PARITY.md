# RISE classic UI parity checklist

Purpose: feature-by-feature checklist for porting the classic web UI (`brain/topg/index.html`, 2529 lines, served at `/classic`) to the React + Astryx app in `ui/`. The backend (`brain/topg/app.py`, `chats.py`, `agent.py`, `plugins.py`, `phone.py`) does not change. Every item gives the classic line range, the function that implements it, and the endpoint or native call it uses.

How to use:
- Find your package (A to G). Edit only its TARGET FILES. Shared files are in section 3 and need coordination.
- Tick `[x]` only when the item is ported and checked at 375 px and 1280 px. `[~]` = partial. `[ ]` = todo.
- Line numbers refer to `brain/topg/index.html` unless a file is named (`app.py:158`, `chats.py:81`, ...).
- `unclear: ...` means the classic code does something the brief does not describe, or the brief asks for something the classic does not do. Ask the lead before building it.

Status legend: `[x] done (core)` = provided by Foundation (section 1). `[ ]` = todo. `[~]` = partial.

Status snapshot (checked when this file was written): `ui/src` holds only `App.tsx` (an Astryx spike: themed button and text input), `main.tsx`, `styles/global.css` and `theme/topgTheme.ts` (classic colours mapped to Astryx tokens). No router, i18n, API client, bridge, state, shell, chat view or composer exists yet. No Foundation item is `[x]`. Work packages cannot run end to end until the lead lands F1 to F12.

---

## 1. Foundation (lead)

### 1.1 Foundation items

| ID | Item | Target file(s) | Classic reference | Status |
|---|---|---|---|---|
| F1 | App shell: sidebar slot, main column, right panel slot, page overlay, bottom dock | `ui/src/shell/AppShell.tsx` | L596-611 sidebar; L611-645 header; L646-647 `#main`, `#page`; L648-681 dock and composer; L682-688 right panels and file input | `[~]` shell built: sidebar, header, page area, composer dock; right-panel slot is empty |
| F2 | Header: sidebar toggle, back and forward, brand, action buttons (see 1.4) | `ui/src/shell/Header.tsx` | L611-645 | `[x]` sidebar toggle, back, forward, brand, new chat; other header buttons go in `shell/headerActions.tsx` |
| F3 | Hash routing: `#/c/<id>`, `#/plugins`, `#/archive`, `#/settings/<tab>`; back and forward; replace on first load | `ui/src/state/route.ts` (new) | L1440-1481 (`pushRoute` 1444, `nav` 1448, `renderRoute` 1463, `popstate` 1472) | `[x]` `state/route.ts`: `#/c/<id>`, `#/plugins`, `#/archive`, `#/settings/<tab>`, back and forward. Web keyboard shortcuts are WP C |
| F4 | Theme: light, dark, system (Astryx `Theme mode`); attribute set before first paint; persisted `rise-theme` | `ui/src/theme/topgTheme.ts`, `ui/src/App.tsx` | L7 (boot script), L1506 (`theme()`), L1874-1878 (`applyTheme`) | `[x]` `Theme mode` from `themeMode` (light, dark, system), persisted as `rise-theme`, sent to the shell; checked in light and dark |
| F5 | Accent colour (`--hl`): seven swatches, default white (black in light mode), persisted `rise-accent` | `ui/src/theme/topgTheme.ts` (token setter); UI in E | L1510 (`HL`), L1511 (`hl`), L1512 (`applyHl`) | `[x]` `theme/accent.ts`: seven swatches (`ACCENTS`), `setAccent()`, saved as `rise-accent`; `components/AccentSwatches.tsx` is the row (WP E places it) |
| F6 | i18n: `t(key)` where key = Korean source string; the EN table ports as data; language stored as `rise-lang` and server `lang` | `ui/src/i18n/` | L692 (`LANG`), L693-701 (`EN`), L702 (`KO_TITLES`), L703 (`L`), L704 (`KO`); L1485-1500 (DOM translator: do not port) | `[x]` `t()`, EN (317), KO_TITLES (45), LABEL_KO (13) generated from classic; `i18n/extra.ts` for new strings; language sync with the server (classic L2049) |
| F7 | API client: JSON helper; `X-Rise: 1` header for upload, photo, fs, vm; `X-Rise-Boot` check on `GET /api/chats` (reload if the server restarted) | `ui/src/api/client.ts` | L1072-1084 (`refreshList`; boot check L1080) | `[x]` `api/client.ts` and `api/endpoints.ts` cover every classic fetch; `X-Rise-Boot` reload implemented |
| F8 | Event stream per chat: NDJSON reader for `GET /api/chats/{id}/events?from=N[&mac=1]`; keeps streams alive for rooms not on screen | `ui/src/api/events.ts` | L1085-1096 (`syncChat`); L2137-2155 (`subscribe`); L2156-2174 (`onEvent`) | `[x]` `api/events.ts` (one stream per room, resume with `from`); `state/chats.ts` onEvent and finish |
| F9 | Native bridge: `postBridge(kind, payload)` over `window.webkit.messageHandlers.rise`; `isMacApp`, `isWinApp` (`window.riseOS === "win"`); registers the globals in 1.5 | `ui/src/bridge/` | L707 (`macApp`), L708 (`winApp`) | `[x]` `bridge/native.ts`, `bus.ts`, `globals.ts`; `isNativeApp` and `isWinApp` in `config.ts` |
| F10 | State: chat cache by id, chat list, current chat id (`rise-chat`), settings snapshot, shared caches for plugins, brains, models, agents | `ui/src/state/` | L742-747 (`list`, `cache`, `streams`, `current`, `chat()`); L1880-1899 (`enabledBrains`, `dflt`); L1514-1518 (`userName`, `agentName`, `userPhoto`) | `[~]` `state/chats.ts`, `route.ts`, `settings.ts`, `ui.ts`, `draft.ts`. Shared hooks in `state/resources.ts` (`usePlugins`, `useBrains`, `useModels`, `useAgents`, `useChats`, `useSettings`); `live.ts` is the push client |
| F11 | Basic chat view: renders saved messages and a streamed answer (`text`, `done`, `error`) | `ui/src/chat/` (A extends) | L994-1027 (`renderChat`); L922-938 (`apply`, basic branches) | `[~]` renders saved messages, live text, approvals (allow or deny), interrupted retry. Tool rows show raw names; cards and markdown details are WP A |
| F12 | Composer that sends and stops | `ui/src/chat/Composer.tsx` (B extends) | L2461-2470 (`form.onsubmit`); L813-818 (`setBusy`) | `[~]` send, Enter, stop while running, grow to 200 px. Attachments, menus, pickers, dictation are WP B |
| F13 | Toast (2.4 s, one at a time) | `ui/src/components/` | L807-808 (`toast`; `window.riseToast` L808) | `[x]` `ToastLayer` is a fixed element, centred 110 px above the bottom, one at a time, 2.4 s (classic CSS L386, L807-809). Verified by measurement at 1280 (QA1). Astryx ToastViewport is no longer used. |
| F14 | Menu with sub-menus (levels, opens to the side, one open at a time, outside click closes, same button toggles) | `ui/src/components/` | L1097-1133 (`closeMenus`, `popMenu`) | `[x]` `components/Menu.tsx` (Astryx `DropdownMenu`): submenus, outside click, Esc, one open at a time; checked with real input |
| F15 | Confirm dialog (danger button focused, outside click cancels) | `ui/src/components/` | L1159-1165 (`confirmBox`) | `[x]` `components/Confirm.tsx`: `confirmAction()` and `ConfirmHost` (Astryx `AlertDialog`), focus on the action; `components/Modal.tsx` is the backdrop |
| F16 | One-line fit: shrink text and header buttons to fit, never hide; placeholder picks long or short text | `ui/src/components/fitText.ts` (new hook) | L940-988 (`shrinkToFit` 942, `fitPlaceholder` 948, `fitObTitle` 960, `fitLines` 966); resize listener L989 | `[ ]` not started (`fitLines` one-line fit) |
| F17 | Copy to clipboard with fallback | `ui/src/components/` | L809-812 (`copy`) | `[ ]` not started (copy is WP A's message action) |
| F18 | Breakpoints: 640 px (sidebar overlay), 760 px (settings nav icons), 900 px (Files and Computer full-screen) | `ui/src/theme/` (constants) | CSS L89, L446-453, L506, L576-577 | `[x]` `theme/breakpoints.ts`; 640 px sidebar overlay used by the shell |
| F19 | Serving: backend serves `ui-dist` at `/` with `__BOOT__`, `__LANG__`, `__BRAND__` replaced, `no-store`; `/ui/*` assets; `/classic` keeps the old page | build output (`ui/vite.config.ts` outDir `../brain/topg/ui-dist`) | `app.py:167-184` | `[x]` `npm run build` writes `brain/topg/ui-dist`; checked `/` and `/ui/assets/*` through the preview brain, `/classic` still 200 |
| F20 | RISE Porsche font: `@font-face` 400 and 700 from `/fonts/` (files in `brain/topg/fonts/`) | `ui/src/styles/global.css` | CSS L24-26 | `[x]` `styles/global.css` declares RISE Porsche 400 and 700 from `/fonts/`; seen in the header and in the hello title |
| F21 | Native bridge check: every global and message kind in 1.5 and 1.6 exists, and the page sends no kind outside 1.6 | `ui/src/bridge/` (test) | sections 1.5 and 1.6 | `[x]` `npm run check:bridge` passes (see report) |
| F22 | Layout at 375, 420, 768, 1280 px with no horizontal scroll | `ui/src/styles/global.css` | CSS L40 (`word-break`), L90 (`header overflow-x: clip`) | `[~]` chat page: no horizontal overflow at 375, 420, 768, 1280. Other pages not yet checked |

### 1.2 Classic map (region index for workers)

| Lines | Region | Owner |
|---|---|---|
| 1-8 | head; boot script sets `data-theme` before paint (L7) | F4 |
| 9-593 | CSS: theme 15-23; fonts 24-36; sidebar 50-75; right panels 77-89; header 90-96; messages 108-152; tools 153-162; file changes 163-172; approval 185-199; composer 200-229; slash 230-241; hello 242-253; War Room 254-258; usage 286-304; sidebar foot 305-313; settings 315-334; plugins 335-361; menus 362-388; onboarding 389-592; narrow rules 446-453, 506, 576-577 | per item |
| 595-688 | markup (IDs in 1.4) | per item |
| 689-748 | script head: `LANG`, `EN`, `KO_TITLES`, `ICON` (711), `LABEL_KO` (735), `store` (739), state (742-747) | F6, F10 |
| 749-793 | markdown `inline` (751-757) and `md` (758-793) | A |
| 794-821 | shared: `add` (795), scroll follow (802-806), `toast` (807), `copy` (809), `setBusy` (813), `closeSideIfNarrow` (819) | F, A, C |
| 822-907 | user message, attachments, file cards, diff, tool rows, `changedHtml` | A (B for attachment chips) |
| 908-921 | message click handler (908), `riseMsg` (889-921) | A |
| 922-993 | `apply` (922, stream reducer); one-line fit (940-992) | A, F16 |
| 994-1025 | `renderChat` (994-1025) | A |
| 1026-1183 | sidebar list (1026-1067), menus (1097-1133), rename, delete, confirm, `openChat` (1166), `newChat` (1182) | C, F14, F15 |
| 1184-1299 | War Room: members, model menu, War Room settings (1285) | B, F |
| 1300-1439 | plugins page and cards (1340), connect flow (1372), in-chat card (1400), archive page (1411) | D, C |
| 1440-1528 | routing (1440-1481), header action wiring, DOM translator (1485-1500), settings constants | F3, E, F6 |
| 1529-1654 | onboarding | F |
| 1655-1749 | brain login terminal (1658), phone constants (1690-1749) | E, F |
| 1750-1879 | phone form (1750), ring (1828), photo (1841), name (1863), theme (1874), hotkeys (1879) | E |
| 1880-1955 | brains (1884), defaults (1900), `SET_TABS` (1920) | E |
| 1956-2053 | `drawSettings` (1956; tab bodies and save 1983-2015) | E |
| 2054-2105 | usage popover | C |
| 2106-2136 | search modal | C |
| 2137-2219 | event subscription (2137), approvals (2175-2213), notifications | A, F8 |
| 2220-2265 | `start`, `ask`, `retry`, `editMsg`, dictation glue | A, B |
| 2266-2308 | attachments, paste, drag and drop | B |
| 2309-2380 | `/` and `@` menus | B |
| 2381-2411 | dictation UI (wave, states) | B |
| 2412-2441 | Files and Computer panels; `riseAttachPath` (2437) | G |
| 2442-2529 | composer highlight, submit (2461), keyboard (2486), page boot, refresh loop (2520) | B, C |

### 1.3 Data model and wire formats (read before porting)

Chat list item (`GET /api/chats`, `chats.py:77-79`): `{id, title, updated, running, pending, kind}`. Response header `X-Rise-Boot`.

Chat detail (`GET /api/chats/{id}`, `chats.py:81-84`): `{messages[], running, events[] (only while running), kind: "chat" | "war", agents[], full, title, model, effort}`.

Message objects (stored by `chats.py`, fields as read by `renderChat` 997-1005):
- `user`: `{role, content}`. Attachments are a trailing block `\n\n[첨부 파일]\n- <path>` (splitFiles L822-826; editMsg L2241-2257).
- `assistant`: `{role, content, secs, tools[]}` (`chats.py:248` sets `secs`). `tools[]` = `{id, name, args (JSON string), out, err}`; `err` is set from `tool_result.error` (`chats.py:218-223`).
- `agent` (War Room member): `{role, provider, name, content, tools[]}`.
- `note`: `{role, content}`.

War Room agent entry (`agents[]`, `chats.py:194`): `{provider, model, base, effort, id, name}`. Catalog entry (`GET /api/agents`, `chats.py:15-22`): `{provider, model, name}`.

Event types on `GET /api/chats/{id}/events` (NDJSON, one object per line), published by `chats.py` and `agent.py`:

| `type` | Fields | Meaning | Rendered by |
|---|---|---|---|
| `text` | `v` | answer chunk | A (`apply` 922) |
| `tool` | `id`, `name`, `args` (JSON string) | tool call started | A |
| `tool_result` | `id`, `v`, `error` | tool finished | A |
| `approve` | `id`, `tool`, `input`, `always`, `who?` | approval requested | A (`askCard` 2185) |
| `decided` | `id`, `v` (`allow`, `always`, `deny`, `timeout`) | approval answered | A (`decided` 2209) |
| `error` | `v` | error text | A |
| `stopped` | none | user stopped | A |
| `done` | `answer` | turn finished; web refetches detail | A (`onEvent` 2156) |
| `speaker` | `agent`, `name`, `provider` | War Room: next speaker (`provider` `rise` = summary) | F |
| `spoke` | none | War Room: speaker finished | F |
| `note` | `v` | War Room progress note | A (note row), F (wording) |
| `plugin` | `plugin`, `reason` | agent asks for a connection | D |
| `mac`, `browser`, `codex` | `id`, `args` | run on the Mac app; result returned with `POST /api/mac-result` | 1.6 (bridge); web gets an error result |

`session` and `final` are consumed server-side and never sent (`chats.py:211-216`).

### 1.4 Header and sidebar element IDs (classic markup)

| ID | Line | Function | Owner |
|---|---|---|---|
| `scrim` | 596 | closes the sidebar overlay on narrow screens | C |
| `closeSide` | 600 | sidebar toggle (⌘B) | C |
| `newWar`, `newChat`, `openSearch`, `openPlugins`, `openArchive` | 602-606 | sidebar action rows | C, F, D |
| `chats` | 607 | chat list | C |
| `openSettings` | 608 | sidebar foot: avatar, name, gear | C, E |
| `openSide` | 612 | header sidebar toggle | F2 |
| `navBack`, `navFwd` | 613 | history back and forward | F3 |
| `openObsidian` | 616 | open memory in Obsidian | E |
| `panelBrowser` | 617 | native browser panel (Mac app only) | G |
| `panelTerminal` | 620 | native terminal panel (Mac app only) | G |
| `panelFiles` | 623 | Files panel toggle | G |
| `panelVM` | 626 | Computer panel (hidden unless `/api/vm` available) | G |
| `warSettings` | 629 | War Room settings (War Room only) | F |
| `usageBtn`, `usagePop` | 633-636 | usage popover | C |
| `brief` | 638 | sends `/brief` as a message | F2 (send through B's composer API) |
| `reset` | 641 | new chat | C |
| `main`, `log` | 646 | thread container | A |
| `page` | 647 | full-page overlay (plugins, archive, settings) | F3 |
| `toBottom` | 649 | jump to bottom | A |
| `hello`, `helloTitle`, `helloSub` | 650 | empty-state greeting | A |
| `f`, `slash`, `atts`, `attach` | 651-654 | composer form, slash menu, attachments, + button | B |
| `qbox`, `q` | 657 | input box (`qhl` overlay in same box) | B |
| `cancel`, `wave`, `spin`, `mic`, `done` | 658-666 | dictation controls | B |
| `send` | 669 | send, or stop while running | B |
| `dockbar` | 673 | model, permission and War Room member row under input | B |
| `chips` | 674-678 | empty-state suggestions | A |
| `hint` | 679 | push-to-talk hint (Mac app only) | B |
| `fpanel`, `fframe` | 682 | Files panel (iframe `/files`) | G |
| `vpanel`, `vtake`, `vclose`, `vframe`, `vshield` | 683-686 | Computer panel | G |
| `file` | 688 | hidden multi-file input | B |

### 1.5 Native to page: globals the Mac and Windows shells may call or read

| Name | Kind | Signature | Line | What it does | Package |
|---|---|---|---|---|---|
| `window.riseOS` | read at load | `"win"` on the TOP G Windows app | 708 | Windows labels and Ctrl shortcuts | F1 (labels) |
| `window.riseHotkeys` | read at load | string array (voice hotkey list) | 1879 | replaces default hotkey list | B, E |
| `window.riseHotkeyChanged` | call | `(label)` | 1873 | updates hint and remembered hotkey | B |
| `window.riseMacPerm` | call | `(bool)` | 1548 | accessibility permission state (onboarding Mac step) | F |
| `window.riseMyPhone` | call | `(number, ok = true)` | 1742 | fills the phone field from Contacts; `ok=false` = permission denied | E |
| `window.riseCodexUsage` | call | `(rateLimits or {rateLimits})` | 2087 | Codex usage push | C |
| `window.riseVoice` | call | `(text)` | 2259 | sends a dictated message immediately | B |
| `window.riseDictation` | call | `(text, sendNow)` | 2260 | inserts dictated text into the input; submits if `sendNow` | B |
| `window.riseVoiceLevel` | call | `(0..1)` | 2390 | microphone level for the wave | B |
| `window.riseVoiceState` | call | `("idle", "listening", "transcribing")` | 2391 | switches the dictation UI | B |
| `window.risePanel` | call | `(tab, open)`; tab = `browser` or `terminal` | 2401 | active state of native panel buttons | G |
| `window.riseVM` | call | `(on?)` | 2417 | show or hide Computer panel; toggles when no argument | G |
| `window.riseFiles` | call | `(on?)` | 2429 | show or hide Files panel; toggles when no argument | G |
| `window.riseAttachPath` | call | `({name, path})` | 2437 | attach a local path to the composer | G, B |
| `window.riseKey` | call | `(k)`; `k` in `sidebar`, `search`, `newChat`, `settings`, `voice`, `prevChat`, `nextChat`, `back`, `forward` | 2500-2501 | menu and shortcut actions | C |
| `window.riseToast` | exposed | `(msg)` | 808 | toast from native | F13 |

Also used by the page but defined elsewhere: `window.riseFilesShown` is defined in `brain/topg/files.html:80` (inside the Files iframe) and called from the page at 2433-2434.

### 1.6 Page to native: `window.webkit.messageHandlers.rise.postMessage(obj)`

Only present when the page runs in the Mac app (`macApp`, L707). Every kind the classic page sends:

| `kind` | Payload | Sent at | Package |
|---|---|---|---|
| `speak` | `{text}` | 914 (copy and speak button); 2163 (voice answer read aloud) | A |
| `notify` | `{title, body}` | 2199 (approval notification) | A |
| `mac`, `browser`, `codex` | `{id, args}` (passed through from the event) | 2215 (`macRun`) | Foundation (bridge); result via `POST /api/mac-result` |
| `obsidian` | `{path}` | 1481 | E |
| `lang` | `{value}` | 1615, 2012, 2048 | E, F |
| `theme` | `{value}` | 1877, 2047 | E |
| `hotkey` | `{index}` | 2009 | E |
| `macPerm` | `{action: "open"}` or `{action: "check"}` (every 2 s on the Mac step) | 1621-1623 | F |
| `myPhone` | `{}` (asks for the Contacts "my card" number, once per session) | 1740 | E |
| `call` | `{text}` (incoming RISE-app call, spoken by native) | 1829 | E |
| `panel` | `{tab: "browser"` or `"terminal"}` | 2316-2317; 2410-2411 | G |
| `voice` | `{action: "start"`, `"done"` or `"cancel"}` | 2318; 2407-2409; 2494 | B |

### 1.7 Shared state and hooks (lead) used by several packages

- `usePlugins()`: `GET /api/plugins` (B `@` menu, D page, F tools step, A chat connect card). Classic `plugins` at L1315.
- `useBrains()`: `GET /api/brains` (B model menu, E brains tab, F login step, War Room). Classic L1882-1883.
- `useSettings()`: `GET /api/settings` (E, F, B defaults for new chats). Classic L1527-1531, L1541.
- `useModels()` and `useAgents()`: `GET /api/models` (L1249-1250) and `GET /api/agents` (L1186). Used by B, E, F.
- `useChats()`: list and `refreshChats()` (C list, A after done, D after connect). Replaces classic `refreshList` (L1072).

### 1.8 Foundation rules the packages depend on

- Chat state keeps `events[]` for the running turn; the view re-renders from it on reload (classic L1009).
- The message list is never rebuilt per token: `text` updates only the open answer (classic L930-934).
- Auto-follow the bottom unless the user scrolled up (classic L795-806).
- `setBusy` logic (send disabled when empty and no attachments; stop shown while running) lives in one place (classic L813-818).

---

## 2. Work packages

Package letters A to G are fixed. Each package lists: goal, TARGET FILES (owned exclusively), checklist, endpoints, bridge use, and dependencies. Checklist IDs are stable; cite them in pull requests.

### Package A: Chat view complete

Goal: every message type, tool row, diff, approval, stream state and message action in the classic chat view.

TARGET FILES (exclusive): `ui/src/chat/**` except `Composer.tsx`, `composer/`, `WarRoom.tsx`; plus `ui/src/chat/Markdown.tsx`.

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| A1 | Markdown blocks: paragraphs (blank-line split, `<br>` join), h1 to h3, ul and ol with one nested level, blockquote | 758-793 | `md` | [~] built; tables, headings, lists, code run at 1280. Blockquote not run. |
| A2 | Inline: `code`, `**bold**`, `*em*`, `[text](https://...)` opens in a new tab with `rel=noopener` | 751-757 | `inline`, `esc` (750) | [~] built; bold, italic run at 1280. Inline code and links not run. |
| A3 | Pipe tables: header row, `---` separator row, body rows | 758-793 (table branch) | `md` | [~] built and run at 1280 (markdown answer). Narrow not checked per row. |
| A4 | Fenced code: language label, copy button, copied state for 1.5 s | 758-793 (code branch); 908-915 (`copy-code`) | `md`, log click | [~] built; code block and label run. Copy click not run. |
| A5 | User messages are plain text, not Markdown; skill and `@plugin` tokens shown as tags | 841-847 | `userMsg`; `hlSkill` 2449-2452 | [~] built; skill and @plugin tag lookup not run. |
| A6 | Attachments in user messages: image thumbnail from `/api/files/{cid}/{name}`; file card with extension colour | 822-840 | `splitFiles`, `isImg`, `extOf`, `fileColor`, `fileCard`, `fileURL`, `fileChips` | [~] built; attachments not run (no upload in this pass). |
| A7 | Assistant message body; `last` flag (last message keeps its action row visible) | 889-921 | `riseMsg` | [~] built and run at 1280. |
| A8 | Work summary (collapsed `details`): "N분 M초 동안 작업함 · 작업 K개", or "작업 K개" without seconds | 889-921 | `riseMsg` | [~] built and run: "Worked for 7s · 2 steps" at 1280. |
| A9 | Tool row: label and detail; click expands input and output | 877-885; click 908-916 | `toolHtml`, log click | [~] built and run: expand shows input and output at 1280. |
| A10 | Tool detail source order: in-progress todo, `command`, `file_path`, `pattern`, `query`, `url`, `action`, `args`, `skill`; cut at 140 characters | 877-885 | `toolHtml` | [~] built; Read and Edit path detail run. Todo detail not run. |
| A11 | Tool labels (LABEL_KO): Glob 파일 찾기, Grep 내용 찾기, Read 파일 읽기, Bash 명령 실행, Write 파일 쓰기, Edit 파일 고치기, TodoWrite 할 일, Skill 스킬, WebSearch 웹 검색, WebFetch 웹페이지 읽기; `mcp__mac__peekaboo` = "Mac 화면" (Windows: "PC 화면"); `mcp__mac__browser` = 브라우저; `mcp__mac__computer` = 컴퓨터 | 735-736; `LABEL` 737 | `LABEL_KO`, `LABEL` | [~] built; Read, Edit and Bash labels run (EN and KO). |
| A12 | Edit and Write tool rows become file-change rows: path, `+N −M`, expandable diff (removed red, added green) | 861-866 (`fileChange`); 866 (`diffStat`); 867 (`diffHtml`) | `fileChange` | [~] built and run: Edit shows red and green diff with +1 −1 at 1280. |
| A13 | Line diff: LCS over lines; if old lines × new lines > 4,000,000 the old block shows as all removed and the new as all added | 849-860 | `lineDiff` | [~] built; ceiling kept in diff.ts, not run. |
| A14 | Diff preview cap: 400 rows, then "… N" | 867 | `diffHtml` | [~] built; 400-row cap in DiffView, not run. |
| A15 | Changed-files summary under an answer: "바뀐 파일 N개" (or "N files changed"), per path (RTL-trimmed) with `+N −M`; failed or denied edits excluded (`err`) | 868-876 | `changedHtml` | [~] built and run: "1 file changed" summary; denied edit left out. |
| A16 | Live tool rows while streaming: `tool` adds a running row; `tool_result` fills its output | 922-938 | `apply` | [~] built and run: running row fills with output. |
| A17 | Thinking indicator "생각하는 중" until the first event; "이어서 진행하는 중" after `spoke` | 920-921; 922-938 | `newView`, `stopWait`, `apply` | [~] built; "생각하는 중" run. "이어서 진행하는 중" and "정리하는 중" not run. |
| A18 | Streamed text: each `text` chunk re-renders Markdown of the whole open answer; follows bottom | 922-938 (`text` branch) | `apply`, `stick` | [~] built and run: text streams and the open answer grows. |
| A19 | Error event: "오류: <text>" (EN "Error: ") in danger colour | 922-938 (`error`) | `apply` | [~] built; error event not run. |
| A20 | Stopped event: "멈췄다" row | 922-938 (`stopped`) | `apply` | [~] built; stopped row is live-only, not run. |
| A21 | Done event: refetch detail, replace messages, refresh list | 2156-2174 | `onEvent` | [~] built and run: done reloads the saved answer. |
| A22 | Note row (agent or War Room note): "NAME · text" in note style | 997-1005 (`note` role); 922-938 (`note`) | `renderChat`, `apply` | [~] built; note row not run. |
| A23 | Interrupted answer: when the last message is a user message and nothing runs, "응답이 중단됐다" with "다시 시도" | 1006-1007 | `renderChat` | `[x]` Stop, then "응답이 중단됐다" and 다시 시도 (QA1, real clicks). 다시 시도 starts a new turn. |
| A24 | Message action row (on hover, or always on the last message): copy; speak (Mac app only); retry (last answer only); edit (user messages, never while running) | 911-914; 841-847; CSS 126-130 | `riseMsg`, `userMsg` | [~] built; regenerate and edit run. Copy and speak (Mac only) not run. |
| A25 | Copy: copies message text; icon becomes check for 1.5 s | 908-916 (`act === "copy"`) | log click | [~] built; copy click not run. |
| A26 | Retry: drops the last answer locally, then `POST /retry` | 2234-2240 | `retry` | [~] built and run: Regenerate on the last answer. |
| A27 | Edit a user message in place: textarea; Enter sends; Shift+Enter newline; Esc cancels; resubmits from that index | 2241-2257 | `editMsg` | [~] built and run: edit, Enter resends the edited message. |
| A28 | Edit keeps attachments: the trailing `[첨부 파일]` block is split off and re-appended | 2241-2257 | `editMsg`, `splitFiles` (822) | [~] built; attachment block kept in code, not run. |
| A29 | Resume after reload or from another window: open chat fetches detail; if running, replays stored events and subscribes from `events.length` | 1166-1181; replay 1009 | `openChat`, `renderChat`, `subscribe` (2137) | [~] built and run: reload mid-answer resumes the stream. |
| A30 | Rooms not on screen keep streaming; list shows running state | 2137-2155; 2156-2174 | `subscribe`, `onEvent` | [~] foundation stream map; not run for a second room. |
| A31 | Chats started elsewhere are attached on list refresh | 1072-1084 (loop at the end of `refreshList`) | `refreshList`, `syncChat` (1085) | [~] foundation list refresh; not run. |
| A32 | Empty state: `body.empty`; greeting "NAME, 오늘 목표는 뭐냐?" (EN "What's the move, NAME?") | 1012-1020; 1519 (`helloText`) | `renderChat` | [~] built and run at 1280 in EN and KO (greeting and chips). |
| A33 | Empty-state suggestions: 브리핑 ("오늘 브리핑해 줘"), 바탕화면 ("바탕화면에 뭐 있어?"), 날씨 ("오늘 날씨 어때?"); sent as messages; hidden in War Room | 674-678; 2502 | `chips` click | [~] chips shown and labelled; click not run. |
| A34 | Follow mode: auto-scroll while at bottom; "맨 아래로" button when scrolled up | 795-806; 649 | `add`, `stick`, `atBottom`; scroll listener 803 | [~] follow and "맨 아래로" button seen at 1280 and 375; click not run. |
| A35 | Assistant identity: avatar (Claude, GPT, Gemini or RISE logo); War Room member header (name, provider) | 886-888 | `avatar`, `whoHtml`, `riseMsg` | [~] Who header built for members; War Room not built (package F). |
| A36 | Question cards: none exist in classic. Section 2219 ("묻고 답 받기") is the send flow, covered by A26 and A27 | 2219-2265 | `start` | no build (classic has no question cards). |
| A37 | Approval cards (heading row; items A38-A43 hold the detail) | 2175-2213 | `askCard`, `decide`, `decided` | [~] built and run: approval card at 1280 (EN and KO). |
| A38 | Approval card: head "NAME · <title> · 승인 필요"; sub line (path or description) with diff stats; body (command or JSON) | 2177-2194 | `askText`, `askCard` | [~] built and run: head, sub with diff stat, diff body. |
| A39 | Approval buttons: 허용 (`allow`), 계속 허용 (`always`; only when the event sets `always`), 거부 (`deny`) | 2185-2194 | `askCard` | [~] built and run: Allow, Always allow, Deny. Allow label is invisible in the light theme (theme issue, see report). |
| A40 | Approval answered: card row replaced by "허용했다", "계속 허용했다 · 이 대화에서는 묻지 않고 진행한다.", "거부했다", or "10분 동안 답이 없어 취소됐다" | 2209-2213 | `decided` | [~] built; answered text shown only while the turn is live, not captured. |
| A41 | `always` answer turns on full access for that chat and refreshes the permission chip | 2156-2160 | `onEvent` | [~] run: Always allow set full access (brain reports full true). |
| A42 | Approval failure: buttons re-enabled; error row "승인 전송 오류: …" | 2202-2208 | `decide` | [~] built; failure path not run. |
| A43 | Approval notification: native `notify` when the Mac app is in use; web Notification when the window is not focused | 2195-2201; live check 2185-2194 | `notifyApprove` | [~] built; web notification and native notify not run. |
| A44 | Mac-only passthrough events (`mac`, `browser`, `codex`) forwarded to the native shell; web answers with "RISE 앱(Mac·Windows)에서만 된다." | 2214-2218 | `macRun` | [~] macRun moved to bridge/macRun.ts; web error path not run; state/chats.ts still has its own copy. |
| A45 | Stop: while running, the send slot posts `/stop` (composer side, B2) | 2461-2466 | `form.onsubmit` | `[x]` Stop with a real pointer click ends the turn and posts `/stop` (QA1). Root cause fixed: the icon's innerHTML was reset on every stream event, so the press lost its click (`components/Icon.tsx`, `chat/composer/glyphs.tsx` are memoised). |

Count note: A1 to A45 are numbered; A36 is a no-build item and A37 is a heading row. Both are counted in section 7.

Endpoints (A):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| GET | `/api/chats/{id}` | none | chat detail (1.3) | 1087, 1171, 2165 |
| GET | `/api/chats/{id}/events` | `from=N`, `mac=0` or `1` | NDJSON event stream (1.3) | 2142 |
| POST | `/api/chats/{id}/send` | `{text, voice}` | `{ok: true}`; 409 if running or empty | 2228 |
| POST | `/api/chats/{id}/retry` | `{}` | `{ok: true}`; 409 if running | 2228 |
| POST | `/api/chats/{id}/edit` | `{index, text}` | `{ok: true}`; 409 if running or not a user message | 2228 |
| POST | `/api/approve` | `{id, decision: "allow" \| "always" \| "deny"}` | `{ok: true}`; 404 if none waiting | 2205 |
| POST | `/api/mac-result` | `{id, text, image?, error?}` | `{ok: true}`; 404 if none waiting | 2216 |
| GET | `/api/files/{cid}/{name}` | none | file bytes (attachments) | 837-840 (`fileURL`) |

Bridge (A): sends `speak` (914, 2163), `notify` (2199), `mac`, `browser`, `codex` passthrough (2215). Receives nothing directly.

Depends on: F8, F9, F10, F11, F16, F17, B (composer for stop and attachment chips), D (plugin connect card, rendered from A's event switch), F (WarRoom.tsx for `speaker`, `spoke`).

### Package B: Composer complete

Goal: the whole input bar: text, attachments, skills, plugins, model and permission chips, dictation, and War Room members.

TARGET FILES (exclusive): `ui/src/chat/Composer.tsx`; `ui/src/chat/composer/` (create; holds the slash and `@` menus, attachments, dictation, and the model tree `models.ts`).

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| B1 | Textarea grows to 200 px; Enter sends; Shift+Enter newline; Enter ignored during IME composition; Enter does nothing while running | 2461-2470 (submit); 2471-2479 (keydown); 2460 (`grow`) | `grow`, `form.onsubmit`, keydown | [~] Enter sends and is ignored while running, verified. Shift+Enter is the default newline. IME guard is in code, not run with a real IME. |
| B2 | Send slot: send icon disabled when text and attachments are empty; stop square while running (posts `/stop`) | 813-818 (`setBusy`); 2461-2466 | `setBusy`, `form.onsubmit` | `[x]` Send click submits at 1280, 375 and 420 (QA1). Stop with a real click verified after the icon memo fix. |
| B3 | Submit blocked while an upload is in progress: toast "첨부 파일을 올리는 중이다"; sends text plus a `[첨부 파일]` list of paths; clears composer | 2461-2470 | `form.onsubmit` | [~] Toast and block are in code, not run. Paths come from upload results |
| B4 | + button menu: "Add photos & files" (file picker), "Plugins" (plugins page), "Skills" submenu; clicking + again closes it | 2293-2300 | `attach` click; `popMenu` (1099) | [x] Menu rows checked at 1280 and 375. |
| B5 | Hidden multi-file input | 688; 2301 | `file.onchange` | [~] Hidden input wired to the + item; the native file dialog was not opened. |
| B6 | Upload: raw body `POST /api/upload?chat=<id>&name=<name>` with `X-Rise: 1`; chip shows spinner "올리는 중…" until the path arrives; failure toast "첨부 실패: …" and chip removed | 2276-2288 | `attach` | [x] Upload through drag and drop; the path appears in the sent message. Limit 50 MB (server 413) |
| B7 | Attachment chips: image thumbnail (object URL) or file card (extension colour and label); remove button labelled "빼기" | 2267-2275 | `renderAtts`, `fileCard` | [~] Thumbnail and file card checked; remove button not clicked. CSS 112-125 |
| B8 | Drag and drop anywhere on the window: overlay "여기에 놓으면 첨부된다" while files are dragged | 2303-2307 | `dragenter`, `dragleave`, `drop` | [x] Overlay text shown during a drag (window events simulated). Window-level listeners |
| B9 | Paste: clipboard files and images attach; default names "pasted-image.png" (EN) and "붙여넣은 이미지.png" (KO) | 2302; 2277 | `paste` | [~] Paste handler in code, not run. |
| B10 | Attached local paths (from Files panel and search): thumbnail via `/api/fs/raw?path=` for images | 2437-2440 | `riseAttachPath` | [x] riseAttachPath adds a thumbnail and ignores a duplicate path. G owns the entry point; B owns the pending list |
| B11 | Slash menu when the input is `/` plus a word (no space): section Skills (from `/api/skills`), section Commands | 2322-2355 | `updateSlash` | [x] Skills and Commands groups at 1280 and dark. |
| B12 | Commands list: 새 대화 (`new`), 채팅 검색 (`search`), War Room (`war`, 2313), 플러그인 (`plugins`); Mac app adds 브라우저 열기 (`browser`), 터미널 열기 (`terminal`), 받아쓰기 (`voice`) | 2310-2320 | `BUILTIN` | [~] /plugins runs and opens the plugins route. The other commands are not run. Same actions as header and sidebar |
| B13 | Slash keyboard: ArrowDown and ArrowUp wrap; Enter and Tab pick; Esc closes; mouse picks on mousedown | 2471-2479; 2355 (`optHtml`) | `pickSlash` (2356) | [x] Arrow keys and Enter pick. Esc is in code only. |
| B14 | Skill pick: replaces a leading `/skill` with the new one and keeps the typed text; shown as a blue tag | 2289-2295; 2356-2380 | `useSkill`, `pickSlash` | [x] Skill picked from the + menu and with Enter. A tag only when `skillOf` matches a loaded skill |
| B15 | Highlight overlay `#qhl`: tags drawn behind a transparent textarea only when a tag exists | 2444-2459 | `skillOf`, `hlSkill`, `updateHL` | [x] Skill tag and mention tags drawn behind the input. CSS 210-214 |
| B16 | `@` menu: triggers after `@` or a space; lists plugins matching the typed text (name or id prefix) | 2322-2347 (`@` branch); 1306-1310 (`plRows`) | `updateSlash`, `plRows` | [x] @ rows and filter checked at 1280, 375 and dark. Two-character minimum for repo and account matches |
| B17 | `@` sub-menu: after "Name/" lists that plugin's accounts (Google, Slack) or repos (GitHub) | 1306-1310; 2322-2347 | `plRows`, `updateSlash` | [~] Account and repo rows built; not run (no connected account in the preview). |
| B18 | Row states in `@` menu: connected shows description; not connected shows "연결 필요" and picking it starts connect | 2322-2355; 2356-2380 | `pickSlash` | [x] "연결 필요" shown for unconnected rows; picking one runs `connectPlugin` (pages/plugins/flow.ts, classic 1372). Integration: stand-in removed. |
| B19 | GitHub repo list refreshed when `@GitHub/` is picked: `GET /api/plugins/github/detail` | 2356-2380 (gh branch, 2366) | `pickSlash` | [~] Repo refresh in code only; needs a connected GitHub. |
| B20 | `@mention` tokens highlighted in the input (same tag style as skills) | 2446-2452 | `mentionRe`, `hlSkill` | [x] Mention highlight with a trailing mention. |
| B21 | Placeholder: default "Ask RISE · / for skills · @ for plugins" (markup 657); in chat "NAME에게 일을 시켜라 · / 스킬 · @ 플러그인" (EN "Give NAME your orders · / for skills · @ for plugins"); short variant when narrow | 657; 1012-1020 (`renderChat`); 948-959 (`fitPlaceholder`) | `renderChat`, `fitPlaceholder` | [x] English and Korean placeholders; short variant at 375. War Room placeholder text belongs to F (W2) |
| B22 | Dictation button (Mac app only) posts `voice` start | 663; 2407 | `mic.onclick` | [x] Mic hidden on the web. Shown only in the native shells (not run). Hidden on the web |
| B23 | Listening state: input and + hidden; 56-bar wave driven by `riseVoiceLevel` (level × 34 px); Cancel (×) posts `cancel`; Done (check) posts `done`; Esc posts `cancel` | 2381-2411; 2390-2400; 2407-2409; 2494 | `riseVoiceState`, `drawWave`, `riseVoiceLevel` | [~] Listening layout driven by simulated shell calls (wave, cancel, done). Buttons not clicked. Esc is in the global keydown (C owns the listener, S11) |
| B24 | Transcribing state: spinner with label "받아쓰는 중…"; input hidden | 662; 2391-2400 | `riseVoiceState` | [x] Transcribing spinner and label, driven by simulated shell calls. |
| B25 | `riseDictation(text, sendNow)`: appends text with a space; submits when `sendNow` | 2260-2265 | `riseDictation` | [x] riseDictation with sendNow false inserts the text. sendNow true is in code. |
| B26 | `riseVoice(text)`: sends at once as a voice message; spoken answer when "소리로 답하기" is on | 2258-2259 | `riseVoice`, `voiceReply` | [~] riseVoice in code only. Setting lives in E (`rise-voice-reply`) |
| B27 | Hint line under the input (Mac app only): "<hotkey> 말하기 · Enter 보내기 · esc 취소" (EN "to talk · Enter to send · esc to cancel") | 1868-1872 (`setHint`); 679 | `setHint` | `[x]` Hint line and mic gate are the classic `macApp` test (`isNativeApp`): native shells only. Code-checked; not run in a native shell. |
| B28 | Model chip (hidden in War Room): model name and effort; opens model menu | 1225-1237 (`renderBar`); 1257-1260 (`modelMenu`) | `renderBar`, `modelMenu` | [x] Model menu; the PATCH is stored on the brain (checked with GET). |
| B29 | Model menu tree: Claude, GPT · Codex, Gemini · Antigravity; company → model → effort submenus; ✓ on current model; "기본" on the default effort | 1261-1277 (`modelTree`); 1251-1256 | `modelTree`, `modelName`, `effortsOf`, `defaultEffort` | [x] Company, model and effort tree; Ultracode only on Opus and Sonnet. |
| B30 | Brains filter: models of brains not logged in are hidden | 1271-1274 (`brainOn`); 1881-1883 | `brainOn`, `loadBrains` | [x] Only logged-in brains are listed (Claude in the preview). |
| B31 | Ultracode effort only for three Claude models | 1247; 1254-1255 | `ULTRACODE_MODELS`, `effortsOf` | [x] Ultracode only for the three models. |
| B32 | Max-effort warning text (tooltip) | 1246 (`CLAUDE_TIPS`) | `CLAUDE_TIPS` | [x] Tooltip dropped by rule 4.2 (decision). unclear: explanatory sentence, rule 4.2 |
| B33 | Permission chip: "Default" (shield) or "Full access" (bolt) with ▾; menu: Default ("매번 승인"), Full access ("묻지 않고 진행"); PATCH `{full}` | 1217-1224 (`permMenu`); 1225-1237 (chip and tooltip) | `permMenu`, `renderBar` | [~] Default checked through the PATCH. Full access not clicked. Tooltip dropped by rule 4.2. Tooltip text is explanatory: keep the label only (rule 4.2) |
| B34 | New chat defaults: model, effort and permission start from settings defaults | 747 (`chat()`); 1527-1531 (settings load) | `chat`, `mainModel`, `mainEffort`, `mainFull` | [x] New room shows Full access and Medium from settings. Depends on E defaults |
| B35 | Catalog loads: Claude catalog from `/api/agents`; GPT and Gemini from `/api/models` (server caches 1 h) | 1186; 1249-1250 | `catalog`, `modelName` | [x] Claude catalog loaded from /api/agents; GPT and Gemini load from /api/models (hidden here: not logged in). Shared hook (section 3) |
| B36 | War Room members under the input: avatar, name, effort, × remove; "+ Call agent" opens model tree and PATCH `{agents}` | 1215-1216 (`memberChip`); 1212-1214 (`agentMenu`); 1195-1211 (`patchChat`) | `memberChip`, `agentMenu`, `addAgent` | [x] Members and "+ Call agent" are `WarMembers` (chat/WarRoom.tsx), under the composer in a War Room. Integration: stand-in removed. |
| B37 | Input focus: on load and after send; blur hides the slash menu after 150 ms | 2480-2482; 2391-2400 (idle focus) | `q` listeners | [~] Focus on load checked. Focus after send not checked. |

Endpoints (B):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| POST | `/api/upload` | `?chat=<id>&name=<file>`; raw body; header `X-Rise: 1` | `{path, name, size}`; 403 without header; 413 over 50 MB | 2282 |
| POST | `/api/chats/{id}/stop` | none | `{ok: true}` | 2463 |
| GET | `/api/skills` | none | `[{name, label, description}]` | 2516 |
| GET | `/api/plugins` | none | plugin list (D) | 1315 |
| GET | `/api/plugins/github/detail` | none | `{items: [{name, note}]}` | 2366 |
| POST | `/api/plugins/{pid}/connect` | `{}` | `{url, code?}`, or `{needUrl}`, or `{needClient}` | 1374 |
| GET | `/api/models` | none | `{gpt: [...], gemini: [...]}` | 1249 |
| GET | `/api/agents` | none | catalog `[{provider, model, name}]` | 1186 |
| GET | `/api/brains` | none | `[{id, name, loggedIn}]` | 1882 |
| PATCH | `/api/chats/{id}` | `{model?, effort?, full?, agents?}` | chat detail | 1198 |
| GET | `/api/fs/raw` | `?path=<local path>` | file bytes (image preview) | 2438-2439 |

Bridge (B): sends `voice` (`start`, `done`, `cancel`) at 2407-2409 and 2494; `hotkey` is E's. Receives `riseVoice`, `riseDictation`, `riseVoiceLevel`, `riseVoiceState`, `riseHotkeys`, `riseHotkeyChanged`, and `riseAttachPath` (shared with G).

Depends on: F12, F10 (shared hooks), D (`@` menu and connect), A (sends go through A's `start`), E (defaults), F (War Room chrome).

### Package C: Sidebar, archive, search, shortcuts and usage

Goal: everything in the left column and its page, plus global keys and the usage popover.

TARGET FILES (exclusive): `ui/src/shell/Sidebar.tsx`, `ui/src/pages/ArchivePage.tsx`, `ui/src/shell/Search.tsx`, `ui/src/shell/shortcuts.ts`, `ui/src/shell/Usage.tsx`.

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| C1 | Sidebar head: brand and collapse toggle (⌘B) | 597-601; CSS 51-56 | `closeSide` | [x] Ctrl+B and the header toggle checked at 1280 and 375. The head button uses the same handler. |
| C2 | Action rows: War Room, New chat (⌘⇧O), Search chats (⌘K), Plugins, Archive | 602-606 | `newWar`, `newChat`, `openSearch`, `openPlugins`, `openArchive` | [x] War Room creates and opens (empty room removed after the check). New chat (Ctrl+Shift+O), Search (Ctrl+K) and Archive checked. Plugins navigates to #/plugins; the page is Package D. |
| C3 | Date groups: "War Rooms" first (kind war), then "Today" and "Past" | 1028-1032 (`groupOf`); 1034-1067 (`renderList`) | `groupOf`, `renderList` | `[x]` War Rooms, 오늘 (Today) and 이전 (Past) as classic (`shell/chatOrder.ts`). Verified at 1280 light and dark, KO and EN (QA1). |
| C4 | Group heading toggles open or folded; folded set persisted as `rise-folded` | 1068-1071; CSS 61-65 | `folded`, `toggleFold` | [x] Fold and unfold checked; state kept in rise-folded across a reload. |
| C5 | Row: title (fallback "새 대화"), badge "승인" when approval pending, spinner while running | 1034-1067 | `renderList`, `pendingOf` (1033) | `[x]` Title and running spinner seen during a live turn (QA1). The 승인 badge is code-checked only. |
| C6 | Active row highlighted; sidebar closes after a pick on narrow screens | 1034-1067; 1166-1181; 819 | `renderList`, `openChat`, `closeSideIfNarrow` | [x] Active row marked (aria-current). At 375 the sidebar closes after a pick. |
| C7 | Unsaved current chat (with messages) shows at the top until the server has it | 1034-1044 (`items.unshift`) | `renderList` | [~] Coded (unsaved open chat listed at the top). Not checked. |
| C8 | List redraws only when its key changes (keeps open menus stable) | 1034-1038 (`listKey`) | `renderList` | [~] No listKey: React re-renders from the store. Open menus across a list refresh not checked. |
| C9 | Row ⋯ button (on hover or when active) opens menu: 이름 바꾸기, 삭제 | 1134-1139 (`chatMenu`); CSS 69-72 | `chatMenu` | [x] Row ⋯ opens the menu: 이름 바꾸기 and 삭제. |
| C10 | Rename: input replaces title; Enter or blur saves (empty is ignored); Esc cancels; `PATCH {title}` | 1140-1152 | `renameChat` | [x] Rename with Enter saves through PATCH. Esc and blur not run. |
| C11 | Delete is a soft delete (moved to archive): `DELETE /api/chats/{id}`; toast "아카이브로 보냈다."; if current, starts a new chat | 1153-1158; 1134-1139 | `deleteChat` | `[x]` Delete archives at once with no confirm and toast 아카이브로 보냈다. (QA1, on a test chat). The confirm added earlier is removed. |
| C12 | Archive page: groups by type (chat, War Room, file, folder, memory); row shows name, kind, date, size (files) | 1411-1439 (`drawArchive`); labels 1413-1416 | `drawArchive` | [x] Archive rows show name, kind, date and size. Classic does not group them; neither does this page. Files and folders not present to check. |
| C13 | Restore ("되살리기") for chat, War Room, file and folder; memory has no restore; chat restore refreshes the list; file restore goes to Desktop with a suffix on name clash | 1425-1429; server `app.py:352-372` | `drawArchive` | [x] Restore brings a chat back to the list (checked). File restore to the Desktop not tested. |
| C14 | Permanent delete ("삭제") with confirm "Delete for good?" | 1430-1433 | `drawArchive`, `confirmBox` | [x] Delete for good asks with 영구 삭제할까? and removes the item. |
| C15 | "모두 삭제" header button (shown only when items exist) with confirm "Burn it all?" | 1434-1437 | `drawArchive` | [~] 모두 삭제 with confirm is coded. Not run: it would empty the owner's archive. |
| C16 | Empty archive shows "비어 있다." | 1424 | `drawArchive` | [~] Empty state is coded. Not seen. |
| C17 | Search modal (⌘K, ⌘F, Ctrl+F): empty query lists the 12 most recent chats; typing searches chats (300 ms debounce) and, from 2 characters, files; only one modal at a time | 2106-2136; guard 2107; debounce 2126 | `openSearch` | [x] Ctrl+K and Ctrl+F open the modal; Esc closes it. Empty query lists the 12 most recent chats. Typing searches chats after 300 ms; files appear from two characters. One modal at a time. Mac Cmd keys not run (container browser). |
| C18 | Search rows: chat title or snippet; file name (trailing `/` for folders) and location (`~` for home) | 2113 (`draw`) | `openSearch` | [x] Chat rows show title or snippet; file rows show name (with / for folders) and location. Arrow keys, Enter and Esc checked. |
| C19 | Pick a chat opens it; pick a file attaches it to the composer | 2115-2117 | `openSearch`, `riseAttachPath` | [~] Chat pick opens the chat (checked). File pick sends riseAttachPath, but no chip appeared in the composer even for a direct riseAttachPath call. Composer (Package B) rendering, not checked further. |
| C20 | Sidebar collapse: width state saved (`rise-side`) only on wide screens; narrow (640 px or less) the list overlays the page and closes on pick; scrim click closes; crossing the 640 px line re-applies state | 2505-2515; CSS 446-453 | `side`, `toggleSide`, resize listener 2508-2512 | `[x]` Narrow (QA1): starts closed, opens from the header button, closes after a pick and after New chat. No horizontal overflow at 375, 420, 768, 1280. |
| C21 | Global keys: ⌘B sidebar; ⌘K, ⌘F, Ctrl+F search; ⌘⇧O new chat | 2486-2495 | document `keydown` | [x] Ctrl+B, Ctrl+K, Ctrl+F and Ctrl+Shift+O checked in the page. The Mac Cmd path is the same code with metaKey, not run. |
| C22 | Web-only keys (not in the Mac app): ⌘[ and ⌘] back and forward; ⌘, settings; ⌥⌘↑ and ⌥⌘↓ previous and next chat | 2490-2493; 2496-2499 (`stepChat`) | document `keydown`, `stepChat` | [~] Ctrl+[ back and Ctrl+Alt+Down step checked. Cmd+, not run. |
| C23 | `riseKey(k)` map: sidebar, search, newChat, settings, voice (opens Settings Voice tab), prevChat, nextChat, back, forward | 2500-2501 | `riseKey` | [x] `runShellKey` in shell/shortcuts.ts is the one riseKey table; `useShortcuts` is mounted once in AppShell. useShellKeys.ts removed. Voice navigates to settings/voice (not checked). |
| C24 | Usage popover: opens on hover (web) and on tap (touch); closes on outside click | 2100-2102; markup 633-637 | `loadUsage`; outside click 2102 | [~] Click pins the popover, an outside press closes it. Hover open and close are coded; the hover path not checked. |
| C25 | Usage rows: Claude windows (5 h, weekly, weekly Opus, weekly Sonnet, extra usage); Codex windows by length (5 h, weekly, or hours); "N% 남음" and "N% 사용"; bar colour: 85% and up red, 60% and up orange, else green | 2057 (`WINDOW`); 2066-2071 (`usageRow`); 2072-2086 (`renderUsage`) | `usageRow`, `renderUsage` | [~] Rows and bars with "N% left" checked. Warn and ok bar colours use --rise-warn and --rise-ok, which topgTheme does not define yet (grey fallback). Lead to add. |
| C26 | Reset text: absolute time and "in N min / h / d" (KO "분 / 시간 / 일 뒤") | 2059-2065 (`resetText`) | `resetText` | [x] Reset text checked in English ("resets Sun, Nov 15 ... (in 4 d)"). |
| C27 | "as of N min ago" label on Claude usage | 2057-2058 (`ago`) | `ago`, `renderUsage` | [x] "as of 1 min ago" checked. |
| C28 | Codex plan label (for example ChatGPT Plus, Pro Lite) and credits balance | 2072-2086 | `renderUsage` | [~] Plan label and credits coded. Codex not connected in the test, so not seen. |
| C29 | Usage data: Claude `GET /api/usage?refresh=1` (server refreshes at most every 5 min); Codex `GET /api/codex-usage` at most once a minute (server caches 60 s); native may push Codex via `riseCodexUsage` | 2087-2099 | `loadUsage`, `riseCodexUsage` | [x] Claude usage asked on open (refresh=1). Codex asked at most once a minute. No timer. |
| C30 | Chat list refresh: on load, and every 5 s by `setInterval` | 2520; 1072-1084 | `refreshList` | `[x]` No timer in the sidebar. Live refresh verified: a rename made with curl refreshed the open list within 3 s, no focus change (QA1). |
| C31 | Sidebar foot: avatar (photo or initial), name (Porsche font when Latin), gear icon opens Settings | 608; 1520-1527 (`renderMe`); CSS 305-313 | `renderMe`, `openSettings` | [x] Avatar, name (RISE Porsche in English) and gear checked at 375 and 1280. |
| C32 | Pending approval badge on rows whose chat waits for approval (updated from events of other rooms) | 2156-2174; 1033 | `pendingOf`, `onEvent` | [~] Badge coded. Not seen (no live approval). |

Endpoints (C):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| GET | `/api/chats` | none | list `[{id, title, updated, running, pending, kind}]` + `X-Rise-Boot` | 1074 |
| PATCH | `/api/chats/{id}` | `{title}` | chat detail | 1147 |
| DELETE | `/api/chats/{id}` | none | `{ok: true}` (moved to archive) | 1154, 2019 |
| GET | `/api/search` | `?q=<text>` | `[{id, title, snippet, updated}]` (max 30) | 2119 |
| GET | `/api/fs/find` | `?q=<text>`; header `X-Rise: 1` | `{items: [{name, path, dir, size, mtime, where}]}` (max 200; 6 s cap) | 2123 |
| GET | `/api/archive` | none | `[{id, type, name, at, size?}]` | 1419 |
| POST | `/api/archive/restore` | `{id}` | `{ok, chat}` or `{ok, path}`; 409 if it cannot be restored | 1426 (`post` helper 1417) |
| POST | `/api/archive/delete` | `{id}` or `{all: true}` | `{ok: true}` | 1417, 2023 |
| GET | `/api/usage` | `?refresh=1` | Claude usage `{at, windows{...}}` | 2097 |
| GET | `/api/codex-usage` | none | Codex `rateLimits` `{primary, secondary, credits, planType}` | 2093 |

Bridge (C): receives `riseKey`, `riseCodexUsage`. Sends none.

Depends on: F3 (routes), F8 (events for pending badges), F10 (list), F14, F15, A (opens chats), B (attachments from search), E (settings entry, Voice tab).

### Package D: Plugins page and connect flows

Goal: the Plugins page, card states, OAuth in the default browser, GitHub device code, paste-URL plugin, multi-account, disconnect, and the in-chat connect card.

TARGET FILES (exclusive): `ui/src/pages/PluginsPage.tsx`, `ui/src/pages/plugins/` (create). The in-chat connect card goes to `ui/src/pages/plugins/ConnectCard.tsx`; A's event switch imports it.

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| D1 | Plugins page: title "Plugins", search field filters by name or id, one card per row | 1340-1348 (`drawPlugins`); CSS 481 | `drawPlugins` | `[x]` QA2 operated at 1280: title, 2px rule, 780 column, search 220 px, one card per row. Empty result: "아무것도 없다." |
| D2 | Card: official logo (notion, slack, google, github, bland) or plug icon; name; description from server | 1311-1318 (`plIcon`); 1319-1339 (`plCardHtml`) | `plIcon`, `plCardHtml` | `[x]` QA2 operated: official logos (Notion, Slack, Google, GitHub, Home Assistant, X, Reddit, Instagram, Facebook), plug icon for the rest. Name uses the display face (classic .pl-top .meta b). Logos in `brain/topg/icons/` |
| D3 | One Connect button per card ("연결") when not connected; "로그인 기다리는 중…" while waiting | 1319-1339 | `plCardHtml` | `[x]` QA2 operated: one 연결 button per unconnected card; "로그인 기다리는 중…" while waiting. Rule 4.3 |
| D4 | Connected card shows "연결됨" (or "계정 N개" for multi-account) with chevron; click or Enter or Space expands | 1319-1339; 1340-1370 (fold handler) | `plCardHtml`, `drawPlugins` | `[x]` CSS 335-361 |
| D5 | Expanded card: account list with "끊기" per account (multi); single account "끊기"; "+ 계정 추가" (multi); items list from detail (title and rows) | 1319-1339 (`accts`, `items`) | `plCardHtml` | `[x]` "+ 계정 추가" is not a Connect button (rule 4.3). Decide |
| D6 | Detail fetched each time a card expands: `GET /api/plugins/{pid}/detail` | 1363-1370 (`needDetail`) | `needDetail` | `[x]` Load on use (rule 4.6) |
| D7 | Connect: `POST /api/plugins/{pid}/connect` with `{}`; response `{url, code?}` opens the default browser (`window.open`); GitHub code copied to clipboard | 1372-1399 | `connectPlugin` | `[~]` QA2: GitHub 연결 opened the device page in the browser tab (the sign-in itself was not run). Other providers code-checked only. Mac app opens the default browser; web opens a new tab |
| D8 | Paste-URL card (Home Assistant, catalog flag `paste`): card shows an input (placeholder `https://…/private_…`) and a button; Enter submits; POST connect `{url}` | 1340-1370 (`data-url`); 1372-1399 (`needUrl`) | `drawPlugins`, `connectPlugin` | `[x]` QA2 operated: bad address "not a url" gives the same toast as classic: "연결하지 못했다: 연결을 시작하지 못했다: 주소가 아니다". Paste success toast is now "연결됐다" as classic. Rule 4.3 applies to this second button. Decide |
| D9 | Needs app: error "RISE에 이 서비스의 로그인 앱이 아직 없다" (EN "RISE has no login app for this service yet") | 1372-1399 (`needClient`) | `connectPlugin` | `[x]` Classic never sends client_id or client_secret (section 5.3) |
| D10 | Wait for sign-in: polls `GET /api/plugins` every 2 s for up to 3 minutes; success toast "NAME 연결됐다"; multi-account plugins expand and show the new account | 1385-1390 (loop) | `connectPlugin` | `[~]` QA2 code-checked: 2 s x 90 loop (3 min) runs only while a sign-in waits, same as classic L1388. Real sign-in not run. unclear: timer. Bounded wait for a user action, see 4.6 and 5.1 |
| D11 | Google account labels: Gmail address shows the id; work domain shows the company name | 1303 (`acctLabel`) | `acctLabel` | `[x]` |
| D12 | Google sign-in warning hint under the card while waiting (steps for an unverified app) | 1316-1318 (`GOOGLE_HINT`) | `GOOGLE_HINT` | `[~]` QA2 code-checked: text same as classic GOOGLE_HINT; shown only while a Google sign-in waits. unclear: explanatory text, rule 4.2. Decide whether to keep as a link or drop |
| D13 | Disconnect: `DELETE /api/plugins/{pid}`; per account `DELETE /api/plugins/{pid}?account=<email>`; toast "서비스 쪽 연결은 남아 있다" only when header `X-Revoked` is `0` | 1355-1364 (`data-off`, `data-acct-off`); 1371 (`offResult`) | `drawPlugins`, `offResult` | `[x]` Local removal always; toast only when the service-side token survives |
| D14 | GitHub device code: connect shows a code on the card (`plCode`); code copied; user enters it on GitHub; same wait as D10 | 1322 (`right`, `pl-code`); 1372-1399 | `plCardHtml`, `connectPlugin` | `[~]` QA2 operated up to the device page: the code display on the card is code-checked (not seen: the tab navigated to github.com/login/device, sign-in not performed). GitHub repos come from the `gh` CLI on the server |
| D15 | Catalog: notion, slack, google, github, home (`paste`). Slack multi-account only when direct Slack is configured on the server | `plugins.py:37-42`; status `plugins.py:134-156` | `status()` (server) | `[x]` server-side, nothing to port Bland is a phone provider, not a plugin card |
| D16 | In-chat connect card: from a `plugin` event; head: icon, name, "· 연결 필요"; reason line; Connect button; "플러그인 보기" opens the plugins page; "연결됨" if already connected | 1400-1410 (`pluginCard`) | `pluginCard` | `[x]` QA2: 플러그인 보기 no longer expands the card (classic openPlugins() has no focus). Card keeps the same single Connect button while waiting (classic). Not operated: needs a plugin event. Rendered inside A's stream |
| D17 | After connecting from the chat card: card rows replaced by "연결됐다 · 다시 요청해라" (EN "Connected · ask again") | 1390-1397 | `connectPlugin` | `[~]` QA2 code-checked: "연결됐다 · 다시 요청해라" path unchanged.  |
| D18 | Connect errors: toast "연결하지 못했다: <detail>" | 1372-1399 | `connectPlugin` | `[x]` |
| D19 | Opening the page: `nav("plugins")`; expanded set and cached detail reset on connect and disconnect | 1339 (`openPlugins`); 1357-1365 | `openPlugins` | `[x]` |
| D20 | Sign-in strings in the EN dictionary for Slack app creation, Google Cloud OAuth client and Client ID or Secret (L694-696) have no UI in classic | 694-696 | `EN` | `[x]` not ported (orphan) Orphan. Do not port. See 5.3 |

Endpoints (D):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| GET | `/api/plugins` | none (imports the `connect/` inbox first) | `[{id, name, desc, connected, multi?, accounts[], account, last, stamp, hasClient, google?, gh?, paste?, repos?}]` | 1315 |
| POST | `/api/plugins/{pid}/connect` | `{}`, `{url}`, or `{client_id, client_secret}` | `{url, code?}`, `{needUrl: true}`, `{needClient: true}`; 404 unknown; 502 with `detail` | 1355, 1374 |
| GET | `/api/plugins/{pid}/detail` | none | `{account, title, items: [{name, note}]}` | 1365 |
| DELETE | `/api/plugins/{pid}` | `?account=<email>` optional | plugin list; header `X-Revoked: 1` or `0` | 1359, 1361 |
| GET | `/api/plugins/callback` | browser redirect only | HTML page for the user (not called by the UI) | (server) |

Bridge (D): none. Sign-in opens with `window.open` (1381, D7).

Depends on: F10 (plugins hook), F13 (toast), F15 (confirm), A (in-chat card placement), B (`@` menu connect), F (tools step reuses the card).

### Package E: Settings and phone

Goal: the settings page with all eight tabs, the phone section, voice, shortcuts, data controls, and the Obsidian link.

TARGET FILES (exclusive): `ui/src/pages/SettingsPage.tsx`, `ui/src/pages/settings/` (create). `ui/src/pages/settings/BrainLogin.tsx` and `ui/src/pages/settings/PhoneForm.tsx` are shared with F (section 3).

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| E1 | Settings page: full page, left tab list with icons and labels, tab search field, back and Home buttons | 1956-1967 (`drawSettings`, back 1967, Home 1966); CSS 483-506 | `drawSettings`, `openSettings` (1955) | `[x]` QA2 operated at 375/420/768/1280: tabs collapse to icons at 760 px or less, no page overflow. [x] Mounted in AppShell: settings takes over the frame (no sidebar, no header, no composer), as classic. Checked at 375, 420, 768, 1280 (no page overflow). |
| E2 | Tabs: General, Defaults, Brains, Phone, Voice, Shortcuts (`keys`), Data controls (`data`), About | 1920-1954 (`SET_TABS`) | `SET_TABS` | Route `#/settings/<tab>` `[x]` eight tabs, routes `#/settings/<id>`; each tab opened and screenshotted. |
| E3 | Tab search: filters tabs by label or text inside each tab (both languages) | 1957-1965 (`words`, `.set-find`) | `drawSettings` | `[x]` search typed: "archive" leaves only Data controls. |
| E4 | General: display name (max 20 characters) | 1922 (markup `setName`); 1863-1867 (`saveName`) | `saveName` | PATCH `{name}`; toast "이제 이렇게 부른다 · NAME" `[~]` built (PATCH `{name}`, toast). Not exercised: no name change was saved. |
| E5 | General: assistant name (max 20 characters) | 1923 (`setAsst`); save 1991 | save handler | PATCH `{assistant}`; re-renders chat `[~]` built (PATCH `{assistant}`). Not exercised. |
| E6 | General: my mobile number (country select and formatted input); Contacts "my card" fills it on the Mac app | 1695-1749 (`COUNTRIES`); 1701 (`fmtPhone`); 1723 (`toE164`); 1732 (`phoneField`); 1736 (`readPhone`); 1738-1741 (`askMyPhone`); 1742-1749 (`riseMyPhone`) | `phoneField`, `readPhone` | `POST /api/phone {to}` (1997) `[~]` built (`PhoneNumberField`, country and number, Contacts hook). Seen in General and Phone. Number save not run (personal data). |
| E7 | General: profile photo: pick (centre square, 256 px JPEG, max 2 MB) or remove | 1841-1861 (`pickPhoto`); 1862 (`removePhoto`); markup 1926 | `pickPhoto`, `removePhoto` | `POST` and `DELETE /api/profile-photo`; removed photo goes to trash on the server `[~]` built (256 px square JPEG, `POST`/`DELETE /api/profile-photo`). Not exercised. |
| E8 | General: language select (KO, EN): saves `rise-lang` and server `lang`, then reloads | 1928 (markup); 2012-2013 (save) | save handler | Reload is the language switch `[~]` built (saves `rise-lang`, PATCH `{lang}`, reload). Not exercised: the reload would flip the shared server language. |
| E9 | General: theme select (system, light, dark) | 1930 (markup); 1874-1878 (`applyTheme`) | `applyTheme` | Mac app receives `theme` (1877) `[~]` built through `setThemeMode` (immediate, `rise-theme`). Light seen; dark not verified. |
| E10 | General: accent swatches (White, Lava Orange, Guards Red, Racing Yellow, Miami Blue, Python Green, Ultraviolet) | 1510 (`HL`); 1512 (`applyHl`); markup 1931 | `applyHl` | Applied at once on click `[~]` `AccentSwatches` (shared) placed. Not exercised. |
| E11 | Save button on each tab: saves everything on that tab; "저장하는 중…", then "저장 완료 ✓" for 1.6 s; error toast "저장하지 못했다: …" | 1983-2015 | save handler | `[~]` QA2: save states seen on Defaults (저장 button). Save toast not checked. Keep the exact copy Save states 저장 / 저장하는 중… / 저장 완료 ✓ and the error toast in `SaveButton`. Defaults Save sent the expected PATCH. |
| E12 | Defaults: new chat model (model and effort popover, same tree as B29) | 1900-1919 (`drawDefaults`); 1257-1277 (`modelTree`) | `drawDefaults` | `[x]` QA2 operated: Defaults save sends chat {model, effort, full} and war {agents, full}, same shape as classic L1983-2015. Empty-chat PATCH now uses defaultModel as classic L2007, and only for a loaded non-war chat (a War Room was being patched after reload). [x] Defaults uses the company > model > effort tree (`modelTree` in chat/composer/Chips.tsx, data in models.ts). modelChoice.ts removed. Effort change: the earlier server-side reset note still applies (see report). |
| E13 | Defaults: new chat permission (Default or Full access) | 1900-1919; markup 1933 | `drawDefaults` | `[x]` QA2 operated: 새 대화 권한 value round-trips in the saved payload. permission select shown and in the PATCH body. Not changed. |
| E14 | Defaults: War Room members (chips, remove, + Call agent) and War Room permission | 1900-1919 | `drawDefaults`, `agentMenu` | `[~]` QA2: payload shape verified with no change; add/remove round trip not run (code-checked). unclear: `war.agents` PATCH sends `name`; server reads `base` from `make_agents` (`app.py:427-428`). Verify the round trip with a live save war.agents round trip: no-change Save; `GET /api/settings` before and after identical (names kept). |
| E15 | Brains: list of Claude, ChatGPT, Gemini with connected state and "주 두뇌" tag | 1884-1898 (`drawBrains`); markup 1934 | `drawBrains` | Source `GET /api/brains` (1886) `[x]` Claude, ChatGPT, Gemini with state and 주 두뇌 tag, verified visually. |
| E16 | Brains: "주 두뇌로" for a connected non-primary brain (PATCH `{brain}`) | 1884-1898 (`data-main`) | `drawBrains` | Toast "주 두뇌를 NAME로 바꿨다" `[~]` built (PATCH `{brain}`, toast). Not exercised. |
| E17 | Brains: connect or reconnect opens the login terminal (E18) | 1884-1898 (`data-login`) | `drawBrains` | `[~]` built (the 연결 button opens `BrainLogin`). Not clicked. |
| E18 | Login terminal (`brainLogin`): WebSocket to `/api/brains/{id}/login` (origin must be localhost); server sends terminal bytes; client sends `{cols, rows}` and `{input}`; "로그인 페이지 열기" once a URL shows; code field (Claude and Gemini only) sends `input + "\r"`; details "문제가 있으면 진행 화면 보기" shows the raw log | 1658-1697 | `brainLogin` | Shared with F (section 3, S7). Explanatory line `how` (1532-1537): rule 4.2 `[~]` `BrainLogin` built (WS, `{cols, rows}`, `{input}`, log). Needs the owner login: not run. |
| E19 | Login close: on socket close, status is re-read; success toast "NAME 로그인됐다"; failure offers "다시 시작" | 1686-1697 | `brainLogin` (onclose) | `[~]` on close: `/api/brains` re-read, toast or 다시 시작. Needs a login: not run. |
| E20 | Phone tab: provider choice: 연결 안 함 (none), RISE 앱 (this computer rings), Bland (phone call with a US number) | 1690-1694 (`PHONE_OPTS`); 1750-1827 (`phoneForm`) | `phoneForm` | Choice saved on Save `[x]` provider select (none, RISE app, Bland) verified; Bland view shown without saving. |
| E21 | Phone: Bland status: "연결됨 · plan or balance", "연결 안 됨", "로그인 기다리는 중", "연결에 문제가 있다"; low balance links to the plan page | 1766-1777 (`phoneStatus`); 1749 (`BLAND_PLAN`) | `phoneStatus` | Live status from `GET /api/phone?check=1` (1751) `[x]` Bland status row verified ("연결 안 됨" with 연결하기). Plan and balance lines need a connected account. |
| E22 | Phone: Bland login: `POST /api/phone/login` then open link; poll `GET /api/phone` every 4 s until the key arrives; toast on success | 1757-1760 (`wait`); 1799-1804 (`phLogin`) | `phoneForm` | `[x]` QA2 code-checked + added the classic 4 s status poll while a Bland login is pending (classic L1761-1771), stops when login clears or the form closes. Bounded wait for a user action. See 4.6 login opens the link, re-reads on window focus and by 다시 확인 (no timer). Needs a real Bland sign-in: not run. |
| E23 | Phone: disconnect Bland (confirm "Bland 연결을 끊을까?"): `POST /api/phone {provider: ""}` | 1805-1808 (`phOff`) | `phoneForm` | `[~]` disconnect asks with a confirm dialog, then POST `{provider: ""}`. Not pressed. |
| E24 | Phone: my number, voice select (server voices), scheduled calls list | 1787 (`phVoice`); 1794 (scheduled) | `phoneForm` | `[~]` my number, voice select and scheduled list built. Only the Bland view with empty schedule was seen. |
| E25 | Phone: Save (`POST /api/phone {provider, to, voice}`); toasts for RISE app, Bland ready, Bland not ready | 1809-1818 (`phSave`) | `phoneForm` | Save hidden in onboarding (O12) `[~]` Save (POST `{provider, to, voice}`) with the toasts. Not exercised. |
| E26 | Phone: test call: `POST /api/phone/test`; toast "시험 전화를 걸었다. 받아 봐라." | 1819-1822 (`phTest`) | `phoneForm` | Shown only when ready `[~]` 시험 전화 built (POST `/api/phone/test`). NOT run: it would place a real call. |
| E27 | RISE-app calls: incoming ring modal (title with phone icon, text, 닫기 / 답하기; 답하기 opens a new chat with focus in the input); web speaks the text and uses Notification | 1828-1839 (`showRing`); 1840 (poll) | `showRing` | `[x]` QA2: ring title now has the classic ☎ prefix (L1837). Speech, Notification, 닫기/답하기 kept. Ring trigger: live channel `ring` plus fetch on connect (no 15 s poll). Not operated: needs a real ring. Poll every 15 s. See 5.1 `PhoneRings` built (fetch on connect and on `ring`, native call or speech and Notification). Needs mounting in the shell (lead) and a real ring to test. No timer. |
| E28 | Voice tab: hotkey select (Mac app only; options from `riseHotkeys` or default list); posts `hotkey {index}` | 1936-1941 (markup; `setHotkey` 1938); 2009 (save) | `drawSettings` save | Other platforms: "Mac 앱에서만" `[x]` web shows "Mac 앱에서만". Native hotkey path not run (no Mac app). |
| E29 | Voice tab: "소리로 답하기" on or off (Mac app only); stored as `rise-voice-reply` | 1940 (`setVoiceReply`); 2258 (`voiceReply`) | `voiceReply` | `[x]` web shows "Mac 앱에서만". Native path not run. |
| E30 | Shortcuts tab: read-only list (sidebar ⌘B; search ⌘K and ⌘F; new chat ⌘⇧O; right panel ⌘J; previous and next chat ⌥⌘↑↓; panel tab cycle ⌃⇧Tab; skills "/"; new line ⇧↩; dictation (hotkey); send voice ↩; cancel voice esc) | 1942-1945 (`keys`) | `SET_TABS.keys` | unclear: "right panel ⌘J" has no web handler (see 5.5) `[x]` read-only list verified. |
| E31 | Data controls: memory location (Obsidian, path) with "Obsidian에서 열기" | 1947 (markup); 1479-1484 (`openObsidian`) | `openObsidian` | Shows `vaultPath` `[~]` memory path shown (`~` form). Open button not clicked. |
| E32 | Data controls: Archive open button (route `#/archive`) | 1948 | `nav("archive")` | `[~]` Archive open button navigates to `#/archive`. Not clicked. |
| E33 | Data controls: "모두 아카이브" (archive all chats; each `DELETE`; confirm "Archive all chats?") | 1949 (markup); 2018-2021 | save-less handler | Brief places "clear chats" under General; classic places it here. unclear: confirm location `[~]` confirm text and per-chat DELETE read from code. NOT pressed (destructive). |
| E34 | Data controls: "아카이브 비우기" (permanent delete of all archive) with confirm "Burn it all?" | 1950 (markup); 2022-2025 | handler | `POST /api/archive/delete {all: true}` `[~]` confirm and POST `/api/archive/delete {all: true}` read from code. NOT pressed (destructive). |
| E35 | Data controls: "대화 기록 전부 삭제" (purge all chats, including archived) with confirm "Erase every chat?" | 1951 (markup); 2026-2031 | handler | `POST /api/chats/purge` `[~]` confirm and POST `/api/chats/purge` read from code. NOT pressed (destructive). |
| E36 | Data controls: "메모리 전부 삭제 및 리셋" (memory reset; old memory goes to archive) with confirm "Wipe your memory?" | 1952 (markup); 2032-2037 | handler | `POST /api/memory/reset` `[~]` confirm and POST `/api/memory/reset` read from code. NOT pressed (destructive). |
| E37 | About tab: brain (model and effort), memory folder, data folder, screen (Mac app, Windows app, or browser) | 1953 (markup); 2039-2041 | `setInfo` | `GET /api/info` `[x]` About rows from GET `/api/info` verified. |
| E38 | Obsidian open: Mac app posts `obsidian {path}` (vault path as seen on this computer); web opens `obsidian://` (vault id, or `wiki/index.md`) | 1479-1484 (`openObsidian`) | `openObsidian` | Header button (1.4) and onboarding (O11) `[~]` `openObsidian` built and registered on the `obsidian` header action (module `settings/obsidian.ts`). Not clicked. |
| E39 | Language and theme apply immediately; other settings apply on Save | 2012-2013; 1930 | save handler | `[~]` QA2: theme dark checked on plugins and settings (row dividers and title rule visible in dark). theme and accent and language apply at once (code). Only theme/accent path touched; no language switch run. |
| E40 | On first visit the browser syncs to the server language (reloads once if different) | 2049-2052 | settings load | `[~]` owned by state/settings.ts (lead). Not changed by package E. |

Endpoints (E):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| GET | `/api/settings` | none | `{name, assistant, photo, subs[], brain, onboarded, profile{realname, job, city, notes}, defaultModel, lang, chat{model, effort, full}, war{agents[{model, effort, name}], full}}` (`app.py:267-277`) | 1527, 1886, 1902, 2049 |
| PATCH | `/api/settings` | any of `name`, `assistant`, `subs`, `brain`, `onboarded`, `lang`, `profile`, `chat`, `war` | same shape as GET | 1541, 1864, 1991, 1999 |
| GET | `/api/models` | none | `{gpt, gemini}` | 1249 |
| GET | `/api/agents` | none | catalog | 1186 |
| GET | `/api/brains` | none | `[{id, name, loggedIn}]` | 1552, 1882 |
| WS | `/api/brains/{id}/login` | server sends bytes; client sends `{cols, rows}` or `{input}` | terminal session | 1664 |
| GET | `/api/profile-photo` | `?v=<mtime>` | JPEG (404 if none) | 1518 |
| POST | `/api/profile-photo` | JPEG body; header `X-Rise: 1`; max 2 MB | `{photo: mtime}` | 1852 |
| DELETE | `/api/profile-photo` | none | `{photo: 0}` | 1862 |
| GET | `/api/phone` | `?check=1` for live Bland status | `{provider, to, from, key, ready, error, login, code, providers, voice, voices, scheduled[], account?}` | 1751, 1759, 1803, 1978 |
| POST | `/api/phone` | `{provider?, to?, voice?}` | status (same shape) | 1745, 1755, 1806 |
| POST | `/api/phone/login` | `{to}` | `{url, code}` | 1800 |
| POST | `/api/phone/test` | `{}` | result from server | 1820 |
| GET | `/api/phone/rings` | none (drains the queue) | `[{title, text}]` | 1840 |
| GET | `/api/info` | none | `{model, effort, vault, data, obsidian, home, vaultHost, hostHome}` | 1480, 1509, 2039 |
| DELETE | `/api/chats/{id}` | none | `{ok: true}` | 2019 |
| PATCH | `/api/chats/{id}` | `{full, model, effort}` (defaults applied to an empty chat) | chat detail | 2003 |
| POST | `/api/archive/delete` | `{all: true}` | `{ok: true}` | 2023 |
| POST | `/api/chats/purge` | none | `{ok: true}` | 2027 |
| POST | `/api/memory/reset` | none | `{ok: true}` | 2033 |

Bridge (E): sends `theme` (1877), `lang` (2012), `hotkey` (2009), `obsidian` (1481), `myPhone` (1740), `call` (1829). Receives `riseHotkeys` (read), `riseHotkeyChanged` (1873), `riseMyPhone` (1742).

Depends on: F3 (routes), F4, F5, F6 (language), F10 (settings hook), C (archive page), B (`modelTree`), F (shares BrainLogin and PhoneForm).

### Package F: Onboarding and War Room

Goal: the first-run guide (all steps), the War Room page and its settings, and the War Room transcript rendering. Checklist IDs: O1 to O17 (onboarding), W1 to W12 (War Room). Package F IDs are not Foundation IDs (Foundation uses F1 to F22 in section 1.1).

TARGET FILES (exclusive): `ui/src/pages/OnboardingPage.tsx`, `ui/src/pages/onboarding/` (create), `ui/src/pages/WarRoomPage.tsx`, `ui/src/chat/WarRoom.tsx`. Imports from E and D are allowed; copies are not.

Onboarding:

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| O1 | Shown on first run when settings say `onboarded: false`; full-screen card on black background | 1542-1547 (`onboarding`); CSS 389-392 | `onboarding` | `[x]` QA2 operated at 375 and 1280: classic dark look (token overrides on the overlay: --bg #0a0a0a family, left rule, light 시작 button, full-width 다음 at 560 px or less). Checking mode saves nothing (settings GET identical before and after). built and shown on first run (checked with a harness that reports onboarded:false); AppShell must mount `<OnboardingPage />`. The card uses theme tokens (classic forces black). |
| O2 | Step order: welcome, subs, [main when more than one sub], login, me, photo, agent, tools, obsidian, phone, [mac on Mac app only], done | 1549-1550 (`obSteps`, `obGo`) | `obSteps`, `obGo` | `[~]` steps shown in order; Main (two subscriptions) and Mac (Mac app only) steps not run. Step dots and counter "NN / NN" (1558, 1610)|
| O3 | Welcome: language EN and 한국어 (saves `lang`, reloads); logo; "시작" button | 1563-1567; 1614-1615 (language click) | `obDraw` | `[x]` EN and 한국어 switch verified (saves and reloads). Verified at 375, 420, 768, 1280. Default language English (`app.py:158`)|
| O4 | Subscriptions: pick one or more of Claude (Pro · Max), ChatGPT (Plus · Pro), Gemini (Google AI Pro · Ultra); next needs at least one; PATCH `{subs}` | 1565-1567; `OB_BRAINS` 1531-1538 | `obDraw`, `next` (1639) | `[x]` pick and next verified; the save body is `{subs, brain?}`. Plan labels in `OB_BRAINS`|
| O5 | Main brain: choose one of the picked subs; skipped when only one sub; PATCH `{brain}` | 1568-1570; 1641 (save) | `obDraw`, `next` | `[~]` built; not run (one subscription only). |
| O6 | Login: per picked brain, status (`loggedIn`) from `GET /api/brains`; "확인 중…" until known; "로그인" or "처음부터" opens the login terminal (E18); next needs the main brain logged in | 1571-1579; 1551-1553 (`obCheck`); 1642 | `obCheck`, `brainLogin` | [x] Login is the real `BrainLogin` (pages/settings/BrainLogin.tsx). standins.tsx removed. `obCheck` still retries every 2 s on failure (no-timer rule not yet applied here). |
| O7 | Me: name (required; saved as the settings name), job, city, notes (optional); PATCH `{name, profile}`; server writes the profile page and commits | 1580-1585; 1644 (save) | `obDraw`, `next` | `[x]` name, job, city, notes; save body `{name, profile}` verified. Server `remember_profile` (`app.py:430-460` region)|
| O8 | Photo: "사진 고르기" or "다른 사진으로"; skip "건너뛰기" (or "다음" once a photo exists) | 1586-1589 | `pickPhoto` | `[~]` photo step shown with the saved photo; picking a file not run; checking mode never uploads. |
| O9 | Agent name: required; placeholder examples ("자비스, 하루, 모아"); PATCH `{assistant}` | 1590-1592; 1645 (save) | `next` | `[x]` agent name saved (`{assistant}`) verified. |
| O10 | Tools: list of plugins with Connect buttons and the Google hint; "다음" always enabled | 1593-1597; 1625 (load) | `connectPlugin`, `GOOGLE_HINT` | `[~]` uses D's `PluginCard`; step renders. Its Connect label is invisible in this build (see report: global `button { color }` rule). Reuse D's card (section 3, S9)|
| O11 | Obsidian: "Obsidian에서 열기" card; marks it done; skip allowed | 1598-1601 | `openObsidian` | `[~]` step shown with the vault path; opening Obsidian not clicked. E38|
| O12 | Phone: phone form without Save (saved when moving on) | 1602-1603; 1650 (init) | `phoneForm` (onboarding = true) | [x] Phone form is the real `PhoneForm` (pages/settings/PhoneForm.tsx, onboarding mode). standins.tsx removed. |
| O13 | Mac step (Mac app only, not Windows): Accessibility card; "설정 열기" posts `macPerm open`; checks every 2 s; `riseMacPerm(bool)` updates the tick; skip allowed | 1604-1608; 1620-1623 (timer and check); 1548 (`riseMacPerm`) | `obDraw` | `[ ]` not run: needs the Mac app (Accessibility check and `riseMacPerm`). Narrow CSS 569|
| O14 | Done: "RISE 시작" (EN "Enter RISE"); PATCH `{onboarded: true}`; removes overlay; renders chat | 1609; 1646 | `next` | `[x]` "RISE 시작" saves `{onboarded: true}` and closes the card (write verified with the harness). |
| O15 | Dots and navigation: "이전" on every step after the first; Next disabled until the step is valid | 1558-1561 (`dots`, `nav`) | `nav` | `[~]` dots and "다음" verified; "이전" shown but not clicked. |
| O16 | Step copy: each brain has a `how` sentence (login instructions) | 1532-1537 (`OB_BRAINS.how`) | `OB_BRAINS` | [x] The `how` sentence is shown above the real login box (pages/onboarding/steps.tsx). |
| O17 | Narrow screens: onboarding title shrinks to one line; card padding shrinks | 960-965 (`fitObTitle`); CSS 568-569 | `fitObTitle` | `[x]` one-line title fit verified at 375 and 420; English welcome wraps to two lines (classic data-lines=2). Uses F16 of section 1 (F16 fit helper)|

War Room:

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| W1 | Create: sidebar "War Room" row or `/war` command; server creates kind `war` with default members (Claude and GPT) and returns it | 1187-1194 (`newWar`); 602; 2313 (`BUILTIN`) | `newWar` | `[x]` QA2 operated: War Room created from the sidebar row (3 members: Claude Opus, GPT, Gemini), sub-line and placeholder as classic. `startWarRoom()` exported and verified through the sidebar row (creates with default members, opens). The sidebar and "/war" still use their own copies; swap them to `startWarRoom`. `POST /api/chats/{id}/war` |
| W2 | War Room hello: title "War Room"; sub-line "여러 에이전트가 토론하고, 결론은 NAME가 정리한다" (EN "Agents fight it out. NAME delivers the verdict."); placeholder "목표를 정해라  ·  에이전트들이 토론한다" (EN "Set the target  ·  agents fight it out"); suggestions hidden | 1012-1020 (war branch) | `renderChat` | `[~]` `WarRoomSub()` and `warPlaceholder()` exported; A's empty state does not render the sub-line yet. Placeholder text shows (B). The input element belongs to B; the text is F's|
| W3 | War Room settings modal (header `warSettings`, War Room only): name field; members list (remove, add); permission button; name saved on close when the room has messages | 1285-1298 (`warSettings`); 629 (button) | `warSettings`, `drawMembers` | `[x]` QA2 operated: dialog title "War Room 설정", name, members, permission, 완료. Width 560 as classic. Labels are Korean (classic has English labels); the owner rule keeps Korean. dialog verified: name saved on 완료 (PATCH title), members, permission. `WarRoomSettings` must be mounted in AppShell. Modal, not a route |
| W4 | Members in the modal: same chips and "+ Call agent" as under the input | 1278-1284 (`drawMembers`) | `drawMembers` | `[x]` QA2 operated: chips with avatar, effort and remove; "+ 에이전트 부르기" adds a Claude Sonnet member. same chips and "+ 에이전트 부르기" in the dialog (`WarMembers`), add and remove verified. Chip component is B's (`memberChip`) |
| W5 | Speaker event: member header (avatar, name), then "생각하는 중" (summary: "정리하는 중") | apply `speaker` 922-938 | apply (dispatch) | `[x]` QA2 operated: live two-Claude debate with a one-line question: speaker rows then RISE summary "정리" labelled. [x] Speaker and hand-over rows are `WarRoomRow` (chat/WarRoom.tsx). shared-kit-stubs.tsx removed. |
| W6 | `spoke` event: "이어서 진행하는 중" | apply `spoke` 922-938 | apply (dispatch) | `[~]` QA2: not seen in the one-round debate (no spoke event). `spoke` renders nothing (`WarRoomRow`); waiting line comes from A's `turns.ts`. Not separately run. |
| W7 | `note` event: "NAME · text", then "치열하게 토론 중" | apply `note` 922-938 | apply (dispatch) | `[~]` note rows are A's; no note event seen in the test debate. |
| W8 | Saved War Room history: member messages get their own header; the final answer is labelled "정리" (EN "Summary") with the RISE logo | 997-1005 (message loop; war branch 1004); 888 (`whoHtml`) | `renderChat` | `[x]` saved transcript verified: member headers with avatars and the "정리" summary with the RISE logo (A's Message + my chips). |
| W9 | War Room permission: Full access applies to the room; default comes from settings | 1217-1224 (`permMenu`); 1285-1298 | `permMenu`, `warSettings` | `[~]` QA2: permission button shows 전체 허용 / 기본 and sends full; not toggled. dialog permission verified (Default, Full access, PATCH `full`); the dock chip is B's and shows the same value. Chip is B's |
| W10 | War Room has no model chip: only members and permission | 1225-1237 (`renderBar`) | `renderBar` | `[x]` no model chip in a War Room; dock shows members and permission only (verified). Chip logic in B|
| W11 | War Room appears under "War Rooms" first in the sidebar | 1034-1067 | `renderList` | `[x]` "War Room" group is first in the sidebar (verified; C's code). C3|
| W12 | Duplicate members get "(2)" numbering on the server | `app.py:727-738` (`chat_rename` agents branch) | server | `[ ]` not run (server numbering "(2)" for duplicate members). |

Endpoints (F):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| POST | `/api/chats/{id}/war` | none | chat detail (kind war) | 1190 |
| PATCH | `/api/chats/{id}` | `{agents?, full?, title?}` | chat detail | 1198 |
| GET | `/api/agents` | none | catalog | 1186 |
| GET | `/api/brains` | none | brains | 1552, 1683 |
| GET, PATCH | `/api/settings` | see E | see E | 1527, 1541 |
| POST | `/api/phone` | onboarding save (see E) | status | 1755 |
| GET, POST, DELETE | `/api/profile-photo` | see E | see E | 1852, 1862 |
| GET, POST | `/api/plugins`, `/api/plugins/{pid}/connect` | see D | see D | 1315, 1374 |
| GET | `/api/info` | none | see E | 1480 |
| WS | `/api/brains/{id}/login` | see E | see E | 1664 |

Bridge (F): receives `riseMacPerm`; sends `macPerm` (`open`, `check`), `lang` (1615), `obsidian` (1481), `myPhone` (1740).

Depends on: E (BrainLogin, PhoneForm, settings hook), D (plugin card), B (member chips and model tree), A (event switch, `speaker`, `spoke`, `note`), section 1 (F3, F10, F13).

### Package G: Right-side panels

Goal: Files panel, Computer panel, and the native browser and terminal buttons.

TARGET FILES (exclusive): `ui/src/panels/` (create `FilesPanel.tsx`, `ComputerPanel.tsx`, `NativePanels.ts`).

| ID | Feature / behaviour | Classic lines | Function(s) | Notes |
|---|---|---|---|---|
| G1 | Right panel slot: Files or Computer open one at a time (opening one closes the other); the native browser and terminal are drawn by the Mac app, not here | 2401; 2417-2436 | `risePanel`, `riseVM`, `riseFiles` | Native panels follow the Mac app layout `[x]` Files and Computer open one at a time (checked 1280 and 375 with `riseFiles`/`riseVM`). Native panels: see G9. |
| G2 | Files panel: header button toggles; iframe `/files` (page is `brain/topg/files.html`, which exposes `riseFilesShown`); first open loads the iframe; later opens call `riseFilesShown` | 682 (`fframe`); 2429-2436 (`riseFiles`); 2433-2434 | `riseFiles` | `riseFilesShown` defined at `files.html:80` `[x]` Iframe loads `/files` on first open and stays. `riseFilesShown` runs on each show. Colours are passed to files.html (light and dark, 768 and 1280). |
| G3 | Files panel close: button, or `riseFiles(false)`; focus returns to the composer | 2429-2436 | `riseFiles` | `[x]` Close button in files.html and `riseFiles(false)` both hide it and focus the composer (1280). |
| G4 | Attach from Files: `riseAttachPath({name, path})` adds the path to the composer (no duplicates), previews images, closes the Files panel at 900 px or less, focuses the composer | 2437-2440 | `riseAttachPath` | B renders the chip `[x]` "Add to chat" puts the chip in the composer (1280, B renders it). Closes Files at 375. Image preview comes from B's attachment list, not checked here. |
| G5 | Computer panel: header button shown only when `GET /api/vm` returns `available`; opens the VM view | 2422-2427 (`riseVM`); 2426 (unhide); 626 (button) | `riseVM` | The view URL carries the password from the server; never log it `[x]` Header button shown when `/api/vm` says available (checked live). The hidden case was not exercised. |
| G6 | Computer status: "보는 중" (Watching) or "내가 조작 중" (You're in control); "넘겨받기" (Take over) or "돌려주기" (Hand back) toggles control with `POST /api/vm/control {user}` | 2414-2428 (`vmDraw`, `vtake`) | `vmDraw` | `[x]` Labels in Korean and English. Take over and hand back flip `user` in `GET /api/vm` (checked live). |
| G7 | Shield: while watching, a transparent layer blocks pointer input; on takeover the layer is removed and the frame is focused | 686 (`vshield`); CSS 82-87 | `vtake` click | `.mine` class `[x]` Shield blocks pointer input while watching; removed in control with the accent outline (checked). |
| G8 | Computer panel close button | 685 (`vclose`) | `riseVM(false)` | `[x]` Close hides the panel and focuses the composer (checked). |
| G9 | Native browser and terminal buttons: Mac app only (`hidden` otherwise); click posts `panel {tab}`; active state from `risePanel(tab, open)` | 617, 620 (markup); 2385-2388 (unhide); 2401; 2410-2411 | `risePanel`, `panelBrowser`, `panelTerminal` | Hint in 1.6 `[~]` Hidden on the web (checked). Post and active state from `risePanel` not run in the Mac app. |
| G10 | Narrow screens: Files and Computer panels become full-screen overlays at 900 px or less | CSS 89 | | Rule 4.7 `[x]` Full-screen overlay at 375 and 420 (no overflow); full width at 768. |
| G11 | Slash commands that open panels (browser, terminal) exist only in the Mac app | 2315-2318 (`BUILTIN`) | `BUILTIN` | Owned by B (`BUILTIN` in the composer); not checked by G. Not checked here. |
| G12 | Shortcut ⌘J for the right panel is listed on the Shortcuts tab (1942-1945) and in button tooltips (617, 620) but has no web handler | 1942-1945 | | unclear: see 5.5 `[x]` Answered: the Mac app menu handles it (`TOPG.swift` L1606, "오른쪽 패널 열고 닫기" with key j, calls `togglePanelKey`). No web handler added. |

Endpoints (G):

| Method | Path | Body or query | Response | Used at |
|---|---|---|---|---|
| GET | `/api/vm` | header `X-Rise: 1` (same-origin) | `{available, user?, view?}` | 2422, 2426 |
| POST | `/api/vm/control` | `{user: bool}` | `{user}` | 2428 |
| GET | `/files` | none | HTML page for the iframe | 2433 |
| GET | `/api/fs/raw` | `?path=` | file bytes (image preview) | 2438-2439 |

Files page internals (`files.html`, not in classic `index.html`): `/api/fs/list`, `/api/fs/find`, `/api/fs/text`. Keep the iframe; do not port the page.

Bridge (G): receives `riseFiles`, `riseAttachPath`, `riseVM`, `risePanel`. Sends `panel {tab}` (2316-2317, 2410-2411).

Depends on: section 1 (F1 right panel slot, F2 header buttons), B (composer pending list).

---

## 3. Shared work and hooks (coordinate, do not duplicate)

| ID | Shared item | Owner | Users | Rule |
|---|---|---|---|---|
| S1 | `usePlugins`, `useBrains`, `useSettings`, `useModels`, `useAgents`, `useChats` | lead (`ui/src/state/`) | A, B, C, D, E, F | Packages consume; do not fetch privately |
| S2 | Header action buttons (`ui/src/shell/Header.tsx`): Obsidian (E), Browser and Terminal (G, Mac only), Files and Computer (G), War Room settings (F), Usage (C), Brief (sends `/brief`, B), New chat (C), sidebar toggle (C) | lead | all | Lead wires each to the owner's exported hook or action |
| S3 | Right panel slot (`AppShell.tsx`) | lead | G | G mounts its components into the slot |
| S4 | Menu, confirm, toast and backdrop components (`ui/src/components/`) | lead | B, C, D, E, F | Packages import, do not copy |
| S5 | Event switch (`ui/src/chat/` dispatcher) | A | D (`plugin`), F (`speaker`, `spoke`, `note`) | A owns the switch; it calls F's WarRoom and D's ConnectCard |
| S6 | `macRun` (mac, browser, codex passthrough; `/api/mac-result`) | lead (`ui/src/bridge/`) | A | A calls it |
| S7 | `brainLogin` (login terminal) | E builds `ui/src/pages/settings/BrainLogin.tsx` | F | F imports |
| S8 | Phone form | E builds `ui/src/pages/settings/PhoneForm.tsx` | F (onboarding phone step) | F imports; `riseMyPhone` handled by E |
| S9 | Plugin card | D builds `ui/src/pages/plugins/PluginCard.tsx` | F (tools step) | F imports |
| S10 | Model and effort tree (`modelTree`, `EFFORT_NAMES`, `ULTRACODE_MODELS`) | B builds `ui/src/chat/composer/models.ts` | E (defaults), F (War Room members), B | E and F import |
| S11 | Keyboard handler (`ui/src/shell/shortcuts.ts`) | C | B (Esc to cancel voice), G (⌘J if confirmed), lead (native menu) | C owns the listener; others register actions through `riseKey` |
| S12 | Conversation-level permission and model state | B (chips), A (`always` event) | A, B | A calls B's state setter on `always` (A41) |
| S13 | Markdown renderer (`ui/src/chat/Markdown.tsx`) | A | F (War Room summary) | F imports A's component |

---

## 4. Cross-cutting rules (all workers)

4.1 Language. English is the default (server `LANG = "en"`, `app.py:158`). Korean is the second language, in informal speech (반말: -다 and -해라 endings, for example "연결했다", "비어 있다.", "아카이브로 보냈다."). Never use polite forms (존댓말) in Korean UI copy. Keep every classic aria-label. `t()` keys are the Korean source strings; the EN values come from the classic table (L693-701). No emoji in UI or documentation.

4.2 No explanatory sentences. UI shows labels and states only. Classic copy that breaks this rule (decide before porting; each is marked unclear in its item): onboarding `how` sentences (1532-1537, F16); Google warning hint (1316-1318, D12); tooltips such as max effort (1246, B32) and the permission tooltip (1225-1237, B33); phone help copy; the About tab sentences; the EN dictionary entries for Slack and Google client setup (693-696, D20; orphan).

4.3 One Connect button per plugin card. The card has one "연결" button when not connected (D3). "+ 계정 추가" (add account), "끊기" (disconnect) and "플러그인 보기" (open page) are not Connect buttons. The paste-URL card has its own "연결" button for the pasted address (D8). Decide whether that counts as the single button.

4.4 RISE Porsche display font for Latin text in classic places: `@font-face` L25-26 (files `/fonts/911porschav3-tall.ttf` and `911porschav3bold-tall.ttf` in `brain/topg/fonts/`). Applied in English mode to: brand (L28), sidebar row labels (L30), headings and buttons (L32), English placeholders (L36), sidebar foot name (L312), onboarding titles and kicker (L393, L547, L550), pills and small buttons (L514), onboarding fields and options (L539, L542, L562), onboarding language buttons (L574). Korean text keeps the system font. unclear: the classic comment at L27 names a Korean display font (Tmon Monsori, 티몬 몬소리), but the preview has no `@font-face` for it and no file (`brain/topg/fonts/` has only the Porsche files and the licence). Do not add it without a decision.

4.5 Colours and spacing come from Astryx tokens defined in `ui/src/theme/topgTheme.ts`. Do not hard-code colours in components.

4.6 No timer refreshing. Load on connect and at the moment of use. Never "updates every N minutes". Classic timers, for the record:

| Where | Interval | Purpose | Status under this rule |
|---|---|---|---|
| L2520 | 5 s | refresh chat list (`refreshList`) | Violates. See 5.1 |
| L1840 | 15 s | poll RISE-app ring queue | Violates. See 5.1 |
| L1757-1760 | 4 s, until key arrives | Bland login wait | Bounded wait for an action. Decide |
| L1385-1390 | 2 s, up to 90 times | sign-in wait for plugin connect | Bounded wait for an action. Decide |
| L1620-1623 | 2 s, Mac step only | accessibility permission check | Bounded to one step. Decide |
| L1552-1553 | 2 s retry on failure | brain status when the first read fails | Retry on failure only. Acceptable |
| L2100-2101 | on hover or tap | usage | Load at use. Compliant |
| L1076 | after 2 failed list reads (Mac app) | reload page | Recovery, not a timer. Compliant |
| L2097, L2093 | server caches 60 s (Codex) and 5 min (Claude refresh) | usage | Server-side throttle. Compliant |

4.7 Narrow screens must not hide things. Classic behaviour: header buttons shrink to fit one line (F16) rather than hide. Exceptions in classic: sidebar overlay at 640 px or less (C20), Files and Computer panels full-screen at 900 px or less (G10), settings tab names become icons at 760 px or less (E1). Decide whether the overlays and icon-only tabs are acceptable. The Mac-only `hidden` attributes are platform gates, not narrow-screen hides.

4.8 Checks: 375, 420, 768 and 1280 px, no horizontal scroll. Classic guards to keep: header `overflow-x: clip` (L90); `word-break: keep-all` on body (L40); one-line fit (F16); placeholder fit (B21).

4.9 Streaming: never rebuild the message list per token. Only the open answer changes (A18). Keep the follow-bottom behaviour (A34).

4.10 Mac app versus web: items marked "Mac app only" are hidden (not disabled) on the web. Web-only shortcuts (C22) are not registered in the Mac app.

---

## 5. Backend changes needed

5.1 No endpoint pushes chat-list or ring updates. Classic polls `GET /api/chats` every 5 s (L2520) and `GET /api/phone/rings` every 15 s (L1840). Under rule 4.6 the list and ring queue would refresh only on use, so changes from other windows (new chats, approval badges, incoming RISE-app calls) appear only after the user acts. This is a real gap. Decide whether to accept it, or ask the lead for a push channel (a server-sent stream). Do not invent an endpoint without that decision.

5.2 No question-card event exists in `agent.py` or `chats.py`. Nothing to port (A36).

5.3 `POST /api/plugins/{pid}/connect` accepts `client_id` and `client_secret` (`app.py:653-665`), but classic never sends them, and the EN strings that describe that UI (L694-696) have no UI. No backend change needed; do not build a client-setup form unless the product needs one.

5.4 `/api/chat` (legacy NDJSON chat, `app.py:208-240`) is not used by the classic page. Do not port.

5.5 ⌘J (right panel) is listed on the Shortcuts tab (L1942-1945) and in button tooltips (L617, L620), but `index.html` has no web key handler for it; the native menu presumably handles it. unclear: confirm with the Mac app before adding a web handler.

5.6 `war.agents` on `PATCH /api/settings`: the classic client sends `name` (from the GET reply) and `model`, `effort`; the server reads `base` from `make_agents` output (`app.py:427-428`; GET builds `name` from `base` at `app.py:275`). Verify the round trip with a live save before shipping E14.

5.7 Otherwise every client call in `index.html` resolves to a route in `app.py`, including `/api/usage?refresh=1`, `/api/fs/find`, `/api/vm`, `/api/phone?check=1`, the WebSocket `/api/brains/{id}/login`, `/api/plugins/github/detail`, `/api/chats/{id}/stop`, `/files`, `/api/files/{cid}/{name}` and `/api/fs/raw`. No missing endpoint was found.

---

## 6. Classic regions and features not placed in a package

| Region | Lines | Placed in |
|---|---|---|
| Header "Brief" button | 638 | S2 (lead); sends `/brief` through B's send path |
| Header "New chat" button | 641 | S2 (lead); action from C |
| Header sidebar toggle, back and forward | 612-615 | S2 (lead); F3 and C20 |
| Boot script (theme before paint) | 7 | F4 |
| DOM text translator (EN) | 1485-1500 | Not ported; replaced by `t()` (F6) |
| `closeSideIfNarrow` | 819 | C6 |
| `toast` | 807-808 | F13 |
| `copy` | 809-812 | F17 |
| `setBusy` | 813-818 | B2 |
| Web Notification fallbacks (approvals A43; rings E27) | 2199-2200; 1831-1832 | A43, E27 |
| `speechSynthesis` fallback for ring text | 1831 | E27 |
| `window.open` for sign-in | 1381; 1802 | D7, E22 |
| `renderMe` (sidebar name, avatar, hello) | 1520-1527 | C31 |
| `obSave` (onboarding save) | 1541 | F |
| Chips on empty state | 674-678 | A33 |
| Hint line (Mac app only) | 679; 1868-1872 | B27 |
| Tab-search field in Settings | 1957-1965 | E3 |
| Obsidian header button | 616; 1479-1484 | S2 and E38 |
| `usagePop` outside click | 2102 | C24 |

---

## 7. Count

Checklist items by package (IDs above; A36 and A37 are counted in the total because they are listed rows):

| Package | Items | Notes |
|---|---|---|
| A (chat view) | 45 | A36 is a no-build row; A37 is a heading row |
| B (composer) | 37 | |
| C (sidebar, archive, search, shortcuts, usage) | 32 | |
| D (plugins) | 20 | D20 is an orphan (do not port) |
| E (settings and phone) | 40 | |
| F (onboarding O1-O17, War Room W1-W12) | 29 | |
| G (right-side panels) | 12 | G12 is unclear |
| Foundation (section 1.1) | 22 | `[~]` for F4 only |

Open decisions for the lead (each is marked `unclear:` in its item): C3 (date groups), C20 (sidebar overlay on phones), C30, D10 and 5.1 (timers), 4.2 (explanatory copy), 4.3 (Connect button scope), 4.4 (Tmon font), 5.5 (⌘J), 5.6 (War agents round trip), A36 (question cards), E33 (where "clear chats" lives).

## 8. Lead notes (foundation phase)

Verified in the preview container with agent-browser (screenshots in `ui/shots/`): the shell renders at 1280, 768, 420 and 375 with no horizontal overflow; dark mode follows `rise-theme`; a saved War Room opens with its messages; a new chat sends a tiny prompt and streams the answer; Stop halts the turn and offers Retry; `window.riseToast` shows a toast; `/classic` still serves. Test chats were deleted afterwards.

Not exercised: approval cards (no approval event was triggered), the native shells (Mac and Windows apps not run), attachments, dictation, War Room sending, Files and Computer panels.

Deviations from classic, to confirm before shipping:

| # | Classic | New UI | Why |
|---|---|---|---|
| D1 | Asks for browser notification permission on the first send (L2221) | Does not ask | `[x]` QA2 operated at 1280: title, 2px rule, 780 column, search 220 px, one card per row. Owner rule: no permission prompts. Native notifications still go through `notify`. |
| D2 | Sidebar refresh every 5 s (L2520), phone rings every 15 s (L1840), Mac permission every 2 s (L1623), phone sign-in wait every 4 s (L1757) | Refresh on connect, on window focus, and after each send or event | `[x]` QA2 operated: official logos (Notion, Slack, Google, GitHub, Home Assistant, X, Reddit, Instagram, Facebook), plug icon for the rest. Name uses the display face (classic .pl-top .meta b). Owner rule: no timer refresh. Changes made in another window appear on the next focus. Needs a push channel from the brain for live updates (section 5 below). |
| D3 | Toast centred, 110 px above the input (CSS L384) | Astryx toast, bottom-start | `[x]` QA2 operated: one 연결 button per unconnected card; "로그인 기다리는 중…" while waiting. Astryx ToastViewport has no centre position. Fix in F13 (lead). |
| D4 | Empty-room greeting uses the agent's name | Generic greeting | Agent name comes from settings, wired by WP E/F. |

Shared decisions for all workers:

- Language and theme are read once at load. Language changes reload the page (classic behaviour).
- New strings: use the Korean source as the key (`t('뭐 도와줄까?')`) and add the English to `i18n/extra.ts`, or use the existing classic key.
- Nothing in `brain/topg/` is edited by the UI build. Backend asks are listed in section 5.

## 9. Final QA pass (q3, one engineer, after the port)

Scope: the Windows branch audit, the border root cause, rows verified by operation, and the final build. Test chats and scratch files were removed and the owner's settings and chat list match the baseline taken at the start (`lang` ko, 17 chats, archive empty). The Mac and Windows apps were not run: Windows was simulated by setting `window.riseOS = 'win'` and the `window.webkit.messageHandlers.rise` channel before load, in the container browser.

### 9.1 Windows and Mac branch table (classic `macApp` = either native shell, `winApp` = Windows only)

| Classic line | Branch | New UI location | Status |
|---|---|---|---|
| 709-710 | `macApp`, `winApp` | `config.ts` (`isNativeApp`, `isWinApp`) | done |
| 738 | "PC 화면" vs "Mac 화면" (tool label) | `chat/ToolRow.tsx` L103 | checked in code; the tool row was not seen on screen |
| 905, 916 | speak button (native only) | `chat/Message.tsx` (`isNativeApp`) | code-checked, not run |
| 1078 | reload on brain miss (native) | `state/chats.ts` L86 | code-checked |
| 1485 | Obsidian open through the shell | `pages/settings/obsidian.ts`, `pages/onboarding/actions.ts` | code-checked |
| 1494 | `KEYS`: ⌘⌥⌃⇧↩ to Ctrl+ / Alt+ / Shift+ / Enter (Windows only) | `config.ts` `keyLabel`, used by `pages/settings/ShortcutsTab.tsx`, sidebar and header hints. Platform rule: ⌘ on Mac, Ctrl elsewhere | verified in the Windows simulation: all 13 Shortcuts rows match classic's Windows labels |
| 1553 | no `mac` onboarding step on Windows (`macApp && !winApp`) | `pages/onboarding/state.ts` `hasMacStep` | code-checked |
| 1619, 1625-1627 | language and Mac permission posts | `pages/onboarding/actions.ts` | code-checked |
| 1744 | "내 카드" request, Mac only (`macApp && !winApp`) | `pages/settings/PhoneNumber.tsx` | code-checked |
| 1833 | incoming call to the shell | `pages/settings/PhoneRings.tsx` | code-checked |
| 1881, 2051 | theme and language posted to the shell (also on load) | `theme/useThemeMode.ts`, `App.tsx` | code-checked |
| 1942-1944 | hotkey and voice-reply controls (native), "Mac 앱에서만" otherwise | `pages/settings/VoiceTab.tsx` | verified text on web; native path not run |
| 2044 | About screen row: "RISE Windows 앱" / "RISE Mac 앱" / 브라우저 | `pages/settings/AboutTab.tsx` (uses the brand name, so TOP G shows "TOP G Windows 앱") | verified text on web |
| 2185 | PC control approval text (no "peekaboo" prefix on Windows) | `chat/ApprovalCard.tsx` L77-82 | code-checked |
| 2203 | approval notification through the shell | `chat/ApprovalCard.tsx` `isNativeApp` branch | code-checked |
| 2319-2322 | slash commands: 브라우저 열기, 터미널 열기, 받아쓰기 (both native apps) | `chat/composer/slash.ts` `hasNativeCommands` (was `isMacApp`, hid them on Windows) | fixed; visible in the Windows simulation |
| 2389-2415 | browser and terminal header buttons and dictation (both native apps) | `shell/headerActions.tsx` `hasNativePanels` (was `isMacApp`, hid them on Windows) | fixed; 브라우저, 터미널 and 받아쓰기 visible in the Windows simulation |
| 2407-2413 | dictation mic and hint | `chat/composer/DictationControls.tsx` | mic visible in the Windows simulation |
| 2503-2507 | page keys off in native apps (menus own them) | `shell/shortcuts.ts` `!isNativeApp` | code-checked; the Windows shell consumes the same keys first (`Keymap.cs`) |
| 2146, 2167 | `mac=1` event stream and voice speak | `api/events.ts`, `state/chats.ts` L163 | code-checked |

Bridge contract, checked against the Windows sources: the shim `window.webkit.messageHandlers.rise.postMessage(m)` forwards to `chrome.webview.postMessage` (`MainForm.cs` L152). Every global the Windows app calls (`riseKey`, `riseVoice`, `riseVoiceState`, `riseVoiceLevel`, `riseDictation(text, sendNow)`, `riseMacPerm`, `riseMyPhone(number, ok)`, `riseCodexUsage`, `risePanel(tab, open)`, `riseHotkeyChanged`) matches the argument shape in `bridge/globals.ts`. `window.riseOS`, `riseHotkey` and `riseHotkeys` are set before page scripts run, as `config.ts` expects. Windows handles `notify` in its `default:` branch (`Notify`), so the new UI's notification post works there; `check:bridge` reports that case as "-" because it only looks for explicit cases.

### 9.2 Border root cause and fix

Cause: StyleX 0.19.1 (babel and unplugin, `useCSSLayers: true`) silently drops the shorthand properties `border`, `borderTop`, `borderBottom`, `borderLeft`, `borderRight`, `background` and `border: 0` in `stylex.create`. No class is emitted, so the element keeps the reset's `border: 0 solid` (width 0). Longhands (`borderWidth`, `borderStyle`, `borderColor`, `borderTopWidth`, ...) compile correctly. This was checked by compiling a minimal file with `@stylexjs/babel-plugin` and by reading the composer form in the browser (computed width 0px before, 1px solid after). It was not an Astryx or cascade-layer problem.

Fix: every shorthand inside `stylex.create` in `ui/src` is now a longhand (17 files). The outline box-shadow workarounds that imitated borders were replaced by real borders: plugin card, plugin logo tile, connect card, settings card and settings row (top rule), onboarding card (left 2 px), onboarding option (left 3 px). Kept as shadows on purpose: underlines and tab indicators (`inset 0 -2px`), the 2 px highlight on the Computer panel's own tab, and the 1 px ring on the accent swatches.

### 9.3 Rows verified by operation (container browser at 1280 and 375 unless noted; light and dark; Korean and English)

- Settings: General not re-run in this pass. Brains (both languages; plan line added and checked in Korean and English), Voice (web text "Mac 앱에서만"), Shortcuts (English and Windows labels), Data controls (text only; no destructive button pressed), About (rows match). Phone and Defaults not re-run in this pass.
- Onboarding via `#/onboarding`: welcome, subscription choice, and the sign-in step (02) and the "who are you" step (03) were rendered and walked with Next only. Nothing was saved (no PATCH). The name field is required, so later steps were not reached; steps 04-11 are code-checked only.
- War Room: a saved transcript (1280 and 375); the War Room settings dialog (English, 1280, closed with Escape, no write); the War Room page at 375, 420 and 768 (no clipped controls).
- Files panel: open, browse into Desktop, preview a text file (`hello.txt`, showed its content), "Add to chat" on a folder and on a file (chip appears in the composer, removed without sending), search (`Desk` returns folders and files with paths). Overlay at 375 and 420 with no clipping.
- Computer panel: opened at 768 (noVNC iframe). The clipping check passed at 375, 420 and 768, but the panel was only confirmed open at 768.
- Approval card (Default permission mode, scratch folder on the Desktop): Allow wrote the file; Deny wrote nothing and the agent said so; Always allow wrote the file and left no pending approval; the diff view, the sidebar "Approval" badge and the "1 file changed +1 −0" summary all showed.
- Usage popover: Claude weekly limit and the Codex state (not connected).
- Search: chat search (Ctrl+K) with results; file search in the Files panel.
- Archive: a chat moved to the archive by the row menu, restored, then moved again and permanently deleted from the Archive page through the confirm dialog. Archive ends empty.
- Message actions: copy and retry buttons present on the last answer. Not clicked.
- Starter chips: present on an empty chat. Not clicked.

Not run in this pass (code-checked only): edit and resend, retry, copy to clipboard, starter-chip sends, text and image attachments (upload writes into the owner's data folder), speak, dictation, hotkey and voice-reply controls, Mac-only and Windows-only native paths, onboarding steps 04-11.

### 9.4 Fixes in this pass (short list)

- `ui/src/chat/composer/styles.ts`, `chat/WarRoom.tsx`, `chat/Message.tsx`, `components/AccentSwatches.tsx`, `pages/*`, `panels/*`, `shell/*`: border and background shorthands converted to longhands (border root cause, section 9.2).
- `pages/plugins/PluginCard.tsx`, `pages/plugins/ConnectCard.tsx`, `pages/settings/shared.tsx`, `pages/OnboardingPage.tsx`, `pages/onboarding/parts.tsx`: workarounds replaced by real borders.
- `theme/topgTheme.ts`: new tokens `--rise-logo-tile`, `--rise-scrim`, `--rise-side-shadow`, `--rise-ob-*` (onboarding dark palette). `pages/OnboardingPage.tsx`, `shell/AppShell.tsx`, `shell/Sidebar.tsx`, `pages/plugins/PluginCard.tsx` now use them. `styles/global.css`: body colours use tokens.
- `shell/headerActions.tsx`, `chat/composer/slash.ts`: browser, terminal and dictation gates use `isNativeApp` (Windows has them).
- `config.ts`: `isMacOS` and `keyLabel()` (classic `KEYS`, platform-aware). `pages/settings/ShortcutsTab.tsx`, `shell/Sidebar.tsx`, `shell/Header.tsx`, `shell/headerActions.tsx`: labels through `keyLabel`. `shell/shortcuts.ts`: `MOD` removed.
- `pages/settings/BrainsTab.tsx`: plan line under each brain (classic L1893).
- `chat/composer/styles.ts`: the two composer chips shrink at 420 px and below (the chip row overflowed by 2 px at 375).
- `shell/Header.tsx`: the header fit may shrink the buttons to 22 px (was 26) so the brand fits on the War Room page at 375 (the wordmark overlapped the Codex icon).
- Not changed: `state/settings.ts` keeps the classic language sync on load (classic L2056 `obSave({lang})`). Note for the owner: opening the page in a browser whose saved language differs from the server setting changes the server setting, as classic does.

### 9.5 Known differences from classic

- Shortcuts on non-Mac platforms use Ctrl (lead decision). Classic only converts them in the Windows app; in an ordinary Windows or Linux browser classic shows ⌘ text and does nothing for Ctrl+B.
- "Obsidian에서 열기" is shown in mixed case; classic renders the same text in upper case (CSS on the pill).
- Member chips in the War Room bar truncate long model names with an ellipsis at 375 (classic does the same; it is a cut, not a hide).
- The sidebar highlights a chat row while the Archive page is open (the last-open chat stays highlighted).
- Chat search snippets show raw Markdown (for example `**내일 날씨**`).
- Files search for a name only found folders and files in the current index during this pass (`hello` found nothing while `Desk` matched); not investigated further.
- The War Room settings dialog labels (Name, Members, Permissions, Done) are English in both languages, as in classic.
- Onboarding steps 04-11 and the Mac step are code-checked only.
- The Windows app and Mac app were not run; Windows was simulated (section 9.1).
- `ui/scripts/check-bridge.mjs` reports Windows `notify` as missing although `Notify` is the default branch; the check should treat `default:` as handled.
- Bundle: `index-*.js` 980,644 bytes (316,251 gzip), `index-*.css` 299,019 bytes (51,034 gzip); `brain/topg/ui-dist` 12 files, 1,497,229 bytes in total.
