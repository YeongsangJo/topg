// Turns the live progress events of the running turn into rows for the view. Pure: no React, no DOM.
// Port of classic `apply` (index.html L922-938): text after a tool starts a new block; approvals and decisions pair by id.
import type { ChatEvent, LoopJob, LoopVerdict } from '../api/types';
import { jobDoing, withoutVerdict } from './loop';

export type TurnRow =
  | { kind: 'text'; text: string }
  | { kind: 'think'; text: string }
  | { kind: 'tool'; id: string; name: string; args: string; out?: string; err?: string; running: boolean }
  | { kind: 'approve'; id: string; tool: string; input?: unknown; always?: boolean; who?: string; decided?: 'allow' | 'always' | 'deny' | 'timeout' | 'stopped' }
  | { kind: 'plugin'; plugin: string; reason?: string; card?: string; wait?: boolean; state?: 'connected' | 'skip' | 'timeout' }
  | { kind: 'speaker'; name: string; provider: string; job?: LoopJob; verdict?: LoopVerdict }
  | { kind: 'spoke' }
  | { kind: 'loop'; step: LoopJob; round: number }
  | { kind: 'note'; text: string }
  | { kind: 'wait' }
  | { kind: 'vmhelp'; text: string }
  | { kind: 'error'; text: string; limit?: boolean }
  | { kind: 'user'; id: string; text: string; queued: boolean }
  | { kind: 'stopped' };

export function buildTurn(events: ChatEvent[]): TurnRow[] {
  const rows: TurnRow[] = [];
  const toolIndex = new Map<string, number>();
  const approvalIndex = new Map<string, number>();
  for (const e of events) {
    switch (e.type) {
      case 'text': {
        const last = rows[rows.length - 1];
        if (last?.kind === 'text') last.text += e.v;
        else rows.push({ kind: 'text', text: e.v });
        break;
      }
      case 'thinking': {   // 생각 글: 도구 앞뒤로 나뉘면 줄도 나뉨 (text와 같은 규칙)
        if (!e.v) break;
        const last = rows[rows.length - 1];
        if (last?.kind === 'think') last.text += e.v;
        else rows.push({ kind: 'think', text: e.v });
        break;
      }
      case 'tool':
        toolIndex.set(e.id, rows.length);
        rows.push({ kind: 'tool', id: e.id, name: e.name, args: e.args, running: true });
        break;
      case 'tool_result': {
        const i = toolIndex.get(e.id);
        const row = i === undefined ? undefined : rows[i];
        if (row?.kind === 'tool') {
          row.out = e.v ?? '';
          row.err = e.error;
          row.running = false;
        }
        break;
      }
      case 'approve':
        approvalIndex.set(e.id, rows.length);
        rows.push({ kind: 'approve', id: e.id, tool: e.tool, input: e.input, always: e.always, who: e.who });
        break;
      case 'decided': {
        const i = approvalIndex.get(e.id);
        const row = i === undefined ? undefined : rows[i];
        if (row?.kind === 'approve') row.decided = e.v;
        break;
      }
      case 'plugin':
        rows.push({ kind: 'plugin', plugin: e.plugin, reason: e.reason, card: e.id, wait: e.wait });
        break;
      case 'plugincard': {   // how a waiting connect card ended (connected, not now, timed out)
        const row = rows.find(r => r.kind === 'plugin' && r.card === e.id);
        if (row?.kind === 'plugin') row.state = e.state;
        break;
      }
      case 'speaker':
        rows.push({ kind: 'speaker', name: e.name, provider: e.provider, job: e.job });
        break;
      case 'loop':
        rows.push({ kind: 'loop', step: e.step, round: e.round });
        break;
      case 'spoke':
        for (let i = rows.length - 1; e.verdict !== undefined && i >= 0; i--) {   // coding loop: the verdict line becomes a label beside the name
          const row = rows[i];
          if (row.kind === 'text') row.text = withoutVerdict(row.text);
          if (row.kind === 'speaker') { row.verdict = e.verdict; break; }
        }
        rows.push({ kind: 'spoke' });
        break;
      case 'note':
        rows.push({ kind: 'note', text: e.v });
        break;
      case 'wait':
        rows.push({ kind: 'wait' });
        break;
      case 'vmhelp':
        rows.push({ kind: 'vmhelp', text: e.v });
        break;
      case 'error':
        rows.push({ kind: 'error', text: e.v, limit: e.why === 'limit' });
        break;
      case 'stopped':
        rows.push({ kind: 'stopped' });
        break;
      case 'user':
        rows.push({ kind: 'user', id: e.id, text: e.v, queued: true });
        break;
      case 'unsent': {   // stopped before it was taken: not part of the chat (the text went back to the composer)
        const i = rows.findIndex(r => r.kind === 'user' && r.id === e.id);
        if (i >= 0) rows.splice(i, 1);
        break;
      }
      case 'picked': {
        const row = rows.find(r => r.kind === 'user' && r.id === e.id);
        if (row?.kind === 'user') row.queued = false;
        break;
      }
      default:
        // done, mac/browser/codex are handled in state/chats.ts and do not add rows
        break;
    }
  }
  return rows;
}

// The waiting line under the turn (classic newView/stopWait and the War Room wording, L922-938). Null when no line shows.
// Returns the Korean source string; the caller passes it through t().
export function waitingText(rows: TurnRow[], running: boolean): string | null {
  if (!running) return null;
  const last = rows[rows.length - 1];
  if (!last) return '생각하는 중';
  const loop = rows.filter(r => r.kind === 'loop').pop();
  if (loop?.kind === 'loop' && ['loop', 'spoke', 'speaker', 'user'].includes(last.kind)) return jobDoing(loop.step);
  if (last.kind === 'user') return '생각하는 중';
  if (last.kind === 'speaker') return last.provider === 'rise' ? '정리하는 중' : '생각하는 중';
  if (last.kind === 'spoke') return '이어서 진행하는 중';
  if (last.kind === 'note') return '토론 중';
  return null;
}
