// Settings > About: is TOP G up to date, and one button to update it.
// States: checking · newest · a new version (update) · answering (ask first) · downloading with progress · unpacking ·
// restarting · failed (try again) · an app that cannot replace itself (open the download page).
// Under it, the three companies' programs: they update by themselves; the row says which version runs.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { update, refreshUpdate, working } from '../../state/update';
import { updateAct, type CliState, type UpdateInfo } from '../../api/endpoints';
import { confirmAction } from '../../components/Confirm';
import { showToast } from '../../components/Toast';
import { BRAND } from '../../config';
import { pick, pickf, t } from '../../i18n';
import { Card, Row, RowButton, errText } from './shared';

const s = stylex.create({
  bar: { width: '100%', paddingInline: 14, paddingBottom: 14, boxSizing: 'border-box' },
  notes: { marginInline: 14, marginBottom: 14, padding: 12, borderRadius: 8, maxHeight: 180, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.6, color: 'var(--color-text-secondary)', backgroundColor: 'var(--rise-bubble)' },
});

const MB = (n: number) => Math.round(n / 1e6);
const CLIS: Array<[string, string]> = [['claude', 'Claude Code'], ['gpt', 'Codex'], ['gemini', 'Antigravity']];

function line(i: UpdateInfo): string {
  switch (i.state) {
    case 'checking': return pick('새 버전을 확인하는 중…', 'Looking for a new version…');
    case 'latest': return pick('최신 버전이에요', 'This is the newest version');
    case 'available': return pickf('새 버전 {v}이 나왔어요', 'Version {v} is out', { v: i.latest });
    case 'downloading': return pickf('{v} 받는 중 · {done} / {total} MB', 'Downloading {v} · {done} / {total} MB', { v: i.latest, done: MB(i.done), total: MB(i.size) });
    case 'unpacking': return pick('받은 파일을 확인하는 중…', 'Checking the download…');
    case 'installing': return pickf('바꾸는 중이에요. {brand}가 곧 닫혔다가 다시 열려요', 'Installing. {brand} will close and open again', { brand: BRAND });
    case 'error': return pickf('업데이트하지 못했어요: {why}', 'Could not update: {why}', { why: i.error });
    default: return '';
  }
}

function cliLine(c: CliState): string {
  if (c.state === 'checking') return pick('새 버전을 확인하는 중…', 'Looking for a new version…');
  if (c.state === 'waiting') return pickf('{v} · 답이 끝나면 바꿔요', '{v} · switches when answers end', { v: c.new });
  if (c.error) return pickf('{v} · 업데이트 실패, 쓰던 버전을 그대로 써요', '{v} · update failed, keeping this version', { v: c.version || '–' });
  return c.version ? pickf('{v} · 자동 업데이트', '{v} · updates itself', { v: c.version }) : '–';
}

export function UpdateCard() {
  const i = update.useStore(x => x.info);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void refreshUpdate(); }, []);
  const running = working(i) || (!!i && Object.values(i.clis).some(c => c.state === 'checking'));
  useEffect(() => {   // follow a download or a check that runs now; nothing is asked when it is quiet
    if (!running) return;
    const h = setInterval(() => void refreshUpdate(), 800);
    return () => clearInterval(h);
  }, [running]);
  if (!i) return null;
  const act = async (a: 'check' | 'install') => {
    setBusy(true);
    try { update.set({ info: await updateAct(a) }); } catch (e) { showToast(errText(e)); } finally { setBusy(false); }
  };
  const install = async () => {
    const ok = await confirmAction({
      title: '지금 업데이트할까요?', ok: '업데이트', calm: !i.running,
      text: i.running
        ? pickf('답하는 중인 대화 {n}개가 멈춰요. {mb} MB를 받은 뒤 앱이 닫혔다가 다시 열려요.', '{n} running answers will stop. After a {mb} MB download the app closes and opens again.', { n: i.running, mb: MB(i.size) })
        : pickf('{mb} MB를 받은 뒤 앱이 닫혔다가 다시 열려요. 대화와 로그인은 그대로예요.', 'After a {mb} MB download the app closes and opens again. Chats and sign-ins stay.', { mb: MB(i.size) }),
    });
    if (ok) await act('install');
  };
  const newer = !!i.latest && i.latest !== i.version;
  return (
    <>
      <Card>
        <Row label={`${BRAND} ${i.version}`} small={line(i) || undefined}>
          {i.state === 'available' && i.canInstall && <RowButton variant="primary" label={pickf('{v}로 업데이트', 'Update to {v}', { v: i.latest })} isDisabled={busy} onClick={() => void install()} />}
          {i.state === 'available' && !i.canInstall && <RowButton variant="primary" label={pick('받는 곳 열기', 'Open the download page')} onClick={() => window.open(i.page, '_blank')} />}
          {i.state === 'error' && newer && i.canInstall && <RowButton variant="primary" label={t('다시 시도')} isDisabled={busy} onClick={() => void act('install')} />}
          {(i.state === '' || i.state === 'latest' || (i.state === 'error' && !(newer && i.canInstall))) && <RowButton label={pick('업데이트 확인', 'Check for updates')} isDisabled={busy} onClick={() => void act('check')} />}
        </Row>
        {i.state === 'downloading' && <div {...stylex.props(s.bar)}><ProgressBar label={line(i)} isLabelHidden value={i.size ? Math.min(100, i.done / i.size * 100) : 0} /></div>}
        {i.state === 'available' && i.notes && <div {...stylex.props(s.notes)}>{i.notes.split('\n**Updating')[0].replace(/\*\*/g, '').trim()}</div>}
      </Card>
      <Card>
        {CLIS.map(([id, name]) => i.clis[id] && (
          <Row key={id} label={name}><small>{cliLine(i.clis[id])}</small></Row>
        ))}
      </Card>
    </>
  );
}
