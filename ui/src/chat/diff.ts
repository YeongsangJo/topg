// File changes (Claude Code style). Pure: no React, no DOM. Port of classic lineDiff (L849-860), fileChange (861-866),
// changedHtml (868-876) and the tool-name check. Used by tool rows, approval cards and the changed-files summary.
import type { ToolCall } from '../api/types';

export type DiffRow = [' ' | '+' | '-', string];

export interface FileChange {
  path: string;
  rows: DiffRow[];
  add: number;
  del: number;
}

// Line diff by LCS. Ceiling kept from classic: when old lines x new lines is over 4,000,000 the whole old block shows as
// removed and the new block as added (a deliberate shortcut; revisit only with a real diff library).
export function lineDiff(a: string, b: string): DiffRow[] {
  const A = a ? a.split('\n') : [];
  const B = b ? b.split('\n') : [];
  const n = A.length;
  const m = B.length;
  if (n * m > 4e6) return [...A.map((x): DiffRow => ['-', x]), ...B.map((x): DiffRow => ['+', x])];
  const T = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) T[i][j] = A[i] === B[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  }
  const out: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { out.push([' ', A[i]]); i++; j++; }
    else if (i < n && (j === m || T[i + 1][j] >= T[i][j + 1])) out.push(['-', A[i++]]);  // removed line first, then added
    else out.push(['+', B[j++]]);
  }
  return out;
}

// Edit and Write tool input -> the change, or null for other tools.
export function fileChange(name: string, input: unknown): FileChange | null {
  const a = (input ?? {}) as { file_path?: string; old_string?: string; new_string?: string; content?: string };
  if (!a.file_path || (name !== 'Edit' && name !== 'Write')) return null;
  const rows: DiffRow[] = name === 'Edit'
    ? lineDiff(a.old_string || '', a.new_string || '')
    : (a.content || '').split('\n').map((x): DiffRow => ['+', x]);
  return {
    path: a.file_path,
    rows,
    add: rows.filter(r => r[0] === '+').length,
    del: rows.filter(r => r[0] === '-').length,
  };
}

// Files changed in one answer: per path, the sum of its edits. Failed and denied edits (tool `err`) are left out.
export function changedFiles(tools: ToolCall[]): { path: string; add: number; del: number }[] {
  const by = new Map<string, { path: string; add: number; del: number }>();
  for (const t of tools) {
    if (t.err) continue;
    let c: FileChange | null = null;
    try { c = fileChange(t.name, JSON.parse(t.args || '{}')); } catch { /* bad args: not a change */ }
    if (!c) continue;
    const x = by.get(c.path) ?? { path: c.path, add: 0, del: 0 };
    x.add += c.add;
    x.del += c.del;
    by.set(c.path, x);
  }
  return [...by.values()];
}

export function parseArgs(args: string): Record<string, any> {
  try { return JSON.parse(args || '{}') ?? {}; } catch { return {}; }
}
