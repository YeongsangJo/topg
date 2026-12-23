// Settings > Brains (classic drawBrains L1884-1898). Connected brains stay connected; the main brain is chosen among them.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Badge } from '@astryxdesign/core/Badge';
import { t, pickf } from '../../i18n';
import { useBrains, useSettings, refreshBrains, refreshSettings, refreshAfterLogin, recheckGemini } from '../../state/resources';
import { patchSettings } from '../../api/endpoints';
import { logins } from '../../state/brainLogin';
import { showToast } from '../../components/Toast';
import { Card, Row, RowButton, SettingsTitle, styles as shared, errText } from './shared';
import { BrainLogin } from './BrainLogin';
import { OB_BRAINS } from '../onboarding/copy';

// Same order, names and plans as classic OB_BRAINS (index.html L1533).
const BRAINS = OB_BRAINS;

// classic main-brain badge (L1892): 12px, 1px 7px, 9px corners, ink fill
const local = stylex.create({
  tag: { fontSize: 12, paddingBlock: 1, paddingInline: 7, borderRadius: 9, marginLeft: 6, backgroundColor: 'var(--color-text-primary)', color: 'var(--color-background-surface)' },
  buttons: { display: 'flex', gap: 6 },
});

export function BrainsTab() {
  const brains = useBrains();
  const { data: settings } = useSettings();
  const login = logins.useStore(x => x.open);   // kept outside: the box is still there after a visit to another tab
  useEffect(() => { void refreshBrains(); }, []);
  const [busy, setBusy] = useState(false);

  if (!brains.loaded || !settings) return <Spinner label={t('불러오는 중…')} xstyle={shared.state} />;

  const makeMain = async (id: string) => {
    setBusy(true);
    try {
      await patchSettings({ brain: id });
      const name = BRAINS.find(b => b.id === id)?.name ?? id;
      showToast(pickf('주 두뇌를 {name}로 변경됨', 'Main brain: {name}', { name }));
      void refreshSettings();
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <SettingsTitle>Brains</SettingsTitle>
      <Card>
        {BRAINS.map(b => {
          const ok = brains.data.find(x => x.id === b.id)?.loggedIn ?? false;
          const plan = String(brains.data.find(x => x.id === b.id)?.plan ?? '');   // the real plan when the CLI reports it (Codex)
          const PLAN: Record<string, string> = { free: 'Free', plus: 'Plus', pro: 'Pro', prolite: 'Pro Lite', go: 'Go', team: 'Team', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };
          const main = settings.brain === b.id;
          const verify = String(brains.data.find(x => x.id === b.id)?.verify ?? '');   // Google asks to verify the account (Gemini)
          return (
            <Row key={b.id} label={b.name} tag={main ? <Badge variant="neutral" label={t('주 두뇌')} xstyle={local.tag} /> : undefined} small={`${t(verify ? '계정 확인 필요' : ok ? '연결됨' : '연결 안 됨')} · ${ok && plan ? `ChatGPT ${PLAN[plan] ?? plan}` : t(b.plan)}`}>
              <span {...stylex.props(local.buttons)}>
                {verify && <RowButton variant="primary" label={t('계정 확인')} onClick={() => window.open(verify, '_blank')} />}
                {verify && <RowButton variant="secondary" label={t('확인 완료')} onClick={() => void recheckGemini()} />}
                {ok && !verify && !main && <RowButton variant="secondary" label={t('주 두뇌로')} isDisabled={busy} onClick={() => void makeMain(b.id)} />}
                <RowButton variant={ok ? 'secondary' : 'primary'} label={t(ok ? '다시 연결' : '연결')} onClick={() => logins.set({ open: b.id })} />
              </span>
            </Row>
          );
        })}
        {login && (
          <BrainLogin
            key={login}
            brainId={login}
            name={BRAINS.find(b => b.id === login)?.name ?? login}
            onDone={() => { logins.set({ open: null }); void refreshAfterLogin(); }}
          />
        )}
      </Card>
    </div>
  );
}
