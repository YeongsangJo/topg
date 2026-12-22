// Side panel for one artifact of the chat (see artifacts.ts): large, in the right-hand slot, width kept by Grip like Files
// and Computer. HTML runs in a sandbox="allow-scripts" frame, the same as the inline viewer (chat/Media.tsx); nothing here
// loosens it. Older HTML versions run from the text their answer wrote (srcDoc, same sandbox).
import { Player } from '../chat/Player';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { ToggleButton, ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { chats, chatOf } from '../state/chats';
import { t } from '../i18n';
import { copyText } from '../lib/copy';
import { showToast } from '../components/Toast';
import { Markdown } from '../chat/Markdown';
import { embedUrl, mediaUrl } from '../chat/Media';
import { Grip } from './Grip';
import { gState } from './state';
import { artifactUi, closeArtifact } from './artifactState';
import { sameKey, versionsOf } from './artifacts';

const porsche = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

const s = stylex.create({
  panel: {
    flex: '0 1 auto',
    width: 'var(--rise-panel-w, min(46vw, 640px))',
    position: 'relative',
    minWidth: 340,
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--color-background-surface)',
    zIndex: 25,
    '@media (min-width: 901px)': { boxShadow: 'inset 1px 0 0 var(--color-border)', maxWidth: 'calc(100vw - 360px)' },
    '@media (max-width: 900px)': { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: 'auto', height: 'auto', maxWidth: 'none', minWidth: 0 },
  },
  hidden: { display: 'none' },
  head: { display: 'flex', flexDirection: 'column', gap: 8, paddingInline: 14, paddingBlock: 10, minWidth: 0 },
  title: {
    minWidth: 0, fontFamily: porsche, fontWeight: 600, fontSize: 15,
    color: 'var(--color-text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  versions: { display: 'flex', flexWrap: 'wrap' },
  acts: { display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  body: { flex: 1, minHeight: 0, overflow: 'auto', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  frame: { display: 'block', width: '100%', height: '100%', borderWidth: 0, backgroundColor: 'var(--rise-code)' },
  media: { display: 'block', maxWidth: '100%', maxHeight: '100%', margin: 'auto', objectFit: 'contain' },
  pre: { margin: 0, padding: 16, fontFamily: 'var(--font-family-code)', fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre', overflow: 'auto', minHeight: '100%', backgroundColor: 'var(--rise-code)', boxSizing: 'border-box' },
  doc: { padding: 16 },
  empty: { padding: 16, fontSize: 14, color: 'var(--color-text-secondary)' },
});

export function ArtifactPanel() {
  const ui = artifactUi.useStore(x => x);
  const messages = chats.useStore(x => chatOf(x, x.current).messages);
  const all = useMemo(() => versionsOf(messages), [messages]);
  const [copied, setCopied] = useState(false);

  // Files or Computer opened: this panel steps aside.
  useEffect(() => gState.subscribe(() => {
    const g = gState.get();
    if (artifactUi.get().open && (g.filesOpen || g.vmOpen)) closeArtifact();
  }), []);

  const same = sameKey(all, ui.key);
  if (!ui.open || same.length === 0) return null;
  const newest = same[0];
  const cur = same.find(v => v.msg === ui.msg) ?? newest;
  const isNewest = cur === newest;
  const url = cur.path ? (cur.kind === '3d' ? embedUrl(cur.path) : mediaUrl(cur.path)) : '';
  // The file on disk is the newest version. Older HTML versions run from the text their answer wrote.
  const fromText = cur.kind === 'html' && !isNewest && cur.text !== undefined;

  let view;
  if (cur.kind === 'code') view = <pre {...stylex.props(s.pre)}><code>{cur.text}</code></pre>;
  else if (cur.kind === 'md') view = cur.text ? <div {...stylex.props(s.doc)}><Markdown text={cur.text} /></div> : <div {...stylex.props(s.empty)}>{t('파일')}</div>;
  else if (cur.kind === 'html') {
    view = fromText
      ? <iframe srcDoc={cur.text} title={cur.title} sandbox="allow-scripts" allow="fullscreen" {...stylex.props(s.frame)} />
      : <iframe src={url} title={cur.title} sandbox="allow-scripts" allow="fullscreen" {...stylex.props(s.frame)} />;
  } else if (cur.kind === 'image') view = <img src={url} alt={cur.title} {...stylex.props(s.media)} />;
  else if (cur.kind === 'video') view = <Player kind="video" src={url} xstyle={s.media} />;
  else if (cur.kind === 'audio') view = <Player kind="audio" src={url} />;
  else view = <iframe src={url} title={cur.title} allow="fullscreen" {...stylex.props(s.frame)} />;

  const copy = () => {
    if (!cur.text) return;
    void copyText(cur.text).then(ok => {
      if (!ok) return;
      setCopied(true);
      showToast(t('복사됨'));
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  // Downloads: the text this version wrote, or the file itself. HTML opens through the brain's wrapper page (Media.tsx).
  const download = cur.text !== undefined
    ? `data:text/plain;charset=utf-8,${encodeURIComponent(cur.text)}`
    : url;
  const open = cur.kind === 'html' && cur.path ? '/api/fs/page?path=' + encodeURIComponent(cur.path) : url;

  return (
    <div {...stylex.props(s.panel)}>
      <Grip />
      <div {...stylex.props(s.head)}>
        <Tooltip content={cur.title}>
          <div {...stylex.props(s.title)}>{cur.title}</div>
        </Tooltip>
        {same.length > 1 && (
          <div {...stylex.props(s.versions)}>
            <ToggleButtonGroup
              label={t('버전')}
              type="single"
              size="sm"
              value={String(cur.msg)}
              onChange={v => { if (typeof v === 'string') artifactUi.set({ msg: Number(v) }); }}
            >
              {same.map((v, i) => (
                <ToggleButton key={v.msg} label={`${t('버전')} ${same.length - i}`} value={String(v.msg)} size="sm" />
              ))}
            </ToggleButtonGroup>
          </div>
        )}
        <div {...stylex.props(s.acts)}>
          {cur.text && <Button label={copied ? t('복사됨') : t('복사')} variant="ghost" size="sm" onClick={copy} />}
          {(cur.text !== undefined || url) && (
            <Link href={download} download={cur.title} hasUnderline>{t('내려받기')}</Link>
          )}
          {url && <Link href={open} target="_blank" rel="noopener noreferrer" hasUnderline>{t('새 탭에서 열기')}</Link>}
          <Button label={t('닫기')} variant="secondary" size="sm" onClick={closeArtifact} />
        </div>
      </div>
      <div {...stylex.props(s.body)}>{view}</div>
    </div>
  );
}
