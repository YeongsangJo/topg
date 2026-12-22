// Conversation-level model, effort and permission state (S12). The composer chips write it; A calls
// markConversationFull() on the `always` approval (A41). Port of classic patchChat (L1195-1211), chat() (L747), renderBar (L1225-1237).
import { chats, chatOf } from '../../state/chats';
import type { ChatState } from '../../state/chats';
import { settings } from '../../state/settings';
import * as ep from '../../api/endpoints';
import type { ChatKind, Settings } from '../../api/types';
import { useAgents, useBrains, useModels } from '../../state/resources';
import { showToast } from '../../components/Toast';
import { t } from '../../i18n';
import { DEFAULT_MODEL, brainOn, brandOf, effortFor, type AgentEntry, type ClaudeModel, type CodexModel, type GeminiModel, type ModelCatalog, type BrainEntry } from './models';

export interface Conversation {
  id: string;
  kind: ChatKind;
  model: string;       // the model the next question uses
  effort: string;
  full: boolean;       // "Full access": no approval prompts in this conversation
  plan: boolean;   // coding chat: read only, answers with a plan
  fresh: boolean;      // nothing saved for this room yet: the settings defaults apply (classic chat(), L747)
}

const EMPTY: ChatState = { messages: [], events: [], running: false, voice: false, kind: 'chat', agents: [], full: false, loaded: false };

// Effective values for one room. Settings (E: defaultModel, chat.effort, chat.full) fill in what a new room lacks.
export function conversationOf(c: ChatState, id: string, s: Settings | null, cat: ModelCatalog): Conversation {
  const fresh = c.messages.length === 0 && c.model === undefined;
  // A model of a brain that is no longer connected falls back to the default, which the brain picks from connected brains.
  const own = !!c.model && brainOn(cat, brandOf(c.model));
  const model = (own ? c.model : '') || s?.defaultModel || DEFAULT_MODEL;
  const asked = (own && c.effort) || (fresh || !own ? s?.chat?.effort : '') || '';
  const effort = effortFor(cat, model, asked);   // only what this account's model accepts (the brain checks again when it runs)
  return { id, kind: c.kind, model, effort, full: fresh ? !!s?.chat?.full : c.full, plan: !!c.plan, fresh };
}

// Catalogs for the model menu (B35). Each loads on first use; nothing refreshes on a timer.
export function useModelCatalog(): ModelCatalog {
  const agents = useAgents().data as AgentEntry[];
  const models = useModels().data as { claude?: ClaudeModel[]; gpt?: CodexModel[]; gemini?: GeminiModel[] };
  const brains = useBrains().data as BrainEntry[];
  return { agents, claude: models.claude ?? [], gpt: models.gpt ?? [], gemini: models.gemini ?? [], brains };
}

// The current room's conversation state. Selectors return stored references only (state/store.ts rule).
export function useConversation(cat: ModelCatalog): Conversation {
  const id = chats.useStore(s => s.current);
  const c = chats.useStore(s => chatOf(s, s.current));
  const s = settings.useStore(st => st.data);
  return conversationOf(c, id, s, cat);
}

function patchCache(id: string, patch: Partial<ChatState>): void {
  chats.set(s => ({ cache: { ...s.cache, [id]: { ...(s.cache[id] ?? EMPTY), ...patch } } }));
}

// Writes the room's values on the brain (PATCH /api/chats/{id}) and keeps what the brain answered.
// The chip changes at once (the brain answers a moment later); a failure puts the old values back. Only the newest
// change applies its answer, so two quick picks cannot end on the older one.
const roomSeq: Record<string, number> = {};
async function patchRoom(id: string, body: { model?: string; effort?: string; full?: boolean; plan?: boolean }): Promise<void> {
  const prev = chats.get().cache[id] ?? EMPTY;
  const n = (roomSeq[id] = (roomSeq[id] ?? 0) + 1);
  patchCache(id, body);
  try {
    const d = await ep.patchChat(id, body);
    if (roomSeq[id] === n) patchCache(id, { agents: d.agents, full: d.full, model: d.model, effort: d.effort, plan: !!d.plan });
  } catch (err) {
    if (roomSeq[id] === n) patchCache(id, { model: prev.model, effort: prev.effort, full: prev.full, plan: prev.plan });
    showToast(t('변경 실패: ') + (err as Error).message);
  }
}

// Model and effort for the room's next questions (B28; classic modelMenu, L1257-1260).
export function setConversationModel(id: string, model: string, effort: string): Promise<void> {
  return patchRoom(id, { model, effort });
}

// Permission chip (B33): full = no prompts for this conversation.
export function setConversationFull(id: string, full: boolean): Promise<void> {
  return patchRoom(id, { full });
}

// Plan mode of a coding chat: the next answers only read and propose.
export function setConversationPlan(id: string, plan: boolean): Promise<void> {
  return patchRoom(id, { plan });
}

// S12 for A: the room now runs without prompts. Cache only, because the brain already has the decision.
export function markConversationFull(id: string): void {
  patchCache(id, { full: true });
}
