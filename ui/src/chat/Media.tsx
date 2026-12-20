// Things an answer shows inline: a picture, video, sound, PDF, HTML app or 3D model that the answer points to with
// ![caption](path). The brain serves the file (app.py share_raw, fs_raw; HTML and SVG under a sandbox CSP). The
// viewer is picked by extension. 3D and .sim.json use the Files panel viewer (/files?embed=...), so one viewer
// serves both places. HTML runs in an iframe with sandbox="allow-scripts" and no same-origin, so it cannot call the
// brain API with the user's session.
import * as stylex from '@stylexjs/stylex';
import { useRef, useState } from 'react';
import { t } from '../i18n';
import { openArtifact } from '../panels/artifactState';
import { Player } from './Player';
import { Button } from '@astryxdesign/core/Button';
import { Link } from '@astryxdesign/core/Link';
import { Lightbox } from '@astryxdesign/core/Lightbox';

export type MediaKind = 'image' | 'video' | 'audio' | 'pdf' | 'html' | '3d';

const KIND: Record<string, MediaKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image', bmp: 'image', svg: 'image', avif: 'image',
  mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', ogv: 'video',
  mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', oga: 'audio', flac: 'audio', opus: 'audio',
  pdf: 'pdf',
  html: 'html', htm: 'html',
  glb: '3d', gltf: '3d', obj: '3d', stl: '3d', ply: '3d', fbx: '3d', '3mf': '3d', dae: '3d',
};
const SHARE_AT = '/home/agent/Share/';

// A whole line that is ![caption](/absolute/path) or [name](/absolute/path). Group 1 caption, group 2 path.
export const MEDIA_LINE = /^\s*!?\[([^\]]*)\]\(((?:\/|[A-Za-z]:\/)[^)\n]+)\)\s*$/;

// The kind of a local file reference, or null (web links and other paths stay text).
export function mediaKind(src: string): MediaKind | null {
  if (src.startsWith('/api/')) return null;
  const p = src.split('?')[0].toLowerCase();
  if (p.endsWith('.sim.json')) return '3d';
  return KIND[p.slice(p.lastIndexOf('.') + 1)] ?? null;
}

export const mediaUrl = (src: string) =>
  (src.startsWith(SHARE_AT) ? '/api/share/raw?path=' : '/api/fs/raw?path=') + encodeURIComponent(src);
export const embedUrl = (src: string) => '/files?embed=' + encodeURIComponent(src);

const s = stylex.create({
  fig: { margin: 0, marginTop: 8, marginBottom: 12, maxWidth: '100%' },
  img: {
    display: 'block', maxWidth: '100%', maxHeight: 480, width: 'auto', height: 'auto', objectFit: 'contain',
    borderRadius: 12, borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    backgroundColor: 'var(--rise-code)', cursor: 'zoom-in',
  },
  imgBtn: { display: 'block', padding: 0, borderWidth: 0, background: 'none', maxWidth: '100%', cursor: 'zoom-in' },
  media: { display: 'block', width: '100%', maxWidth: '100%', borderRadius: 12, backgroundColor: 'var(--rise-code)' },
  frame: {
    display: 'block', width: '100%', maxWidth: '100%', height: 420, borderRadius: 12,
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', backgroundColor: 'var(--rise-code)',
  },
  cap: { marginTop: 6, fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  acts: { display: 'flex', gap: 14, marginTop: 4, fontSize: 13 },
  act: {
    color: 'var(--color-text-secondary)', textDecoration: 'underline', textUnderlineOffset: 3, padding: 0,
    font: 'inherit', ':hover': { color: 'var(--color-text-primary)' },
  },
});

export function Media({ src, alt, kind }: { src: string; alt: string; kind: MediaKind }) {
  const url = kind === '3d' ? embedUrl(src) : mediaUrl(src);
  const frame = useRef<HTMLIFrameElement>(null);
  const [big, setBig] = useState(false);

  let body;
  if (kind === 'image') {
    body = (
      <button type="button" aria-label={alt || t('열기')} onClick={() => setBig(true)} {...stylex.props(s.imgBtn)}>
        <img src={url} alt={alt} {...stylex.props(s.img)} />
      </button>
    );
  } else if (kind === 'video') {
    body = <Player kind="video" preload="metadata" src={url} xstyle={s.media} />;
  } else if (kind === 'audio') {
    body = <Player kind="audio" preload="metadata" src={url} xstyle={s.media} />;
  } else if (kind === 'html') {
    body = <iframe ref={frame} title={alt || 'HTML'} src={url} sandbox="allow-scripts" allow="fullscreen" {...stylex.props(s.frame)} />;
  } else {
    body = <iframe ref={frame} title={alt || kind} src={url} allow="fullscreen" {...stylex.props(s.frame)} />;
  }
  const fullscreen = () => {
    const f = frame.current;
    const fallback = () => window.open(open, '_blank', 'noopener');
    if (!f?.requestFullscreen) return void fallback();
    f.requestFullscreen().catch(fallback);
  };
  // An HTML app opens through a wrapper page that only holds the sandboxed frame (the brain refuses to serve
  // scripted files as a top-level page, so the app never runs at the brain's own address).
  const open = kind === 'html' ? '/api/fs/page?path=' + encodeURIComponent(src) : url;

  return (
    <figure {...stylex.props(s.fig)}>
      {body}
      {alt && <figcaption {...stylex.props(s.cap)}>{alt}</figcaption>}
      <div {...stylex.props(s.acts)}>
        <Link href={open} target="_blank" type="inherit" color="secondary" hasUnderline xstyle={s.act}>{t('열기')}</Link>
        {(kind === 'html' || kind === '3d' || kind === 'pdf') && (
          <Button label={t('전체 화면')} variant="ghost" size="sm" onClick={fullscreen} xstyle={s.act} />
        )}
        <Button label={t('옆에서 열기')} variant="ghost" size="sm" onClick={() => openArtifact(src)} xstyle={s.act} />
      </div>
      <Lightbox isOpen={big} onOpenChange={setBig} media={{ src: url, alt }} />
    </figure>
  );
}
