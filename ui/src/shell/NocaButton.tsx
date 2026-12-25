// NOCA's button beside the profile at the bottom of the sidebar (Mac app only: the bar it opens floats over every app).
//   not installed, being installed or deleted: no button (Plugins installs it)
//   a macOS permission or Claude is missing: a dot, and it goes to where that is set right
//   installed: opens and closes the bar · while NOCA works, or waits for an answer: a dot that says so
import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { IconButton } from '@astryxdesign/core/IconButton';
import { ServiceLogo } from '../components/ServiceLogo';
import { nativeBar } from '../bridge/native';
import { useShellEvent } from '../bridge/useShellEvent';
import { isNativeApp, isWinApp } from '../config';
import { pick } from '../i18n';
import { addons } from '../state/addons';
import { navigate } from '../state/route';

const s = stylex.create({
  button: { position: 'relative', width: 44, height: 44, borderRadius: 12, flex: 'none', padding: 0 },
  on: { backgroundColor: 'var(--rise-selected)' },
  wrap: { position: 'relative', display: 'flex' },
  dot: { position: 'absolute', top: -3, right: -4, width: 7, height: 7, borderRadius: '50%', backgroundColor: 'var(--rise-ok)' },
  wait: { backgroundColor: 'var(--rise-warn)' },
});

export function NocaButton() {
  const i = addons.useStore(x => x.noca);
  const [open, setOpen] = useState(false);
  useShellEvent('riseBar', setOpen);
  if (!isNativeApp || isWinApp || !i?.supported || !i.installed || i.state === 'removing' || i.state === 'installing') return null;
  const fix = i.need.length ? 'plugins' : !i.claude ? 'settings/brains' : '';
  const busy = i.state === 'working' || (i.state === 'starting' && i.job);
  const label = fix ? (i.need.length ? pick('NOCA · macOS의 허락 필요', 'NOCA · needs a macOS permission') : pick('NOCA · Claude 연결 필요', 'NOCA · needs Claude'))
    : i.state === 'asking' ? pick('NOCA · 답을 기다리는 중', 'NOCA · waiting for your answer') : busy ? pick('NOCA · 일하는 중', 'NOCA · working') : open ? pick('NOCA 닫기', 'Hide NOCA') : pick('NOCA 열기', 'Open NOCA');
  return (
    <IconButton label={label} tooltip={label} variant="ghost" aria-pressed={open} data-noca-button={fix ? 'fix' : i.state} xstyle={[s.button, open && s.on]}
      icon={<span {...stylex.props(s.wrap)}><ServiceLogo id="noca" size={20} />{(fix || busy || i.state === 'asking') && <span aria-hidden="true" {...stylex.props(s.dot, (!!fix || i.state === 'asking') && s.wait)} />}</span>}
      onClick={() => { if (fix) navigate(fix); else nativeBar({ action: 'toggle' }); }} />
  );
}
