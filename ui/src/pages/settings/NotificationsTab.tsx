// Settings > Notifications, as in Codex (settings.nav.notifications): when a finished answer notifies you, and whether
// approval requests do. Saved at once. Native apps show system notifications; the web uses the browser's permission.
import { Switch } from '@astryxdesign/core/Switch';
import { Selector } from '@astryxdesign/core/Selector';
import { t } from '../../i18n';
import { patchSettings } from '../../api/endpoints';
import { refreshSettings } from '../../state/resources';
import { settings } from '../../state/settings';
import { showToast } from '../../components/Toast';
import { Card, Row, SettingsTitle } from './shared';
import { fieldStyles } from '../plugins/fields';

const save = (body: Record<string, unknown>) =>
  void patchSettings(body).then(() => refreshSettings()).catch(() => showToast(t('저장 실패')));

export function NotificationsTab() {
  const mode = settings.useStore(x => x.data?.notify ?? 'unfocused');
  const approvals = settings.useStore(x => x.data?.notifyApprovals !== false);
  return (
    <div>
      <SettingsTitle>Notifications</SettingsTitle>
      <Card>
        <Row label="작업 완료 알림">
          <Selector label={t('작업 완료 알림')} isLabelHidden size="sm" value={mode}
            options={[{ value: 'unfocused', label: t('창이 보이지 않을 때') }, { value: 'always', label: t('항상') }, { value: 'never', label: t('끔') }]}
            onChange={v => save({ notify: v })} controlXstyle={fieldStyles.select} />
        </Row>
        <Row label="권한 요청 알림">
          <Switch label={t('권한 요청 알림')} isLabelHidden value={approvals} onChange={on => save({ notifyApprovals: on })} />
        </Row>
      </Card>
    </div>
  );
}
