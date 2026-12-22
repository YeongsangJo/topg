// The user's side of a message: attachment chips, and skill and @plugin tags in the text (classic splitFiles L822-826,
// fileChips L835-840, hlSkill L2449-2452). Skill and plugin names load once, when the chat view first mounts.
import * as stylex from '@stylexjs/stylex';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { Fragment, type ReactNode } from 'react';
import * as ep from '../api/endpoints';
import { pick } from '../i18n';
import { createStore } from '../state/store';

const s = stylex.create({
  files: { display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: '75%', '@media (max-width: 640px)': { maxWidth: '88%' } },
  file: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderRadius: 14,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 8,
    paddingRight: 14,
    width: 240,
    maxWidth: '100%',
    boxSizing: 'border-box',
    backgroundColor: 'var(--color-background-surface)',
    color: 'inherit',
    textDecoration: 'none',
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 'none',
    color: 'var(--color-on-accent)',
  },
  meta: { minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.35 },
  name: { fontSize: 13, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  sub: { fontSize: 12, color: 'var(--color-text-secondary)' },
  image: {
    display: 'block',
    maxWidth: 'min(260px, 100%)',
    maxHeight: 260,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
  },
  tag: {
    color: 'var(--rise-skill)',
    backgroundColor: 'var(--rise-skill-bg)',
    borderRadius: 6,
    boxShadow: '0 0 0 2px var(--rise-skill-bg)',
  },
});

// "[첨부 파일]" block at the end of a user message becomes the file list.
export function splitFiles(content: string): [string, string[]] {
  const m = content.match(/\n*\[첨부 파일\]\n([\s\S]*)$/);
  if (!m || m.index === undefined) return [content, []];
  return [content.slice(0, m.index), m[1].split('\n').map(x => x.replace(/^-\s*/, '').trim()).filter(Boolean)];
}

const isImage = (name: string) => /\.(png|jpe?g|gif|webp|heic|bmp|svg)$/i.test(name);
const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()! : pick('파일', 'FILE')).toUpperCase().slice(0, 6);
// Icon background by file type (topgTheme localTokens --rise-file-*).
function fileColor(name: string): string {
  const e = extOf(name).toLowerCase();
  if (e === 'pdf') return 'var(--rise-file-pdf)';
  if (/^(docx?|pages|hwpx?|rtf)$/.test(e)) return 'var(--rise-file-doc)';
  if (/^(xlsx?|csv|numbers)$/.test(e)) return 'var(--rise-file-sheet)';
  if (/^(pptx?|key)$/.test(e)) return 'var(--rise-file-slide)';
  if (/^(mp3|wav|m4a|mp4|mov)$/.test(e)) return 'var(--rise-file-media)';
  return 'var(--rise-file-other)';
}

// Saved upload: GET /api/files/{cid}/{name} (cid is the folder above the file).
export function fileURL(path: string): string {
  const parts = path.split('/');
  return `/api/files/${parts.at(-2)}/${encodeURIComponent(parts.at(-1)!)}`;
}

export function FileChips({ paths }: { paths: string[] }) {
  return (
    <div {...stylex.props(s.files)}>
      {paths.map(p => {
        const name = p.split('/').pop() ?? p;
        if (isImage(name)) {
          return (
            <a key={p} href={fileURL(p)} target="_blank" rel="noopener noreferrer">
              <img src={fileURL(p)} alt={name} {...stylex.props(s.image)} />
            </a>
          );
        }
        return (
          <Tooltip key={p} content={name}>
            <a href={fileURL(p)} target="_blank" rel="noopener noreferrer" {...stylex.props(s.file)}>
              <span {...stylex.props(s.icon)} style={{ backgroundColor: fileColor(name) }}>
                <FileGlyph />
              </span>
              <span {...stylex.props(s.meta)}>
                <b {...stylex.props(s.name)}>{name}</b>
                <span {...stylex.props(s.sub)}>{extOf(name)}</span>
              </span>
            </a>
          </Tooltip>
        );
      })}
    </div>
  );
}

function FileGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
      <path d="M14 3v5h5" />
    </svg>
  );
}

// Skill and plugin names, loaded once.
// A store, so a user message re-renders when the names arrive (useTagSources).
const tagSources = createStore({ skills: new Set<string>(), plugins: [] as string[] });
let loading = false;
export function loadTagSources(): void {
  if (loading) return;
  loading = true;
  void ep.getSkills().then(list => { tagSources.set({ skills: new Set(list.map(x => x.name)) }); }).catch(() => { loading = false; });
  void ep.listPlugins().then(list => {
    tagSources.set({ plugins: (list as Array<{ name?: string }>).map(p => p.name ?? '').filter(Boolean).sort((a, b) => b.length - a.length) });
  }).catch(() => undefined);
}
// Subscribes the calling message to the tag names (they load after the first render).
export function useTagSources(): void {
  tagSources.useStore(x => x.skills);
  tagSources.useStore(x => x.plugins);
}

// A saved "/skill" and "@Plugin" mentions get the tag look, anywhere in the sentence (same rule as the input: composer/slash.ts tagRegex).
export function highlightTags(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const rest = text;
  const { skills, plugins } = tagSources.get();
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = [
    ...(skills.size ? [`/(?:${[...skills].sort((a, b) => b.length - a.length).map(esc).join('|')})`] : []),
    ...(plugins.length ? [`@(?:${plugins.map(esc).join('|')})`] : []),
  ];
  if (!parts.length) {
    out.push(rest);
    return out;
  }
  const re = new RegExp(`(^|\\s)((?:${parts.join('|')}))(?=\\s|$|[.,!?])`, 'gi');
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest))) {
    const at = m.index + m[1].length;
    if (at > last) out.push(<Fragment key={`t${last}`}>{rest.slice(last, at)}</Fragment>);
    out.push(<span key={`m${at}`} {...stylex.props(s.tag)}>{m[2]}</span>);
    last = at + m[2].length;
  }
  if (last < rest.length) out.push(<Fragment key="end">{rest.slice(last)}</Fragment>);
  return out;
}
