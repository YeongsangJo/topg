// Every endpoint the classic page calls (grep of brain/topg/index.html `fetch(`), one typed function each.
// Add a function here before calling a new route from a screen. Paths and bodies match brain/topg/app.py.
import { api, delHeader, qs } from './client';
import type { ChatDetail, ChatListItem, ChatMessage, MemoryPage, ProjectDetail, ProjectFile, ProjectListItem, QueueState, Settings, SkillItem, NocaBar, NocaInfo, TalkInfo, VmInfo } from './types';

// ---- chats ----
export const listChats = () => api.get<ChatListItem[]>('/api/chats');            // X-Rise-Boot header is read in state/chats.ts
export const getChat = (id: string) => api.get<ChatDetail>(`/api/chats/${id}`);
export const renameChat = (id: string, title: string) => api.patch<ChatDetail>(`/api/chats/${id}`, { title });
export const patchChat = (id: string, body: Record<string, unknown>) => api.patch<ChatDetail>(`/api/chats/${id}`, body); // title, agents, full, model, effort
export const deleteChat = (id: string) => api.del<{ ok: boolean }>(`/api/chats/${id}`);
export const sendChat = (id: string, text: string, voice = false) => api.post<{ ok: boolean }>(`/api/chats/${id}/send`, { text, voice });
export const retryChat = (id: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/retry`);
export const continueChat = (id: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/continue`);   // go on from exactly where it stopped
export const editChat = (id: string, index: number, text: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/edit`, { index, text });
export const injectChat = (id: string, text: string) => api.post<{ ok: boolean; id: string }>(`/api/chats/${id}/inject`, { text });
export const stopChat = (id: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/stop`);
// Follow-up queue (Codex): add, remove (delete or edit), steer now, reorder, resume after a stop
export const queueAdd = (id: string, text: string) => api.post<QueueState & { started: boolean }>(`/api/chats/${id}/queue`, { text });
export const queueRemove = (id: string, qid: string) => api.del<QueueState & { text: string }>(`/api/chats/${id}/queue/${qid}`);
export const queueSteer = (id: string, qid: string) => api.post<QueueState>(`/api/chats/${id}/queue/${qid}/steer`);
export const queueOrder = (id: string, ids: string[]) => api.put<QueueState>(`/api/chats/${id}/queue`, { ids });
export const queueResume = (id: string) => api.post<QueueState & { running: boolean }>(`/api/chats/${id}/queue/resume`);
// The connect card's "Not now": the waiting agent goes on without the plugin
export const pluginCardSkip = (id: string, card: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/plugin-card/${card}`);
export const createWarRoom = (id: string) => api.post<ChatDetail>(`/api/chats/${id}/war`);
export const createCouncil = (id: string) => api.post<ChatDetail>(`/api/chats/${id}/council`);
export const wrapCouncil = (id: string) => api.post<{ ok: boolean }>(`/api/chats/${id}/council/wrap`);   // sum up now, without the members still answering
export const createCodeChat = (id: string) => api.post<ChatDetail>(`/api/chats/${id}/code`);
export const getWork = (id: string) => api.get<unknown>(`/api/chats/${id}/work`);
export const getWorkDiff = (id: string, path: string) => api.get<{ diff: string }>(`/api/chats/${id}/work/diff${qs({ path })}`);
export const workAct = (id: string, act: string, body: Record<string, unknown>) => api.post<unknown>(`/api/chats/${id}/work/${act}`, body, { rise: true });
// New versions: TOP G itself and the three companies' programs
export interface CliState { state: '' | 'checking' | 'waiting' | 'error'; version: string; new: string; error: string; at: number }
export interface UpdateInfo { version: string; latest: string; state: '' | 'checking' | 'latest' | 'available' | 'downloading' | 'unpacking' | 'installing' | 'error'; size: number; done: number; error: string; notes: string; canInstall: boolean; updatedFrom: string; page: string; running: number; clis: Record<string, CliState> }
export const getUpdate = () => api.get<UpdateInfo>('/api/update');
export const updateAct = (act: 'check' | 'install' | 'seen') => api.post<UpdateInfo>(`/api/update/${act}`, {}, { rise: true });
export const purgeChats = () => api.post<{ ok: boolean }>('/api/chats/purge');
export const searchChats = (q: string) => api.get<Array<ChatListItem & { snippet?: string }>>(`/api/search${qs({ q })}`);
export const eventsUrl = (id: string, from: number, native: boolean) => `/api/chats/${id}/events${qs({ from, mac: native ? 1 : undefined })}`;
export const approve = (id: string, decision: 'allow' | 'always' | 'deny', text?: string) => api.post<{ ok: boolean }>('/api/approve', { id, decision, ...(text ? { text } : {}) });
export const macResult = (id: string, text: string, error = false) => api.post<{ ok: boolean }>('/api/mac-result', { id, text, error });

// ---- settings, info, models, agents ----
export const getSettings = () => api.get<Settings>('/api/settings');
export const patchSettings = (body: Record<string, unknown>) => api.patch<Settings>('/api/settings', body);
export const getInfo = () => api.get<Record<string, unknown> & { vault: string; vaultHost?: string; obsidian?: string; hostHome?: string; model: string; effort: string; data: string }>('/api/info');
export interface StorageItem { id: string; ko: string; en: string; path: string; noteKo: string; noteEn: string; open: boolean }
export const getStorage = () => api.get<StorageItem[]>('/api/storage');
export const getAgents = () => api.get<Array<{ provider: string; model: string; name: string }>>('/api/agents');
export const getModels = (fresh = false) => api.get<{ claude?: Array<{ model: string }>; gpt?: Array<{ model: string; name?: string }>; gemini?: Array<{ model: string; name?: string }> }>(`/api/models${fresh ? '?fresh=1' : ''}`);
export const getSkills = () => api.get<SkillItem[]>('/api/skills');
export const getBrains = (check = '') => api.get<Array<{ id: string; name: string; loggedIn: boolean; verify?: string; [k: string]: unknown }>>(`/api/brains${check ? `?check=${check}` : ''}`);
// The official sign-in program: downloaded once (about 300 MB). POST starts it, GET tells how far it is.
export interface BrainPrepare { ready: boolean; busy: boolean; done: number; total: number; error: string; opens: boolean }
export const prepareBrain = (id: string) => api.post<BrainPrepare>(`/api/brains/${id}/prepare`);
export const getPrepare = (id: string) => api.get<BrainPrepare>(`/api/brains/${id}/prepare`);
export const profilePhotoUrl = (v: number) => `/api/profile-photo?v=${v}`;
export const uploadProfilePhoto = (blob: Blob) => api.post<{ photo: number }>('/api/profile-photo', undefined, { raw: blob, rise: true, headers: { 'Content-Type': 'image/jpeg' } });
export const removeProfilePhoto = () => api.del<unknown>('/api/profile-photo');

// ---- usage ----
export const getCodexUsage = () => api.get<unknown>('/api/codex-usage');
export const getUsage = (refresh = false) => api.get<unknown>(`/api/usage${qs({ refresh: refresh ? 1 : undefined })}`);

// ---- plugins ----
export const listPlugins = () => api.get<unknown[]>('/api/plugins');
export const connectPlugin = (id: string, body: Record<string, string> = {}) => api.post<unknown>(`/api/plugins/${id}/connect`, body);
export const pluginDetail = (id: string) => api.get<unknown>(`/api/plugins/${id}/detail`);
export const disconnectPlugin = (id: string, account = '') => delHeader(`/api/plugins/${id}${qs({ account })}`, 'X-Revoked');   // '0' when the service still lists the app

// ---- archive, memory ----
export const listArchive = () => api.get<unknown[]>('/api/archive');
export const restoreArchive = (id: string) => api.post<{ ok: boolean; chat?: string; path?: string }>('/api/archive/restore', { id });
export const deleteArchive = (arg: { id: string } | { all: true }) => api.post<{ ok: boolean }>('/api/archive/delete', arg);
export const resetMemory = () => api.post<{ ok: boolean }>('/api/memory/reset');
export const listMemory = () => api.get<{ pages: MemoryPage[] }>('/api/memory');
export const addFact = (page: string, text: string) => api.post<{ pages: MemoryPage[] }>('/api/memory/fact', { page, text });
export const editFact = (page: string, old: string, text: string) => api.patch<{ pages: MemoryPage[] }>('/api/memory/fact', { page, old, text });
export const deleteFact = (page: string, old: string) => api.post<{ pages: MemoryPage[] }>('/api/memory/fact/delete', { page, old });

// ---- import from other AIs (importer.py) ----
export interface ImportItem { id: string; from: string; name?: string; text?: string; n?: number; key?: boolean; state?: 'new' | 'have' | 'more' }
export interface ImportState {
  available: boolean;
  phase: 'idle' | 'scan' | 'ready' | 'import' | 'done' | 'error';
  imported: number;       // imported chats not continued here
  mcpOn: string[];
  own: string;            // the standing instructions in use
  done?: number; total?: number; bad?: number; error?: string;
  chats?: { id: string; from: string; title: string; n: number; at: number; auto: boolean; cwd: string; state: 'new' | 'have' | 'more' }[];
  instructions?: ImportItem[]; skills?: ImportItem[]; projects?: ImportItem[]; mcp?: ImportItem[];
  models?: { id: string; from: string; model: string; effort: string }[];
  result?: { added: number; updated: number; have: number; failed: number; settings: number; missed: string[] };
}
export const getImport = () => api.get<ImportState>('/api/import', { rise: true });
export const runImport = (what: 'scan' | 'run' | 'undo' | 'reset', body: Record<string, unknown> = {}) => api.post<ImportState>(`/api/import/${what}`, body, { rise: true });
export const removeImportedMcp = (name: string) => api.del<ImportState>(`/api/import/mcp/${encodeURIComponent(name)}`, { rise: true });
export const saveInstructions = (text: string) => api.put<ImportState>('/api/instructions', { text }, { rise: true });

// ---- phone ----
export const getPhone = (check = false) => api.get<Record<string, unknown>>(`/api/phone${qs({ check: check ? 1 : undefined })}`);
export const setPhone = (body: Record<string, unknown>) => api.post<Record<string, unknown>>('/api/phone', body);
export const testPhone = () => api.post<unknown>('/api/phone/test', {});
export const loginPhone = (to: string) => api.post<{ url?: string } & Record<string, unknown>>('/api/phone/login', { to });
export const phoneRings = () => api.get<unknown[]>('/api/phone/rings');

// ---- files, uploads, computer ----
export const uploadFile = (chat: string, name: string, file: Blob) => api.post<{ path: string }>(`/api/upload${qs({ chat, name })}`, undefined, { raw: file, rise: true });
export const fsList = (path = '') => api.get<{ path: string; crumbs: Array<{ name: string; path: string }>; items: unknown[] }>(`/api/fs/list${qs({ path })}`, { rise: true });
export const fsFind = (q: string) => api.get<{ items: Array<{ name: string; path: string }> }>(`/api/fs/find${qs({ q })}`, { rise: true });
export const fsRawUrl = (path: string) => `/api/fs/raw${qs({ path })}`;
export const fsText = (path: string) => api.get<{ kind: string; text?: string; cut?: boolean }>(`/api/fs/text${qs({ path })}`, { rise: true });
export const getVm = () => api.get<VmInfo>('/api/vm', { rise: true });
export const setVmControl = (user: boolean) => api.post<{ user: boolean }>('/api/vm/control', { user }, { rise: true });

// ---- optional parts (NOCA, English talk) ----
export const getNoca = () => api.get<NocaInfo>('/api/noca');
export type NocaAct = 'install' | 'cancel' | 'remove' | 'start' | 'stop' | 'check' | 'halt';
export const nocaAct = (act: NocaAct) => api.post<NocaInfo>(`/api/noca/${act}`, {}, { rise: true });
export const nocaBar = (chat: string) => api.get<NocaBar>(`/api/noca/bar${qs({ chat })}`);
export const nocaAsk = (text: string, chat: string) => api.post<NocaBar>('/api/noca/ask', { text, chat }, { rise: true });
export const getTalk = () => api.get<TalkInfo>('/api/talk');
export const talkAct = (act: 'install' | 'cancel' | 'remove') => api.post<TalkInfo>(`/api/talk/${act}`, {}, { rise: true });

// ---- war room agents ----
export const warAgentsPatch = (id: string, agents: Array<string | { id: string }>) => patchChat(id, { agents });

// ---- projects (projects.py, app.py /api/projects) ----
export const listProjects = () => api.get<ProjectListItem[]>('/api/projects');
export const getProject = (id: string) => api.get<ProjectDetail>(`/api/projects/${id}`);
export const createProject = (name: string, instructions = '', folder = '') => api.post<ProjectDetail>('/api/projects', { name, instructions, folder }, { rise: true });
export const patchProject = (id: string, body: { name?: string; instructions?: string; folder?: string }) => api.patch<ProjectDetail>(`/api/projects/${id}`, body, { rise: true });
export const deleteProject = (id: string) => api.del<{ ok: boolean }>(`/api/projects/${id}`);
export const projectFileUrl = (id: string, name: string) => `/api/projects/${id}/files/${encodeURIComponent(name)}`;
export const addProjectFile = (id: string, name: string, file: Blob) => api.post<ProjectFile>(`/api/projects/${id}/files${qs({ name })}`, undefined, { raw: file, rise: true });
export const removeProjectFile = (id: string, name: string) => api.del<{ ok: boolean }>(`/api/projects/${id}/files/${encodeURIComponent(name)}`);

export type { ChatMessage };
