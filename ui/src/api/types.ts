// Wire formats. Source of truth: brain/topg/chats.py, agent.py, app.py (keep in sync; see ui/ARCHITECTURE.md section 4).

export type ChatKind = 'chat' | 'war' | 'code' | 'council';

// GET /api/chats  (response header X-Rise-Boot)
export interface ChatListItem {
  id: string;
  title: string;
  updated: number; // unix seconds
  running: boolean;
  pending: number; // approvals waiting
  kind: ChatKind;
  project?: string;      // project id ('' = none)
  projectName?: string;
  pinned?: boolean;      // pinned to the top of the sidebar (Codex "Pin chat")
  origin?: string;       // imported from claude | codex | gemini and not continued here yet (importer.py)
}

export interface ToolCall {
  id: string;
  name: string;
  args: string; // JSON string
  out?: string;
  err?: string;
  say?: string;   // what the model wrote just before this step
}

// Why an answer has no end (chats.py keep_rest): the user stopped it, the app closed, it used up its steps, or an error.
export type Cut = 'stopped' | 'closed' | 'limit' | 'error';

export interface UserMessage {
  role: 'user';
  content: string; // attachments are a trailing "\n\n[첨부 파일]\n- <path>" block
  auto?: boolean;  // RISE's own "go on" after a plugin was connected from a card (chats.after_turn): shown as a note line
  go?: boolean;    // "Continue" was pressed: not a new request (chats.go_on)
  snap?: string;   // coding chat: how the folder looked before this question (undo)
}

export type LoopJob = 'lead' | 'code' | 'review' | 'verify' | 'report';
export type LoopVerdict = 'OK' | 'FIX' | 'PASS' | 'FAIL' | 'UNSURE' | 'CODE' | 'STOP' | 'DONE' | 'ANSWER' | 'CONTINUE' | '';
export type LoopResult = 'pass' | 'reviewed' | 'unsure' | 'fail' | 'ask' | 'coded';

export interface AssistantMessage {
  role: 'assistant';
  content: string;
  secs?: number;
  tools?: ToolCall[];
  usage?: { in: number; out: number; cached?: number };   // tokens of this answer; cached: the part read cheaply from the prompt cache
  thinking?: string;   // 생각 글 (Claude만, 없으면 빈 칸)
  name?: string;       // coding loop: the lead that wrote the report
  provider?: string;
  loop?: { result: LoopResult; rounds: number };   // coding loop: how the run ended, decided by the brain from what was run
  cut?: Cut;           // not finished: what it had done so far is kept
  error?: string;      // the reason, when an error ended it
  checked?: boolean;   // Council: the summary was compared with the full answers (false = that check failed)
}

// War Room member answer
export interface AgentMessage {
  role: 'agent';
  provider: string;
  name: string;
  content: string;
  tools?: ToolCall[];
  thinking?: string;
  cut?: Cut;           // not finished: what it had done so far is kept
  job?: LoopJob;       // coding loop: this one's role, the round, and its verdict
  round?: number;
  verdict?: LoopVerdict;
  // Council only (council.py Pane.message)
  agent?: string;
  model?: string;
  effort?: string;
  state?: PaneState;
  error?: string;
  at?: number;         // unix seconds it started (0 = never started)
  secs?: number;
  tokens?: { in: number; out: number };
  log?: { at: number; name: string; args: string }[];
}

export type PaneState = 'done' | 'error' | 'stopped' | 'skipped';

export interface NoteMessage {
  role: 'note';
  content: string;
}

export type ChatMessage = UserMessage | AssistantMessage | AgentMessage | NoteMessage;

// War Room member (chats.py make_agents)
export interface WarAgent {
  provider: string;
  model: string;
  base?: string;
  effort?: string;
  id: string;
  name: string;
  role?: 'code' | 'review' | 'verify';   // coding loop (loop.py); the lead is the chat's own model
}

// GET /api/chats/{id}
export interface ChatDetail {
  messages: ChatMessage[];
  running: boolean;
  events: ChatEvent[]; // only while running
  kind: ChatKind;
  agents: WarAgent[];
  full: boolean;
  title: string;
  model?: string;
  effort?: string;
  project?: string;      // project id ('' = none)
  projectName?: string;
  queue?: QueueItem[];   // follow-ups waiting for the running turn to end (Codex "Queue"); sent one per turn
  origin?: { from: string; at: number; n: number; cwd?: string };   // imported chat: where from, when, its messages then
  queuePaused?: boolean; // the user stopped the turn: the queue waits for Resume
  plan?: boolean;        // coding chat: plan mode (read only)
  rounds?: number;       // coding loop: how often it may go round (0 = until the goal is reached)
  at?: LoopAt;           // coding loop: the step it is at, or stopped at. Missing = nothing under way
  folder?: string;       // the project folder it works in ('' = none)
}

export interface LoopAt { step: LoopJob; round: number; rounds: number }

// A message in the follow-up queue (chats.py queue_add)
export interface QueueItem { id: string; text: string }
export interface QueueState { queue: QueueItem[]; queuePaused: boolean }

// NDJSON lines from GET /api/chats/{id}/events?from=N (published by chats.py and agent.py)
export type ChatEvent =
  | { type: 'text'; v: string }
  | { type: 'thinking'; v: string }   // 생각 글 조각 (Claude만)
  | { type: 'tool'; id: string; name: string; args: string }
  | { type: 'tool_result'; id: string; v?: string; error?: string }
  | { type: 'approve'; id: string; tool: string; input?: unknown; always?: boolean; who?: string }
  | { type: 'decided'; id: string; v: 'allow' | 'always' | 'deny' | 'timeout' | 'stopped' }
  | { type: 'error'; v: string; why?: 'limit' }   // limit: used all the steps it may take in one go
  | { type: 'stopped' }
  | { type: 'user'; id: string; v: string }   // sent while a turn runs (queued until picked)
  | { type: 'picked'; id: string }          // the agent took the queued message at its next step
  | { type: 'unsent'; id: string; v: string }   // stopped before the agent took it: the text goes back to the composer
  | { type: 'done'; answer?: string }
  | { type: 'speaker'; agent?: string; name: string; provider: string; job?: LoopJob }
  | { type: 'spoke'; verdict?: LoopVerdict }
  | { type: 'loop'; step: LoopJob; round: number; rounds: number }   // coding loop: which role works now
  | { type: 'note'; v: string }
  | { type: 'wait'; v: string }
  | { type: 'vmhelp'; v: string; target?: string }   // the agent handed its computer to the user (CAPTCHA, login) and waits   // computer tool waiting for another chat (seat.py)
  | { type: 'plugin'; plugin: string; reason?: string; id?: string; wait?: boolean }   // connect card; wait: the agent waits for it
  | { type: 'plugincard'; id: string; state: 'connected' | 'skip' | 'timeout' }          // how a waiting connect card ended
  | { type: 'queue'; items: QueueItem[]; paused: boolean }                               // the follow-up queue changed
  // Council (council.py): who answers this question, one member's progress, then speaker + text = the summary, and its check
  | { type: 'council'; agents: WarAgent[]; at: number }
  | { type: 'pane'; id: string; at: number; e: PaneEvent }
  | { type: 'checking' }
  | { type: 'mac' | 'browser' | 'codex'; id: string; args: unknown };

export type PaneEvent =
  | Extract<ChatEvent, { type: 'text' | 'thinking' | 'tool' | 'tool_result' | 'error' }>
  | { type: 'start' }
  | { type: 'usage'; v: { in: number; out: number } }
  | { type: 'end'; state: PaneState; secs: number };

export interface SkillItem {
  name: string;
  description?: string;
}

// GET /api/settings
export interface Settings {
  name: string;
  assistant: string;
  photo: number;
  subs: string[];
  brain: string;
  onboarded: boolean;
  profile: Record<string, unknown>;
  defaultModel: string;
  lang: string;
  answer?: string;   // answer language ('' = same as the screen language)
  chat: { auto?: boolean; model: string; effort: string; full: boolean };   // auto: the account's recommended model, whichever is newest
  war: { agents: { model: string; effort: string; name: string }[]; full: boolean };
  style: { preset: string; custom: string };   // 답 스타일: '' 기본 · concise · detailed · explanatory, custom 직접 입력
  followUp?: 'queue' | 'steer';
  notify?: 'unfocused' | 'always' | 'never';   // turn-completion notifications (Codex Settings > Notifications)
  notifyApprovals?: boolean;                     // approval-request notifications
  keepAwake?: boolean;                           // prevent sleep while an answer runs (Codex Settings > General)
  autoArchiveDays?: number;                      // archive chats untouched this many days (0 = off)   // messages sent while answering: queue them (default) or steer the running turn (Codex setting)
}

// GET /api/memory: wiki pages the assistant keeps (index.md and log.md are left out). A fact is one "- " line.
export interface MemoryPage {
  page: string;     // file name, e.g. 나.md
  facts: string[];  // the line text without "- "
}

// GET /api/vm. `mac` is the macOS VM (Mac only); `available` false means no computer to show.
export interface VmInfo {
  available: boolean;
  linux?: boolean;   // false in the build without Docker (Mac VM only); missing on older brains = true
  on?: boolean;   // the Linux computer is running (it can be turned off)
  user: boolean;
  view?: string;
  mac: { available: boolean; view?: string };
}

// GET /api/noca (noca/__init__.py view()): an optional agent that works on this Mac itself.
export interface NocaInfo {
  supported: boolean;
  state: 'off' | 'partial' | 'installing' | 'failed' | 'locked' | 'asleep' | 'starting' | 'on' | 'working' | 'asking' | 'stopping' | 'removing';
  step: string;        // tools, engine, controls, agent, check; remove: the state failed is about deleting
  need: ('screen' | 'access')[];   // macOS permissions TOP G still lacks (state locked; step check: being looked at again)
  job: boolean;        // it has a job (also while it is turning on for one): Stop is shown
  pct: number;
  error: string;
  download: number;    // bytes
  disk: number;
  installed: boolean;
  claude: boolean;     // it thinks with the user's Claude subscription
}

// GET /api/noca/bar: what the NOCA bar shows. The job that runs now (whichever chat gave it), else the last one of `chat`.
export interface NocaBar extends NocaInfo {
  chat: string;
  running: boolean;
  text: string;        // what the user asked for
  steps: { id: string; label: string; done: boolean; bad: boolean; ask: boolean; out: string }[];
  ask: { id: string; ask?: string; cut?: boolean } & Record<string, unknown> | null;   // ask: a question answered in words; otherwise a card with Allow and Deny
  wait: boolean;       // another chat's job goes first
  answer: string;
  failed: string;
  stopped: boolean;
}

// GET /api/talk (talk/__init__.py view()): English talk with PersonaPlex.
export interface TalkInfo {
  supported: boolean;
  small: boolean;      // this Mac has too little memory
  state: 'off' | 'partial' | 'installing' | 'failed' | 'ready' | 'loading' | 'talking' | 'removing';
  done: number;
  size: number;
  error: string;
  installed: boolean;
  voices: string[];
  styles: string[];
}

// GET /api/projects (projects.py). GET /api/projects/{id} adds files and the project's chats.
export interface ProjectListItem {
  id: string;
  name: string;
  updated: number;
  chats: number;
  folder: string;   // a folder on this computer the project works in ('' = none)
}

export interface ProjectFile {
  name: string;
  size: number;
}

export interface ProjectDetail {
  id: string;
  name: string;
  instructions: string;
  updated: number;
  folder: string;
  writable: boolean;   // the brain can change files in the folder (false until the app reconnects it)
  files: ProjectFile[];
  chats: ChatListItem[];
}
