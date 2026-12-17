// Dictation controls (B22-B24): the mic (native shells only), the listening wave with cancel and done, and the
// transcribing spinner. Port of classic L2381-2411 and the buttons at L658-666. Esc cancels while listening.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
import { isNativeApp } from '../../config';
import { nativeVoice } from '../../bridge/native';
import { t } from '../../i18n';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Glyph, MIC_SVG } from './glyphs';
import { WAVE_BARS, levelAt, type VoiceState } from './dictation';
import { styles } from './styles';

// 56 bars, each drawn from the level it was given (classic drawWave, L2395). Runs only while listening.
function Wave() {
  const bars = useRef<Array<HTMLElement | null>>([]);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      for (let i = 0; i < WAVE_BARS; i++) {
        const b = bars.current[i];
        if (b) b.style.height = `${Math.round(levelAt(i) * 34)}px`;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <div aria-hidden="true" {...stylex.props(styles.waveBox)}>
      {Array.from({ length: WAVE_BARS }, (_, i) => (
        <i key={i} ref={el => { bars.current[i] = el; }} {...stylex.props(styles.bar)} />
      ))}
    </div>
  );
}

export function VoiceControls({ state }: { state: VoiceState }) {
  const listening = state === 'listening';
  if (state === 'transcribing') {
    return (
      <>
        <Spinner aria-label={t('받아쓰는 중…')} xstyle={styles.spinWrap} />
        <span {...stylex.props(styles.waitLabel)}>{t('받아쓰는 중…')}</span>
      </>
    );
  }
  if (listening) {
    return (
      <>
        <IconButton label={t('받아쓰기 취소')} variant="ghost" onClick={() => nativeVoice('cancel')} xstyle={styles.round} icon={<span {...stylex.props(styles.ink)}><Icon name="x" /></span>} />
        <Wave />
        <IconButton label={t('받아쓰기 후 보내기')} variant="primary" onClick={() => nativeVoice('done')} xstyle={[styles.round, styles.send]} icon={<span {...stylex.props(styles.inkOnAccent)}><Icon name="check" /></span>} />
      </>
    );
  }
  if (!isNativeApp) return null;
  return (
    <IconButton label={t('받아쓰기')} tooltip={t('받아쓰기')} variant="ghost" onClick={() => nativeVoice('start')} xstyle={styles.round} icon={<Glyph markup={MIC_SVG} />} />
  );
}
