// Markdown for assistant answers (S13). Port of classic `md` and `inline` (index.html L750-793), built as React
// elements, so text is escaped by React (classic escapes first, same effect). Capability is the classic one:
// paragraphs, h1-h3, one nested list level, blockquote, pipe tables, fenced code with copy, `code`, **bold**,
// *em*, and http(s) links that open in a new tab. Paragraph, heading, list and quote sizes and margins are in
// styles/global.css (`[data-rise-md]`): Astryx's reset sits above StyleX for those elements.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { copyText } from '../lib/copy';
import { t } from '../i18n';
import { Media, MEDIA_LINE, mediaKind } from './Media';
import { openArtifact } from '../panels/artifactState';
import { CODE_LINES, hashText } from '../panels/artifacts';
import { Button } from '@astryxdesign/core/Button';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table';

const s = stylex.create({
  root: { overflowWrap: 'anywhere', lineHeight: 1.7 },   // classic body line height (1.7)

  li: { marginTop: 4, marginBottom: 4, display: 'list-item' },
  code: {
    fontFamily: 'var(--font-family-code)',
    fontSize: 13,
    lineHeight: 1.5,
    backgroundColor: 'var(--rise-code)',
    paddingBlock: 2,
    paddingInline: 6,
    borderRadius: 6,
  },
  quote: {
    paddingLeft: 14,
    borderLeftWidth: 3,
    borderLeftStyle: 'solid',
    borderLeftColor: 'var(--color-border)',
    color: 'var(--color-text-secondary)',
  },
  link: { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3, textDecorationColor: 'var(--color-text-secondary)' },
  codeBox: {
    marginTop: 0,
    marginBottom: 12,
    marginLeft: 0,
    marginRight: 0,
    borderRadius: 12,
    ':last-child': { marginBottom: 0 },
  },
  copyCode: {
    fontSize: 12,
    color: 'var(--color-text-secondary)',
    paddingBlock: 2,
    paddingInline: 6,
    borderRadius: 6,
    ':hover': { color: 'var(--color-text-primary)' },
  },
  tableWrap: {
    display: 'block',
    overflowX: 'auto',
    maxWidth: '100%',
    marginTop: 0,
    marginBottom: 14,
    marginLeft: 0,
    marginRight: 0,
    ':last-child': { marginBottom: 0 },
  },
  table: { fontSize: 14 },
  th: {
    fontWeight: 600,
    textAlign: 'left',
    verticalAlign: 'top',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: 'var(--color-border)',
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 0,
    paddingRight: 14,
  },
  td: {
    textAlign: 'left',
    verticalAlign: 'top',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: 'var(--color-border)',
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 0,
    paddingRight: 14,
  },
});

// Inline grammar, one pass: `code` first (its text is not formatted), then **bold**, *em*, [text](https://url).
const INLINE = /`([^`]+)`|\*\*(.+?)\*\*|(?<!\*)\*([^*\n]+)\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

export function inline(src: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = new RegExp(INLINE.source, 'g');
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const k = out.length;
    if (m[1] !== undefined) out.push(<code key={k} {...stylex.props(s.code)}>{m[1]}</code>);
    else if (m[2] !== undefined) out.push(<strong key={k}>{inline(m[2])}</strong>);
    else if (m[3] !== undefined) out.push(<em key={k}>{inline(m[3])}</em>);
    else out.push(<a key={k} href={m[5]} target="_blank" rel="noopener noreferrer" {...stylex.props(s.link)}>{inline(m[4])}</a>);
    last = re.lastIndex;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

const LIST_LINE = /^\s*([-*]|\d+\.)\s+/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|[\s:|-]+\|\s*$/;
const STOP = /^(```|#{1,3}\s|\s*([-*]|\d+\.)\s|>|\s*\|)/;
// A line that shows a local picture, video, PDF, HTML app or 3D model (see Media.tsx). Other local paths stay text.
const mediaOf = (l: string) => { const m = l.match(MEDIA_LINE), k = m && mediaKind(m[2]); return m && k ? { alt: m[1], src: m[2], kind: k } : null; };

// Block grammar, a port of classic `md`. Returns React nodes.
export function renderMarkdown(src: string): ReactNode[] {
  const lines = String(src).replace(/\r/g, '').split('\n');
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const key = out.length;
    const media = mediaOf(l);
    if (media) {
      out.push(<Media key={key} alt={media.alt} src={media.src} kind={media.kind} />);
      i++;
      continue;
    }
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push(<MdCode key={key} lang={lang || 'code'} code={body.join('\n')} />);
      continue;
    }
    if (TABLE_ROW.test(l) && TABLE_SEP.test(lines[i + 1] ?? '')) {
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(l);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        <div key={key} {...stylex.props(s.tableWrap)}>
          <Table density="compact" dividers="rows" xstyle={s.table}>
            <TableHeader>
              <TableRow>{head.map((c, j) => <TableHeaderCell key={j} xstyle={s.th}>{inline(c)}</TableHeaderCell>)}</TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r, j) => <TableRow key={j}>{r.map((c, k) => <TableCell key={k} xstyle={s.td}>{inline(c)}</TableCell>)}</TableRow>)}
            </TableBody>
          </Table>
        </div>,
      );
      continue;
    }
    const h = l.match(/^(#{1,3})\s+(.*)/);
    if (h) {
      const level = h[1].length;
      const content = inline(h[2]);
      out.push(level === 1
        ? <h1 key={key}>{content}</h1>
        : level === 2 ? <h2 key={key}>{content}</h2>
        : <h3 key={key}>{content}</h3>);
      i++;
      continue;
    }
    if (LIST_LINE.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const items: { text: ReactNode[]; nested: ReactNode[][] }[] = [];
      while (i < lines.length && LIST_LINE.test(lines[i])) {
        const nested = /^\s{2,}/.test(lines[i]);
        const text = inline(lines[i].replace(LIST_LINE, ''));
        if (nested && items.length) items[items.length - 1].nested.push(text);
        else items.push({ text, nested: [] });
        i++;
      }
      const list = (
        <>
          {items.map((it, j) => (
            <li key={j} {...stylex.props(s.li)}>
              {it.text}
              {it.nested.length > 0 && (
                <ul>{it.nested.map((n, k) => <li key={k} {...stylex.props(s.li)}>{n}</li>)}</ul>
              )}
            </li>
          ))}
        </>
      );
      out.push(ordered
        ? <ol key={key}>{list}</ol>
        : <ul key={key}>{list}</ul>);
      continue;
    }
    if (/^>\s?/.test(l)) {
      const b: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) b.push(lines[i++].replace(/^>\s?/, ''));
      out.push(<blockquote key={key} {...stylex.props(s.quote)}>{inline(b.join(' '))}</blockquote>);
      continue;
    }
    if (!l.trim()) {
      i++;
      continue;
    }
    const p: ReactNode[] = [];
    while (i < lines.length && lines[i].trim() && !STOP.test(lines[i]) && !mediaOf(lines[i])) {
      if (p.length) p.push(<br key={`b${p.length}`} />);
      p.push(...inline(lines[i++]));
    }
    if (p.length) out.push(<p key={key}>{p}</p>);
    else {
      out.push(<p key={key}>{inline(l)}</p>);
      i++;
    }
  }
  return out;
}

function MdCode({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = () => {
    void copyText(code).then(ok => {
      if (!ok) return;
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <CodeBlock
      code={code}
      language="plaintext"
      title={lang}
      container="card"
      hasCopyButton={false}
      hasLanguageLabel={false}
      width="100%"
      xstyle={s.codeBox}
      endContent={(
        <>
          {code.split('\n').length > CODE_LINES && (
            <Button label={t('옆에서 열기')} variant="ghost" size="sm" onClick={() => openArtifact('code:' + hashText(code))} xstyle={s.copyCode} />
          )}
          <Button label={copied ? t('복사됨') : t('복사')} variant="ghost" size="sm" onClick={copy} xstyle={s.copyCode} />
        </>
      )}
    />
  );
}

// The answer body. Classic class `.rise`.
export function Markdown({ text }: { text: string }) {
  return <div data-rise-md {...stylex.props(s.root)}>{renderMarkdown(text)}</div>;
}
