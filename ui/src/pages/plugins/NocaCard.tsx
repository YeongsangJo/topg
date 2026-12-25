// NOCA's row on the Plugins page and its body in the in-chat connect card. Not a sign-in but something installed on this
// Mac, so it has its own states (brain/topg/noca view()). Each state shows only the buttons that make sense in it:
//   off: Turn on (asks with the size) · partial: Continue, Delete · failed: Try again, Delete · installing: progress, Cancel
//   locked (macOS has not allowed it yet): both permissions, each with Allowed or its Allow button, and Check again, Delete.
//   Switching one on shows at once; the card then looks again by itself · asleep: Turn on, Delete (not in the Mac app)
//   stopping / removing: words only · on: Turn off · working / asking, and starting for a job: Stop · failed while deleting: Delete
// In the Mac app the work starts at the button beside the profile (shell/NocaButton): there it turns on by itself, so asleep and on
// only say where the button is, and Turn off and Delete are in the ⋯ menu.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { ServiceLogo } from '../../components/ServiceLogo';
import { Menu } from '../../components/Menu';
import { Icon } from '../../components/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { pick, pickf, t } from '../../i18n';
import type { NocaInfo } from '../../api/types';
import { installNoca, nocaAct, removeNoca, useNoca } from '../../state/addons';
import { nativeNocaPerm } from '../../bridge/native';
import { useShellEvent } from '../../bridge/useShellEvent';
import { isNativeApp, isWinApp } from '../../config';
import { pillFont, pillXs } from './pill';

const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
const s = stylex.create({
  card: { borderWidth: 0, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 12, padding: '10px 10px', minWidth: 0, boxSizing: 'border-box' },
  wide: { gridColumn: '1 / -1', borderWidth: 1, padding: '9px 9px', backgroundColor: 'var(--color-background-card)' },
  top: { display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 },
  logo: { width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' },
  meta: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.35 },
  name: { fontFamily: sans, fontSize: 14, fontWeight: 500, color: 'var(--color-text-primary)' },
  desc: { fontSize: 12, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  bad: { color: 'var(--color-error)' },
  right: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' },
  bar: { marginTop: 10, marginLeft: 44 },
  chatBar: { marginTop: 10 },
  row: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  note: { marginTop: 8, fontSize: 12, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  more: { width: 30, height: 30, flex: 'none' },
  perms: { display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12, marginLeft: 44 },
  permsChat: { marginTop: 10, marginLeft: 0 },
  perm: { display: 'flex', alignItems: 'center', gap: 12, minHeight: 32, minWidth: 0 },
  mark: { width: 18, height: 18, borderRadius: '50%', flex: 'none', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, lineHeight: 1, borderWidth: 1.5, borderStyle: 'solid', borderColor: 'var(--color-border)', color: 'transparent' },
  markOn: { borderColor: 'var(--color-success)', color: 'var(--color-success)' },
  allowed: { fontSize: 13, color: 'var(--color-success)', whiteSpace: 'nowrap' },
  hint: { fontSize: 12, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
});

const STEP: Record<string, [string, string]> = {
  tools: ['프로그램 받는 중', 'Downloading the programs'], engine: ['엔진 켜는 중', 'Starting the engine'],
  controls: ['화면 조작 준비 중', 'Setting up screen control'], agent: ['에이전트 준비 중', 'Setting up the agent'], check: ['확인하는 중', 'Checking'],
};
const PERM: Record<string, [string, string]> = { screen: ['화면 기록', 'Screen Recording'], access: ['손쉬운 사용', 'Accessibility'] };
const WHY: Record<string, [string, string]> = { screen: ['화면을 보는 데 필요해요', 'To see the screen'], access: ['마우스와 키보드를 쓰는 데 필요해요', 'To use the mouse and keyboard'] };
type Perm = 'screen' | 'access';
const step = (i: NocaInfo) => (STEP[i.step] ? pick(...STEP[i.step]) : pick('준비 중', 'Getting ready'));

function line(i: NocaInfo, desc: string): string {
  switch (i.state) {
    case 'partial': return pick('설치가 끝나지 않았어요', 'The setup did not finish');
    case 'failed': return `${i.step === 'remove' ? pick('다 지우지 못했어요', 'Could not delete everything') : pick('설치하지 못했어요', 'Could not set up')}: ${i.error}`;
    case 'installing': return `${step(i)} · ${i.pct}%`;
    case 'locked': return i.error ? `${pick('확인하지 못했어요', 'Could not check')}: ${i.error}` : i.step === 'check' ? step(i) : pick('시스템 설정에서 TOP G를 켜 주세요', 'Turn on TOP G in System Settings');
    case 'asleep': case 'on': if (BUTTON && !i.error) return pick('설치됨 · 왼쪽 아래 이름 옆의 NOCA 단추로 써요', 'Installed · use the NOCA button next to your name');
      if (i.state === 'on') return pick('켜져 있음 · 안 쓰면 10분 뒤 꺼져요', 'On · turns off after 10 minutes without use');
      return i.error ? `${pick('켜지 못했어요', 'Could not turn on')}: ${i.error}` : pick('꺼져 있음 · 일을 맡기면 저절로 켜져요', 'Off · turns on when you give it a job');
    case 'starting': return `${pick('켜는 중', 'Turning on')} · ${step(i)}`;
    case 'working': return pick('이 Mac에서 일하는 중', 'Working on this Mac');
    case 'asking': return pick('답을 기다리는 중', 'Waiting for your answer');
    case 'stopping': return pick('끄는 중', 'Turning off');
    case 'removing': return pick('삭제하는 중', 'Deleting');
    default: return desc;
  }
}

const Pill = ({ label, main, onClick }: { label: string; main?: boolean; onClick: () => void }) => (
  <Button label={label} variant={main ? 'primary' : 'secondary'} size="sm" xstyle={main ? pillXs.primary : pillXs.secondary} style={pillFont} onClick={onClick} />
);

const ON = () => pick('켜기', 'Turn on');
const BUTTON = isNativeApp && !isWinApp;   // the button beside the profile is there
function Actions({ i, chat }: { i: NocaInfo; chat?: boolean }) {
  switch (i.state) {
    case 'off': return <Pill label={ON()} main={chat} onClick={() => void installNoca()} />;
    case 'partial': return <><Pill label={pick('이어서 설치', 'Continue')} main={chat} onClick={() => void nocaAct('install')} /><Pill label={t('삭제')} onClick={() => void removeNoca()} /></>;
    case 'failed': return i.step === 'remove' ? <Pill label={t('삭제')} onClick={() => void removeNoca()} /> : <><Pill label={t('다시 시도')} main={chat} onClick={() => void nocaAct('install')} /><Pill label={t('삭제')} onClick={() => void removeNoca()} /></>;
    case 'installing': return <Pill label={t('취소')} onClick={() => void nocaAct('cancel')} />;
    case 'locked': return <>{i.step !== 'check' && <Pill label={pick('다시 확인', 'Check again')} onClick={() => void nocaAct('check')} />}{!chat && <More />}</>;
    case 'asleep': return <>{!BUTTON && <Pill label={ON()} onClick={() => void nocaAct('start')} />}{!chat && <More />}</>;
    case 'on': return BUTTON ? !chat && <More off /> : <Pill label={pick('끄기', 'Turn off')} onClick={() => void nocaAct('stop')} />;
    case 'starting': return i.job ? <Pill label={pick('멈추기', 'Stop')} onClick={() => void nocaAct('halt')} /> : null;
    case 'working': case 'asking': return <Pill label={pick('멈추기', 'Stop')} onClick={() => void nocaAct('halt')} />;
    default: return null;
  }
}

// The two macOS permissions side by side. The Mac app says each second which are on (macOS tells nobody when one is switched),
// so a row turns to Allowed the moment it is. The brain then looks for itself, because NOCA's own programs have to have it.
let looked = 0;
function Perms({ i, chat }: { i: NocaInfo; chat?: boolean }) {
  const [on, setOn] = useState<Partial<Record<Perm, boolean>>>({});
  useShellEvent('riseNocaPerm', setOn);
  const has = (n: Perm) => !i.need.includes(n) || !!on[n];
  const news = i.need.filter(n => on[n]).join();   // on now, and the brain does not know yet
  useEffect(() => {
    if (!isNativeApp) return;
    nativeNocaPerm('status');
    const h = setInterval(() => nativeNocaPerm('status'), 1000);
    // Coming back from System Settings: macOS may tell a running app about Screen Recording only after it is opened again.
    const back = () => { if (Date.now() - looked > 10000) { looked = Date.now(); void nocaAct('check'); } };
    window.addEventListener('focus', back);
    return () => { clearInterval(h); window.removeEventListener('focus', back); };
  }, []);
  useEffect(() => { if (news) { looked = Date.now(); void nocaAct('check'); } }, [news]);
  return (
    <div {...stylex.props(s.perms, chat && s.permsChat)} data-perms>
      {(['screen', 'access'] as Perm[]).map(n => (
        <div key={n} {...stylex.props(s.perm)} data-perm={n} data-on={has(n)}>
          <span {...stylex.props(s.mark, has(n) && s.markOn)} aria-hidden="true">✓</span>
          <div {...stylex.props(s.meta)}>
            <span {...stylex.props(s.name)}>{pick(...PERM[n])}</span>
            <span {...stylex.props(s.desc)}>{pick(...WHY[n])}</span>
          </div>
          {has(n) ? <span {...stylex.props(s.allowed)}>{t('허용됨')}</span>
            : isNativeApp && <Button label={t('허용')} aria-label={pickf('{name} 허용', 'Allow {name}', { name: pick(...PERM[n]) })} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} onClick={() => nativeNocaPerm(n)} />}
        </div>
      ))}
      <span {...stylex.props(s.hint)}>{pick('켰는데도 그대로면 TOP G를 껐다 켜 주세요', 'If one stays off after you switch it on, quit TOP G and open it again')}</span>
    </div>
  );
}

function More({ off }: { off?: boolean }) {
  return (
    <Menu items={[...(off ? [{ label: pick('지금 끄기', 'Turn off now'), onSelect: () => void nocaAct('stop') }] : []), { label: '삭제', danger: true, onSelect: () => void removeNoca() }]} alignment="end" menuWidth={150} renderTrigger={p => (
      <IconButton {...p} label={pick('NOCA 메뉴', 'NOCA menu')} icon={<Icon name="more" size={16} />} variant="ghost" xstyle={s.more} />
    )} />
  );
}

export function NocaCard({ desc }: { desc: string }) {
  const i = useNoca();
  if (!i) return null;
  const busy = i.state === 'installing';
  const bad = i.state === 'failed' || (i.state === 'asleep' && !!i.error);
  return (
    <Card variant="transparent" padding={0} xstyle={[s.card, (busy || bad || i.state === 'partial' || i.state === 'locked') && s.wide]} data-plugin="noca" data-state={i.state}>
      <div {...stylex.props(s.top)}>
        <span {...stylex.props(s.logo)}><ServiceLogo id="noca" size={26} /></span>
        <div {...stylex.props(s.meta)}>
          <span {...stylex.props(s.name)}>NOCA</span>
          <span {...stylex.props(s.desc, bad && s.bad)}>{!i.claude && i.state === 'off' ? pick('Claude 연결이 필요해요 (설정 › 두뇌)', 'Needs Claude connected (Settings › Brains)') : line(i, t(desc))}</span>
        </div>
        <div {...stylex.props(s.right)}>{(i.claude || i.state !== 'off') && <Actions i={i} />}</div>
      </div>
      {busy && <div {...stylex.props(s.bar)}><ProgressBar label={line(i, '')} isLabelHidden value={i.pct} /></div>}
      {i.state === 'locked' && <Perms i={i} />}
    </Card>
  );
}

// The part under the title of the connect card in a chat. The assistant waits until NOCA is installed, then goes on.
export function NocaConnect({ live, onSkip }: { live: boolean; onSkip: () => void }) {
  const i = useNoca();
  if (!i) return null;
  const busy = i.state === 'installing';
  return (
    <>
      {i.state === 'locked' && <Perms i={i} chat />}
      {busy && <div {...stylex.props(s.chatBar)}><ProgressBar label={line(i, '')} isLabelHidden value={i.pct} /></div>}
      <div {...stylex.props(s.row)}>
        {i.claude && <Actions i={i} chat />}
        {live && !busy && <Pill label={t('나중에')} onClick={onSkip} />}
      </div>
      <div {...stylex.props(s.note, i.state === 'failed' && s.bad)}>
        {!i.claude ? pick('Claude 연결이 필요해요 (설정 › 두뇌)', 'Needs Claude connected (Settings › Brains)')
          : i.state === 'off' ? pickf('약 {n}GB를 받아요. 끝나면 이어서 진행해요.', 'Downloads about {n} GB. The work goes on when it is done.', { n: Math.round(i.download / 1e9) })
            : `${line(i, '')}${busy ? ` · ${pick('끝나면 이어서 진행해요', 'the work goes on when it is done')}` : ''}`}
      </div>
    </>
  );
}
