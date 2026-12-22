// The running answer's to-do list, pinned over the message box (not in rooms where several models work at once): what is done, what it does now, what is left.
import { useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { chats, chatOf } from '../state/chats';
import { parseArgs } from './diff';
import { pickf } from '../i18n';

// Tools that only keep this list: the pinned list shows them, so the thread does not repeat them.
export const LIST_TOOLS: ReadonlySet<string> = new Set(['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet']);

interface Todo { id?: string; content: string; status: string; activeForm?: string }

const s = stylex.create({
  box: { width: '100%', maxWidth: 768, margin: '0 auto 8px', boxSizing: 'border-box', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, paddingBlock: 8, paddingInline: 14, backgroundColor: 'var(--color-background-card)', fontSize: 13 },
  list: { margin: 0, marginTop: 6, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 180, overflowY: 'auto' },
  item: { display: 'flex', gap: 10, minWidth: 0, lineHeight: 1.5, color: 'var(--color-text-secondary)' },
  now: { color: 'var(--color-text-primary)', fontWeight: 600 },
  mark: { flex: 'none', width: 14, textAlign: 'center' },
  text: { minWidth: 0, overflowWrap: 'anywhere' },
  done: { textDecoration: 'line-through' },
});

export function TaskList() {
  const c = chats.useStore(x => chatOf(x, x.current));
  const [open, setOpen] = useState(true);
  const todos = useMemo<Todo[]>(() => {
    if (!c.running) return [];
    // Claude adds and updates one task at a time (TaskCreate answers with its number); Codex sends the whole list (TodoWrite).
    let list: Todo[] = [];
    const made = new Map<string, Todo>();   // tool call -> the task it creates, until its number arrives
    for (const e of c.events) {
      if (e.type === 'tool_result' && made.has(e.id)) {
        const n = /#(\d+)/.exec(e.v ?? '')?.[1];
        const x = made.get(e.id)!;
        if (n && !e.error) x.id = n; else list = list.filter(y => y !== x);
      }
      if (e.type !== 'tool') continue;
      const a = parseArgs(e.args);
      if (e.name === 'TodoWrite') list = Array.isArray(a.todos) ? a.todos.filter((x: Todo) => x?.content) : [];
      else if (e.name === 'TaskCreate' && a.subject) { const x = { content: String(a.subject), status: 'pending', activeForm: a.activeForm }; made.set(e.id, x); list = [...list, x]; }
      else if (e.name === 'TaskUpdate') {
        const at = list.find(x => x.id === String(a.taskId));
        if (at && a.status === 'deleted') list = list.filter(x => x !== at);
        else if (at) { at.status = a.status ?? at.status; at.content = a.subject ?? at.content; at.activeForm = a.activeForm ?? at.activeForm; }
      }
    }
    return list;
  }, [c.kind, c.running, c.events]);
  if (!todos.length) return null;
  const done = todos.filter(x => x.status === 'completed').length;
  const now = todos.find(x => x.status === 'in_progress');
  return (
    <div {...stylex.props(s.box)} data-tasks>
      <Collapsible isOpen={open} onOpenChange={setOpen} chevronPosition="start" className="rise-fold"
        trigger={<span>{pickf('할 일 {done}/{n}', 'Tasks {done}/{n}', { done, n: todos.length })}{!open && now ? ` · ${now.activeForm || now.content}` : ''}</span>}>
        <ul {...stylex.props(s.list)}>
          {todos.map((x, i) => (
            <li key={i} {...stylex.props(s.item, x.status === 'in_progress' && s.now)}>
              <span aria-hidden="true" {...stylex.props(s.mark)}>{x.status === 'completed' ? '✓' : x.status === 'in_progress' ? '›' : '○'}</span>
              <span {...stylex.props(s.text, x.status === 'completed' && s.done)}>{x.status === 'in_progress' ? x.activeForm || x.content : x.content}</span>
            </li>
          ))}
        </ul>
      </Collapsible>
    </div>
  );
}
