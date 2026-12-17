// Video / audio with RISE's own volume slider: the Mac app's built-in media bar only mutes, it cannot set the level.
// The level is kept per browser (localStorage rise-volume) so every player starts at the last one.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { Slider } from '@astryxdesign/core/Slider';

const KEY = 'rise-volume';
const saved = (): number => { try { const v = Number(localStorage.getItem(KEY)); return v >= 0 && v <= 1 && localStorage.getItem(KEY) !== null ? v : 1; } catch { return 1; } };

const s = stylex.create({
  wrap: { display: 'flex', flexDirection: 'column', gap: 6, width: '100%' },
  vol: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--color-text-secondary)' },
  range: { flex: '0 1 160px', minWidth: 80 },
});

export function Player({ kind, src, preload, xstyle }: { kind: 'video' | 'audio'; src: string; preload?: 'metadata'; xstyle?: stylex.StyleXStyles }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [v, setV] = useState(saved);
  useEffect(() => { if (ref.current) ref.current.volume = v; }, [v, src]);
  const change = (n: number) => { setV(n); try { localStorage.setItem(KEY, String(n)); } catch { /* no storage */ } };
  const Tag = kind;
  return (
    <div {...stylex.props(s.wrap)}>
      <Tag ref={ref} controls preload={preload} src={src} {...stylex.props(xstyle)} />
      <div {...stylex.props(s.vol)}>
        <span>{t('볼륨')}</span>
        <Slider label={t('볼륨')} isLabelHidden value={v} min={0} max={1} step={0.05} valueDisplay="none"
          onChange={change} width="100%" containerXstyle={s.range} />
        <span>{Math.round(v * 100)}%</span>
      </div>
    </div>
  );
}
