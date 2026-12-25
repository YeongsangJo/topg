// One tool call: a head line (label and detail) that opens the input and the result. Edit and Write show the file
// with +N −M and open to a line diff. Port of classic toolHtml (L877-885) and fileChange rows (L861-867).
import * as stylex from '@stylexjs/stylex';
import { useId } from 'react';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { pick, t } from '../i18n';
import { useKept } from '../lib/kept';
import { LABEL_KO } from '../i18n/dictionary';
import { isWinApp } from '../config';
import { fileChange, parseArgs, type DiffRow, type FileChange } from './diff';

// Shimmer on a running label (classic `@keyframes shimmer`, L173).
const shimmer = stylex.keyframes({
  from: { backgroundPosition: '100% 0' },
  to: { backgroundPosition: '-100% 0' },
});

const s = stylex.create({
  row: { fontSize: 14, color: 'var(--color-text-secondary)' },
  head: {
    maxWidth: '100%',
    height: 28,   // classic .tool-head: 14 px at 1.7 plus 2 px above and below
    color: 'var(--color-text-secondary)',
    ':hover': { color: 'var(--color-text-primary)' },
  },
  // Colour on the spans, not the button: Astryx's reset makes buttons inherit colour above StyleX.
  label: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: 'var(--color-text-secondary)',
  },
  running: {
    backgroundImage: 'linear-gradient(90deg, var(--color-text-secondary) 30%, var(--color-text-primary) 50%, var(--color-text-secondary) 70%)',
    backgroundSize: '200% 100%',
    animationName: shimmer,
    animationDuration: '1.6s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  },
  body: {
    marginTop: 6,
    marginBottom: 4,
    marginLeft: 22,
    marginRight: 0,
    borderLeftWidth: 2,
    borderLeftStyle: 'solid',
    borderLeftColor: 'var(--color-border)',
    paddingLeft: 12,
    minWidth: 0,
  },
  small: { display: 'block', marginBottom: 4, fontSize: 13 },
  pre: { marginBottom: 8 },
  diff: { marginBottom: 8 },
  stat: { flex: 'none', fontVariantNumeric: 'tabular-nums', display: 'inline-flex', gap: 6, fontWeight: 500 },
  plus: { color: 'var(--color-success)' },
  minus: { color: 'var(--color-error)' },
  path: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});

// Label for a tool name (classic LABEL_KO through t()). The Mac screen tool says "PC 화면" on Windows.
export function toolLabel(name: string): string {
  if (name === 'mcp__mac__peekaboo') return t(isWinApp ? 'PC 화면' : 'Mac 화면');
  if (name === 'mcp__mac__noca' || name === 'mcp__rise__noca' || name === 'noca_step') return 'NOCA';
  if (name === 'noca_ask') return pick('NOCA의 질문', 'NOCA asks');
  const ko = (LABEL_KO as Record<string, string>)[name];
  return ko ? t(ko) : name;
}

// Tool detail source order (classic L877-885): in-progress todo, command, file, pattern, query, url, action, args, skill.
export function toolDetail(a: Record<string, any>): string {
  const todo = Array.isArray(a.todos) ? a.todos.find((x: { status?: string }) => x.status === 'in_progress') : undefined;
  return todo?.content || a.command || a.file_path || a.pattern || a.query || a.url
    || (a.action ? `${a.action} ${a.url || a.text || a.id || ''}` : '')
    || (Array.isArray(a.args) ? a.args.join(' ') : '') || a.skill || a.subject || (a.taskId ? `#${a.taskId}${a.status ? ` ${a.status}` : ''}` : '') || '';
}

export function StatPair({ add, del }: { add: number; del: number }) {
  return (
    <span {...stylex.props(s.stat)}>
      <b {...stylex.props(s.plus)}>+{add}</b>
      <b {...stylex.props(s.minus)}>−{del}</b>
    </span>
  );
}

// Line diff: removed lines red, added lines green. Shows 400 rows, then the count left (classic diffHtml L867).
export function DiffView({ rows }: { rows: DiffRow[] }) {
  const shown = rows.slice(0, 400);
  const lines = shown.map(([k, text]) => `${k} ${text}`);
  if (rows.length > 400) lines.push(`… ${rows.length - 400}`);
  return <CodeBlock code={lines.join('\n')} language="plaintext" isDiff container="section" hasCopyButton={false} hasLanguageLabel={false} width="100%" maxHeight={260} xstyle={s.diff} />;
}

export interface ToolRowProps {
  name: string;
  args: string;
  out?: string;       // undefined while running
  running?: boolean;
  fold?: string;      // name of this row: a log opened here is still open after a visit to another tab
}

export function ToolRow({ name, args, out, running = false, fold }: ToolRowProps) {
  const own = useId();
  const [open, setOpen] = useKept(`fold:${fold ?? own}`, false);
  const a = parseArgs(args);
  const change: FileChange | null = fileChange(name, a);
  const result = out === undefined ? '…' : (out || t('(출력 없음)'));
  const label = toolLabel(name);
  const detail = change ? change.path : name.endsWith('__noca') ? (a.text || a.reply || '') : toolDetail(a);
  const title = change ? `${label} · ${change.path}` : detail ? `${label} · ${detail.slice(0, 140)}` : label;
  const input = change ? '' : (a.command || (Object.keys(a).length ? JSON.stringify(a, null, 2) : args));

  return (
    <div {...stylex.props(s.row)}>
      <Collapsible
        isOpen={open}
        onOpenChange={setOpen}
        chevronPosition="start"
        className="rise-fold rise-tool"
        trigger={
          <>
            <span {...stylex.props(s.label, running && s.running)}>{title}</span>
            {change && <StatPair add={change.add} del={change.del} />}
          </>
        }
      >
        <div {...stylex.props(s.body)}>
          {change ? (
            <>
              <DiffView rows={change.rows} />
              <small {...stylex.props(s.small)}>{t('결과')}</small>
              <CodeBlock code={result} language="plaintext" container="section" hasCopyButton={false} hasLanguageLabel={false} isWrapped width="100%" maxHeight={260} xstyle={s.pre} />
            </>
          ) : (
            <>
              <small {...stylex.props(s.small)}>{t('입력')}</small>
              <CodeBlock code={input} language="plaintext" container="section" hasCopyButton={false} hasLanguageLabel={false} isWrapped width="100%" maxHeight={260} xstyle={s.pre} />
              <small {...stylex.props(s.small)}>{t('결과')}</small>
              <CodeBlock code={result} language="plaintext" container="section" hasCopyButton={false} hasLanguageLabel={false} isWrapped width="100%" maxHeight={260} xstyle={s.pre} />
            </>
          )}
        </div>
      </Collapsible>
    </div>
  );
}
