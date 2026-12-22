// Council data for the view. Pure: no React, no DOM. A round is one question: what every member answered, then the
// assistant's summary. Saved rounds come from the messages, the running one from the live events (council.py).
import type { AgentMessage, AssistantMessage, ChatEvent, ChatMessage, PaneEvent, PaneState, ToolCall, UserMessage, WarAgent } from '../api/types';

export type PaneStatus = PaneState | 'next' | 'queued' | 'run';   // next: joins from the next question. queued: waits for another Gemini

export interface PaneView {
  id: string;
  name: string;
  provider: string;
  effort?: string;
  model?: string;
  status: PaneStatus;
  at: number;            // unix seconds it started, 0 = not yet
  secs: number;
  content: string;       // saved answer (live panes draw `events`)
  error?: string;
  tools: ToolCall[];
  events: ChatEvent[];
  tokens?: { in: number; out: number };
  log: { at: number; name?: string; args?: string; state?: PaneState | 'start' }[];
}

export interface Round {
  user?: UserMessage;
  userIndex: number;
  panes: PaneView[];
  sum?: AssistantMessage;
  sumIndex: number;
}

const blank = (a: WarAgent, status: PaneStatus): PaneView => ({
  id: a.id, name: a.name, provider: a.provider, model: a.model, effort: a.effort, status, at: 0, secs: 0, content: '', tools: [], events: [], log: [],
});

// Members called after the question went out: their pane is there at once and says when it joins.
export function withNew(panes: PaneView[], agents: WarAgent[]): PaneView[] {
  const extra = agents.filter(a => !panes.some(p => p.id === a.id));
  return extra.length ? [...panes, ...extra.map(a => blank(a, 'next'))] : panes;
}

function savedPane(m: AgentMessage, i: number): PaneView {
  const at = m.at ?? 0, status = m.state ?? 'done';
  return {
    id: m.agent ?? String(i), name: m.name, provider: m.provider, model: m.model, effort: m.effort, status, at, secs: m.secs ?? 0,
    content: m.content, error: m.error, tools: m.tools ?? [], events: [], tokens: m.tokens,
    log: at ? [{ at, state: 'start' }, ...(m.log ?? []), { at: at + (m.secs ?? 0), state: status }] : [],
  };
}

export function savedRounds(messages: ChatMessage[]): Round[] {
  const out: Round[] = [];
  messages.forEach((m, i) => {
    if (m.role === 'user') out.push({ user: m, userIndex: i, panes: [], sumIndex: -1 });
    const r = out[out.length - 1];
    if (!r) return;
    if (m.role === 'agent') r.panes.push(savedPane(m, i));
    if (m.role === 'assistant') { r.sum = m; r.sumIndex = i; }
  });
  return out;
}

export interface LiveRound {
  panes: PaneView[];
  at: number;
  rest: ChatEvent[];      // the summary and the messages sent meanwhile (buildTurn draws them)
  phase: 'answers' | 'sum' | 'check';
}

// One turn can hold more than one round: a message sent while they answered starts the next one.
export function liveRounds(events: ChatEvent[]): LiveRound[] {
  const out: LiveRound[] = [];
  let by = new Map<string, PaneView>();
  for (const e of events) {
    if (e.type === 'council') {
      const panes = e.agents.map(a => blank(a, 'queued'));
      by = new Map(panes.map(p => [p.id, p]));
      out.push({ panes, at: e.at, rest: [], phase: 'answers' });
      continue;
    }
    const r = out[out.length - 1];
    if (!r) continue;
    if (e.type === 'pane') {
      const p = by.get(e.id);
      if (p) step(p, e.e, e.at);
    } else if (e.type === 'checking') r.phase = 'check';
    else {
      if (e.type === 'speaker') r.phase = 'sum';
      r.rest.push(e);
    }
  }
  return out;
}

function step(p: PaneView, e: PaneEvent, at: number): void {
  if (e.type === 'start') {
    p.status = 'run';
    p.at = at;
    p.log.push({ at, state: 'start' });
  } else if (e.type === 'usage') p.tokens = e.v;
  else if (e.type === 'end') {
    p.status = e.state;
    p.secs = e.secs;
    p.log.push({ at, state: e.state });
  } else {
    if (e.type === 'tool') p.log.push({ at, name: e.name, args: e.args });
    p.events.push(e);
  }
}

export const clock = (secs: number): string => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;

// The view of each Council the user chose (columns or dashboard); without a choice it follows the number of members.
export type CouncilMode = 'columns' | 'dashboard';
const KEY = 'rise-council-view';
function modes(): Record<string, CouncilMode> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, CouncilMode>; } catch { return {}; }
}
export const savedMode = (id: string): CouncilMode | undefined => modes()[id];
export function saveMode(id: string, mode: CouncilMode): void {
  const { [id]: _old, ...rest } = modes();
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-99), [id, mode]]))); } catch { /* no storage */ }
}
