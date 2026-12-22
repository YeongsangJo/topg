// Model and effort tree (S10). Port of classic index.html L1238-1277 (EFFORT_NAMES, ULTRACODE_MODELS, modelName,
// effortsOf, defaultEffort, modelTree) and L1882-1883 (brainOn). Pure data: no React, no fetch. Callers pass the
// catalogs they loaded (useAgents, useModels, useBrains). E (defaults) and F (War Room members) import from here.
import { t } from '../../i18n';

export type Brand = 'claude' | 'gpt' | 'gemini';

export interface AgentEntry { provider: string; model: string; name: string }          // GET /api/agents
export interface CodexModel {                                                            // GET /api/models .gpt
  model: string;
  displayName?: string;
  defaultReasoningEffort?: string;
  supportedReasoningEfforts?: Array<string | { reasoningEffort: string }>;
}
export interface GeminiModel { model: string; displayName?: string }                    // GET /api/models .gemini
// GET /api/models .claude: this account's models and effort levels, as Claude Code reports them
export interface ClaudeModel { model: string; displayName?: string; efforts?: string[]; isDefault?: boolean }
export interface BrainEntry { id: string; loggedIn: boolean }                           // GET /api/brains

export interface ModelCatalog {
  agents: AgentEntry[];
  claude: ClaudeModel[];
  gpt: CodexModel[];
  gemini: GeminiModel[];
  brains: BrainEntry[];
}

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const CLAUDE_EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];
// Models that Claude Code accepts Ultracode for (Haiku does not).
export const ULTRACODE_MODELS: readonly string[] = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-fable-5-1'];

// Effort names per company, as each app shows them (classic L1238-1242).
export const EFFORT_NAMES: Record<Brand, Record<string, string>> = {
  claude: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max', ultracode: 'Ultracode' },
  gpt: { minimal: 'Minimal', low: 'Light', medium: 'Medium', high: 'High', xhigh: 'Extra High', max: 'Max', ultra: 'Ultra' },
  gemini: { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra High', max: 'Max' },
};

// "gpt" and "gemini" alone mean that CLI's own default model for this account.
export const brandOf = (model?: string): Brand =>
  model?.startsWith('gpt') ? 'gpt' : model?.startsWith('gemini') ? 'gemini' : 'claude';

// Shown through t(): Korean keeps the English names (as Codex's Korean does); other languages use Codex's own labels.
export const effortName = (model: string | undefined, key: string): string =>
  t(EFFORT_NAMES[brandOf(model)][key] ?? key.charAt(0).toUpperCase() + key.slice(1));

const gptOf = (cat: ModelCatalog, model: string) => cat.gpt.find(x => x.model === model);

// Short model name shown on chips and rows ("Opus 5.5", "GPT-5.5", "Gemini 3 Pro").
export function modelName(cat: ModelCatalog, model?: string): string {
  if (model?.startsWith('gemini')) return cat.gemini.find(x => x.model === model)?.displayName || 'Gemini';
  if (brandOf(model) === 'gpt') return model === 'gpt' ? 'GPT' : (gptOf(cat, model!)?.displayName || model!).replace(/-/g, ' ').replace(/^GPT /, 'GPT-');
  const m = model || DEFAULT_MODEL;
  return (cat.claude.find(k => k.model === m)?.displayName || cat.agents.find(k => k.model === m)?.name || 'Claude Opus 5.5').replace(/^Claude /, '');
}

// The effort keys a model accepts for this account, in menu order. Gemini has none: agy puts the thinking level in the
// model name (gemini-…-high).
export function effortsOf(cat: ModelCatalog, model?: string): string[] {
  const b = brandOf(model);
  if (b === 'gpt') return (gptOf(cat, model!)?.supportedReasoningEfforts ?? []).map(e => (typeof e === 'string' ? e : e.reasoningEffort));
  if (b === 'gemini') return [];
  const m = model || DEFAULT_MODEL;
  const own = cat.claude.find(k => k.model === m)?.efforts;
  // An empty list means this model takes none (Haiku 4.5), unless no model reports any (then Claude Code does not say).
  if (own && !own.length && cat.claude.some(k => k.efforts?.length)) return [];
  return [...(own?.length ? own : CLAUDE_EFFORTS), ...(ULTRACODE_MODELS.includes(m) ? ['ultracode'] : [])];
}

// The effort a model starts with (Claude Code defaults; Codex reports its own).
export function defaultEffort(cat: ModelCatalog, model?: string): string {
  if (brandOf(model) === 'gpt') return gptOf(cat, model!)?.defaultReasoningEffort || 'medium';
  if (brandOf(model) === 'gemini') return '';
  if (!effortsOf(cat, model).length) return '';
  if (model?.startsWith('claude-fable')) return 'high';
  return 'medium';
}

// The effort to show and use: none for a model that takes none (Gemini has it in the model name), else the chosen one if
// the model accepts it. A GPT list that did not load keeps the choice.
export function effortFor(cat: ModelCatalog, model: string | undefined, asked?: string): string {
  const ok = effortsOf(cat, model);
  if (!ok.length && brandOf(model) !== 'gpt') return '';
  return asked && (!ok.length || ok.includes(asked)) ? asked : defaultEffort(cat, model);
}

// Brains that are not logged in are hidden. An empty list means every brain is shown (classic brainOn).
export function brainOn(cat: ModelCatalog, id: string): boolean {
  const on = cat.brains.filter(b => b.loggedIn).map(b => b.id);
  return !on.length || on.includes(id);
}

export interface ModelGroup { brand: Brand; models: string[] }

// Companies in menu order: Claude, GPT · Codex, Gemini · Antigravity. A group with no models means the list did not load.
export function modelGroups(cat: ModelCatalog): ModelGroup[] {
  const out: ModelGroup[] = [];
  if (brainOn(cat, 'claude')) {
    out.push({ brand: 'claude', models: (cat.claude.length ? cat.claude : cat.agents.filter(a => a.provider === 'claude')).map(a => a.model) });
  }
  if (brainOn(cat, 'gpt')) out.push({ brand: 'gpt', models: cat.gpt.length ? cat.gpt.map(x => x.model) : ['gpt'] });   // 'gpt': Codex picks
  if (brainOn(cat, 'gemini')) out.push({ brand: 'gemini', models: (cat.gemini.length ? cat.gemini : [{ model: 'gemini' }]).map(x => x.model) });
  return out;
}
