// Computer panel (PARITY G5-G8): the agent's own computer in an iframe. Shows "보는 중" (watching) until the user takes over,
// then "내가 조작 중" (in control). A transparent shield blocks the screen until then (classic .vshield).
// A macOS VM (mac.available in /api/vm) adds a Linux | Mac switch. The view URLs carry a password: never log or show them.
import * as stylex from '@stylexjs/stylex';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Spinner } from '@astryxdesign/core/Spinner';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { Icon } from '../components/Icon';
import { confirmAction } from '../components/Confirm';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Slider } from '@astryxdesign/core/Slider';
import { t } from '../i18n';
import { gState, type VmOs } from './state';
import { refreshVm, setVmOs, showComputer, takeOver } from './actions';
import { Grip } from './Grip';
import { isNativeApp, isWinApp } from '../config';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { emitShell, onShell } from '../bridge/bus';
import { nativeMacVM, nativeVmPower } from '../bridge/native';
import { Menu, type MenuEntry } from '../components/Menu';
import { createStore } from '../state/store';
import { showToast } from '../components/Toast';
import { openCookies } from './CookiePicker';
import type { ReactNode } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { topgTheme } from '../theme/topgTheme';

export { showComputer, takeOver } from './actions';

const styles = stylex.create({
  panel: {
    flex: 'none',
    width: 'var(--rise-panel-w, min(46vw, 640px))',
    position: 'relative',
    minWidth: 340,
    height: '100%',
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: 'var(--color-background-surface)',
    zIndex: 25,
    '@media (min-width: 901px)': { boxShadow: 'inset 1px 0 0 var(--color-border)', maxWidth: 'calc(100vw - 360px)' },   // classic .fpanel border-left (see FilesPanel)
    '@media (max-width: 900px)': { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: 'auto', height: 'auto', maxWidth: 'none', minWidth: 0 },
  },
  hidden: { display: 'none' },
  bar: {
    flex: 'none',
    height: 48,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    paddingInlineStart: 16,
    paddingInlineEnd: 10,
    minWidth: 0,
    '@media (max-width: 480px)': { gap: 4, paddingInlineStart: 10, paddingInlineEnd: 4 },
    boxShadow: 'inset 0 -1px 0 var(--color-border)',   // classic .vbar border-bottom (index.html L84), as a shadow (see FilesPanel)
  },
  title: { flex: 'none', whiteSpace: 'nowrap' },
  state: {
    flex: '1 1 0',
    minWidth: 0,
    fontSize: 13,
    color: 'var(--color-text-secondary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  switch: { flex: 'none' },
  vol: { flex: 'none', position: 'relative' },
  volPop: {
    position: 'absolute', top: 'calc(100% + 6px)', right: 0, zIndex: 40, display: 'flex', alignItems: 'center', gap: 8,
    padding: '8px 12px', boxSizing: 'border-box', fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap',
  },
  volRange: { width: 120 },
  take: { flex: 'none' },
  // Icon buttons: the Astryx IconButton draws the look; these set the size only.
  close: {
    width: 36,
    height: 36,
    '@media (max-width: 480px)': { width: 28 },
    flex: 'none',
  },
  powerOn: { color: '#3fb950' },
  silent: { opacity: 0.55 },
  wrap: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    backgroundColor: 'var(--rise-vm-bg)',
  },
  mine: { boxShadow: 'inset 0 0 0 2px var(--hl)' },
  frame: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, width: '100%', height: '100%', borderWidth: 0, display: 'block' },
  // The screen not shown stays laid out at full size (WebKit leaves a display:none screen at 0x0 and draws it black when shown).
  away: { visibility: 'hidden', pointerEvents: 'none' },
  shield: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  shieldOff: { display: 'none' },
  off: { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', justifyContent: 'center', color: '#8e8e8e', fontSize: 14, zIndex: 2, paddingInline: 16, textAlign: 'center' },
});

// Mac VM start (Mac app only): the app runs macvm/start.sh and reports each step with window.riseMacVM(step, pct).
const MAC_FAIL: Record<string, string> = {
  intel: 'Apple Silicon Mac 전용', space: '디스크 공간 부족 (45GB 필요)', network: '내려받기 실패',
  checksum: '내려받기 실패', install: '설치 실패', start: '켜기 실패', brain: '켜기 실패', disk: '디스크 쓰기 실패', missing: '켜기 실패', app: '앱 다시 열기 필요',
  cancel: '취소됨', setup: '준비 실패', delete: '삭제 실패',
};
function macStepLabel(step: string, pct: number): string {
  if (step === 'download') return `${t('macOS 받는 중')} ${pct}%`;
  if (step === 'install') return `${t('macOS 설치 중')} ${pct}%`;
  if (step === 'lume' || step === 'setup') return t('준비 중');
  if (step === 'delete') return t('삭제 중');
  if (step === 'start' || step === 'done' || step === 'ask') return t('켜는 중');
  if (step.startsWith('fail')) return t(MAC_FAIL[step.slice(5)] ?? '켜기 실패');
  return t('Mac 꺼져 있음');
}

// The last step lives in the shell bus (replayed), so switching to Linux and back keeps "Starting" instead of offering the button
// again. 'ask' is the page's own step right after the click: an app that never answers (an older app still open) shows 'fail:app'.
let lastStep = '';
let deleting = false;   // a delete the user asked for is running: say so when it is done
onShell('riseMacVM', p => {
  lastStep = p.step;
  if (deleting && !macBusyStep(p.step)) {
    deleting = false;
    if (p.step === '') showToast(`Mac · ${t('삭제됨')}`);
  }
});
// What is on this Mac's disk. The Mac app answers when asked (the panel shows the Mac) and after every install, cancel or
// delete, so the screen offers only what makes sense: Install when there is no Mac, Turn on / Reinstall / Delete when there is.
onShell('riseMacState', p => gState.set({ vmMacInstalled: p.installed, vmMacPartial: p.partial }));
const askMacState = () => { if (isNativeApp && !isWinApp) nativeVmPower('mac', 'status'); };

function startMac() {
  emitShell('riseMacVM', { step: 'ask', pct: 0 });
  nativeMacVM();
  setTimeout(() => { if (lastStep === 'ask') emitShell('riseMacVM', { step: 'fail:app', pct: 0 }); }, 20000);
}
function macBusyStep(step: string): boolean { return !!step && !step.startsWith('fail') && step !== 'done'; }
function useMacStep() {
  const [s, setS] = useState({ step: '', pct: 0 });
  useEffect(() => onShell('riseMacVM', p => { setS(p); if (p.step === 'done' || p.step === '') void refreshVm(); }, true), []);
  return s;
}

// Turning on or off: a spinner and the step, and a bar while macOS downloads or installs.
// The computer screen is always black: the words and buttons over it use the dark theme, whatever the app's mode.
function OnScreen({ children }: { children: ReactNode }) {
  return (
    <Theme theme={topgTheme} mode="dark">
      <div {...stylex.props(styles.off)}>{children}</div>
    </Theme>
  );
}

function Working({ label, pct, onCancel }: { label: string; pct?: number; onCancel?: () => void }) {
  return (
    <OnScreen>
      <Spinner size="lg" shade="onMedia" />
      <span>{label}</span>
      {pct !== undefined && pct > 0 && <div style={{ width: 'min(280px, 70%)' }}><ProgressBar value={pct} max={100} label={label} /></div>}
      {onCancel && (
        <Button label={t('취소')} variant="secondary" size="sm" onClick={onCancel} />
      )}
    </OnScreen>
  );
}

// Stop a Mac VM download or install that is running (the app ends macvm/start.sh; a download resumes next time), and
// delete the Mac VM with everything it downloaded (macvm/delete.sh). The app answers through riseMacVM.
const MAC_CANCELABLE = ['lume', 'download', 'install'];
const cancelMac = () => { nativeVmPower('mac', 'cancel'); };
// partial = no Mac yet, only what a cancelled or failed install left behind.
async function deleteMac(partial = false) {
  const ask = partial ? { title: '받던 파일 삭제', text: '받던 macOS 설치 파일 삭제' } : { title: 'Mac 삭제', text: '내려받은 macOS와 가상 머신 삭제 (약 25GB)' };
  if (!(await confirmAction({ ...ask, ok: '삭제', danger: true }))) return;
  deleting = true;
  emitShell('riseMacVM', { step: 'delete', pct: 0 });
  nativeVmPower('mac', 'delete');
}
// Installing downloads 20GB: say so before it starts. (Turning on an installed Mac asks nothing.)
async function installMac() {
  if (!(await confirmAction({ title: 'Mac 설치', text: 'macOS 내려받기 20GB · 디스크 45GB 필요', ok: '설치' }))) return;
  startMac();
}
// The app deletes the Mac and goes straight on to a fresh install (one press, no second button to find).
async function reinstallMac() {
  if (!(await confirmAction({ title: 'Mac 재설치', text: '가상 머신을 지우고 macOS를 다시 설치 (내려받기 20GB)', ok: '재설치', danger: true }))) return;
  emitShell('riseMacVM', { step: 'delete', pct: 0 });
  nativeVmPower('mac', 'reinstall');
}

function MacOff() {
  const s = useMacStep();
  const installed = gState.useStore(x => x.vmMacInstalled);
  const busy = macBusyStep(s.step);
  // No Mac on this disk: the only offer is Install. A Mac that is there: Turn on. A step that failed: Try again.
  const missing = installed === false;
  const failed = s.step.startsWith('fail');
  const retry = failed && s.step !== 'fail:cancel' && s.step !== 'fail:delete';
  const label = failed ? macStepLabel(s.step, s.pct) : t(missing ? 'Mac 설치 안 됨' : 'Mac 꺼져 있음');
  const button = retry ? '다시 시도' : missing ? 'Mac 설치' : 'Mac 켜기';
  const press = missing && !retry ? () => void installMac() : startMac;
  if (busy) return <Working label={`Mac · ${macStepLabel(s.step, s.pct)}`} pct={s.step === 'download' || s.step === 'install' ? s.pct : undefined} onCancel={isNativeApp && MAC_CANCELABLE.includes(s.step) ? cancelMac : undefined} />;
  return (
    <OnScreen>
      <span>{label}</span>
      {isNativeApp && !busy && (
        <Button label={t(button)} variant="secondary" size="sm" onClick={press} />
      )}
    </OnScreen>
  );
}

// Turning a computer on or off (native apps only): the app runs docker compose for Linux, macvm/stop.sh for the Mac VM.
// It answers window.riseVmPower twice: {ack} at once, then {on} when its command is done. The page then asks the brain
// (/api/vm) until the computer really is on or off, and only then says so (a just-started Linux takes a few seconds to
// answer). No ack within 10 s = an app from before this feature is still open. Turning the Mac on stays the MacOff button.
const power = createStore<{ target: '' | 'linux' | 'mac'; action: 'start' | 'stop'; ack: boolean }>({ target: '', action: 'stop', ack: false });
const NAME = { linux: 'Linux', mac: 'Mac' } as const;
onShell('riseVmPower', p => {
  const target = p.target === 'mac' ? 'mac' : 'linux';
  if (p.ack) { power.set({ ack: true }); return; }
  if (p.error) { power.set({ target: '', ack: false }); showToast(t(p.on ? '끄기 실패' : '켜기 실패')); void refreshVm(); return; }
  void confirmPower(target, !!p.on);
});
async function confirmPower(target: 'linux' | 'mac', want: boolean) {
  for (let i = 0; i < 60; i++) {
    await refreshVm();
    const s = gState.get();
    if ((target === 'linux' ? s.vmLinuxOn : s.vmMacAvail) === want) {
      if (target === 'mac' && !want) emitShell('riseMacVM', { step: '', pct: 0 });   // back to "Mac 꺼져 있음" + Mac 켜기
      power.set({ target: '', ack: false });
      showToast(`${NAME[target]} · ${t(want ? '켜짐' : '꺼짐')}`);
      return;
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  power.set({ target: '', ack: false });
  showToast(t(want ? '켜기 실패' : '끄기 실패'));
}
function setPower(target: 'linux' | 'mac', action: 'start' | 'stop') {
  power.set({ target, action, ack: false });
  nativeVmPower(target, action);
  setTimeout(() => {
    if (power.get().target !== target || power.get().ack) return;
    power.set({ target: '', ack: false });
    showToast(t('앱 다시 열기 필요'));
  }, 10000);
  setTimeout(() => { if (power.get().target === target) { power.set({ target: '', ack: false }); void refreshVm(); } }, 300000);
}

function PowerState({ target }: { target: 'linux' | 'mac' }) {
  const p = power.useStore(x => x);
  const busy = p.target === target;
  if (busy) return <Working label={`${NAME[target]} · ${t(p.action === 'stop' ? '끄는 중' : '켜는 중')}`} />;
  return (
    <div {...stylex.props(styles.off)}>
      <span>{t('Linux 꺼져 있음')}</span>
      {isNativeApp && !busy && target === 'linux' && (
        <Button label={t('Linux 켜기')} variant="secondary" size="sm" onClick={() => setPower('linux', 'start')} />
      )}
    </div>
  );
}

// Sound from the agent computers. A VNC screen carries no audio stream, only the computer's alert sound (bell), so this sets
// that sound's level in both screens. Off by default; kept per browser (rise-vm-volume).
const VKEY = 'rise-vm-volume';
const savedVol = (): number => { try { const v = localStorage.getItem(VKEY); return v === null ? 0 : Math.min(1, Math.max(0, Number(v) || 0)); } catch { return 0; } };
function applyVol(v: number) {
  document.querySelectorAll<HTMLIFrameElement>('iframe[title="Linux"], iframe[title="Mac"]').forEach(f => {
    try { const a = f.contentDocument?.getElementById('noVNC_bell') as HTMLAudioElement | null; if (a) { a.volume = v; a.muted = v === 0; } } catch { /* not loaded yet */ }
  });
}

function VolumeButton() {
  const [v, setV] = useState(savedVol);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    applyVol(v);
    const again = () => applyVol(v);   // screens that load later
    const frames = document.querySelectorAll('iframe[title="Linux"], iframe[title="Mac"]');
    frames.forEach(f => f.addEventListener('load', again));
    return () => frames.forEach(f => f.removeEventListener('load', again));
  });
  const set = (n: number) => { setV(n); try { localStorage.setItem(VKEY, String(n)); } catch { /* no storage */ } };
  return (
    <div {...stylex.props(styles.vol)}>
      <IconButton
        label={t('소리')}
        tooltip={t('소리')}
        icon={<Icon name="icon_speak" />}
        variant="ghost"
        xstyle={v === 0 ? [styles.close, styles.silent] : styles.close}
        onClick={() => setOpen(o => !o)}
      />
      {open && (
        <Card padding={0} xstyle={styles.volPop} onMouseLeave={() => setOpen(false)}>
          {t('소리')}
          <div style={{ width: 120 }}>
            <Slider label={t('소리')} isLabelHidden min={0} max={1} step={0.05} value={v} onChange={(n: number) => set(n)} />
          </div>
          {v === 0 ? t('끔') : `${Math.round(v * 100)}%`}
        </Card>
      )}
    </div>
  );
}

// Phone widths: the header stays one line by shrinking the title and the take-over pill (its look is inline, see pillReset).
const TIGHT = '(max-width: 480px)';
const useTight = () => useSyncExternalStore(cb => { const m = matchMedia(TIGHT); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => matchMedia(TIGHT).matches);

export function ComputerPanel() {
  const tight = useTight();
  const open = gState.useStore(s => s.vmOpen);
  const started = gState.useStore(s => s.vmStarted);
  const user = gState.useStore(s => s.vmUser);
  const available = gState.useStore(s => s.vmAvailable);
  const macAvail = gState.useStore(s => s.vmMacAvail);
  // Linux | Mac always shown (the Mac VM is Mac-only, so not in the Windows app); an off Mac VM shows its state.
  const hasMac = available && !isWinApp;
  const hasLinux = gState.useStore(s => s.vmLinux) && available;   // false in the build without Docker: the panel is Mac only
  const chosen = gState.useStore(s => s.vmOs);
  // Classic vmShow (L2431-2432): a stored choice that is not available falls back to the one that is.
  const os: VmOs = (chosen === 'mac' && (!hasMac && !macAvail)) || (chosen === 'linux' && !hasLinux) ? (hasLinux ? 'linux' : 'mac') : chosen;
  const macStep = useMacStep();
  const macInstalled = gState.useStore(s => s.vmMacInstalled);
  const macPartial = gState.useStore(s => s.vmMacPartial);
  useEffect(() => { if (open && os === 'mac') askMacState(); }, [open, os]);   // read at the moment of use, not on a timer
  // The Mac VM is Mac-only: no "turn Mac on" in the Windows app. While it is being deleted its screen is already hidden.
  const macOff = !isWinApp && os === 'mac' && (!macAvail || macStep.step === 'delete');
  // The view shown: the Mac VM only when it is available and chosen.
  const linuxView = gState.useStore(s => s.vmView);
  useEffect(() => {   // after a switch, let the shown screen re-fit its size (noVNC scales on resize)
    const f = document.getElementById('rise-vm-frame') as HTMLIFrameElement | null;
    try { f?.contentWindow?.dispatchEvent(new Event('resize')); } catch { /* not loaded yet */ }
  });
  const macView = gState.useStore(s => s.vmMac);
  const linuxOn = gState.useStore(s => s.vmLinuxOn);
  const busy = power.useStore(p => p.target);
  const linuxOff = os === 'linux' && (!linuxOn || busy === 'linux');
  // noVNC does not retry a connection that failed while the computer was off: after it comes back on, load a fresh screen.
  const [linuxGen, setLinuxGen] = useState(0);
  const wasOn = useRef(linuxOn);
  useEffect(() => { if (linuxOn && !wasOn.current) setLinuxGen(g => g + 1); wasOn.current = linuxOn; }, [linuxOn]);
  const [macGen, setMacGen] = useState(0);
  const macWasOn = useRef(macAvail);
  useEffect(() => { if (macAvail && !macWasOn.current) setMacGen(g => g + 1); macWasOn.current = macAvail; }, [macAvail]);
  const macBusy = os === 'mac' && busy === 'mac';
  const menu: MenuEntry[] = [];
  if (isNativeApp && !isWinApp) menu.push({ label: '로그인 가져오기', onSelect: () => openCookies('vm') });
  // Reinstall and Delete only for a Mac that exists and is not in the middle of something (a running install has Cancel on
  // the screen). With no Mac but leftover downloads: one entry that removes them. With nothing on disk: nothing to offer.
  if (isNativeApp && !isWinApp && os === 'mac' && !macBusyStep(macStep.step) && busy !== 'mac') {
    if (macInstalled === true) menu.push({ label: 'Mac 재설치', onSelect: () => void reinstallMac() });
    if (macInstalled !== false) menu.push({ label: 'Mac 삭제', danger: true, onSelect: () => void deleteMac() });
    else if (macPartial) menu.push({ label: '받던 파일 삭제', danger: true, onSelect: () => void deleteMac(true) });
  }
  // Power for the computer shown (native apps run the commands). Off while one is turning on or off.
  const isOn = os === 'linux' ? linuxOn : macAvail;
  const powerLabel = t(`${NAME[os]} ${isOn ? '끄기' : '켜기'}`);   // 'Linux 끄기' … 'Mac 켜기'
  // The power button turns on a Mac that is installed; installing one is the screen's own button (it asks first).
  const canPower = isNativeApp && (os === 'linux' ? hasLinux : hasMac) && !busy && !(os === 'mac' && (macBusyStep(macStep.step) || (!isOn && macInstalled === false)));
  // "Watching" and Take over only mean something while a screen is showing (not while the computer is off or being installed).
  const screenOn = os === 'linux' ? !linuxOff : !macOff && !macBusy;
  const pressPower = () => (os === 'mac' && !isOn ? startMac() : setPower(os, isOn ? 'stop' : 'start'));

  return (
    <div {...stylex.props(styles.panel, !open && styles.hidden)}>
      <Grip />
      <div {...stylex.props(styles.bar)}>
        <Heading level={2} xstyle={styles.title} style={{ fontSize: tight ? 13 : 15, fontWeight: 500, margin: 0 }}>{t('컴퓨터')}</Heading>   {/* inline: the Astryx reset layer sets the heading size (see Confirm.tsx) */}
        <span {...stylex.props(styles.state)}>{screenOn ? t(user ? '내가 조작 중' : '보는 중') : ''}</span>
        {hasMac && hasLinux && (
          <div {...stylex.props(styles.switch)}>
            <SegmentedControl label={t('컴퓨터')} size="sm" value={os} onChange={v => setVmOs(v as VmOs)}>
              <SegmentedControlItem value="linux" label="Linux" />
              <SegmentedControlItem value="mac" label="Mac" />
            </SegmentedControl>
          </div>
        )}
        <VolumeButton />
        {isNativeApp && (
          <IconButton
            label={powerLabel}
            tooltip={powerLabel}
            icon={<Icon name="power" size={16} />}
            variant="ghost"
            isDisabled={!canPower}
            onClick={pressPower}
            xstyle={isOn ? [styles.close, styles.powerOn] : styles.close}
          />
        )}
        {menu.length > 0 && (
          <Menu items={menu} alignment="end" menuWidth={190} renderTrigger={p => (
            <IconButton {...p} label={t('컴퓨터 메뉴')} tooltip={t('컴퓨터 메뉴')} icon={<Icon name="more" size={16} />} variant="ghost" xstyle={styles.close} />
          )} />
        )}
        {(screenOn || user) && <div {...stylex.props(styles.take)}>
          <Button label={t(user ? '돌려주기' : '넘겨받기')} variant="secondary" size="sm" onClick={() => void takeOver(!user)} />
        </div>}
        <IconButton label={t('닫기')} tooltip={t('닫기')} icon={<Icon name="icon_x" />} variant="ghost" xstyle={styles.close} onClick={() => void showComputer(false)} />
      </div>
      <div {...stylex.props(styles.wrap, user && styles.mine)}>
        {macOff && !macBusy && <MacOff />}
        {(linuxOff || macBusy) && <PowerState target={os} />}
        {/* Both screens stay connected once opened; switching only shows the other one (no reconnect each time). */}
        {started && linuxView && (
          <iframe key={`linux-${linuxGen}`} id={os === 'linux' ? 'rise-vm-frame' : undefined} src={linuxView} title="Linux" {...stylex.props(styles.frame, (os !== 'linux' || linuxOff) && styles.away)} />
        )}
        {started && macView && (
          <iframe key={`mac-${macGen}`} id={os === 'mac' ? 'rise-vm-frame' : undefined} src={macView} title="Mac" {...stylex.props(styles.frame, (os !== 'mac' || macOff || macBusy) && styles.away)} />
        )}
        <div {...stylex.props(styles.shield, user && styles.shieldOff)} />
      </div>
    </div>
  );
}
