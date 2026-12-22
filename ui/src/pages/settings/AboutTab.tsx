// Settings > About (classic About tab, index.html L1953 and L2039-2041). Rows are read from GET /api/info when the tab opens.
import { useEffect, useState } from 'react';
import { t, pick, pickf } from '../../i18n';
import { getInfo } from '../../api/endpoints';
import { BRAND, isWinApp, isNativeApp } from '../../config';
import { Card, Row, SettingsTitle } from './shared';
import { UpdateCard } from './UpdateCard';

// A folder path has no spaces: without this it ran over the label.
const path = { overflowWrap: 'anywhere', textAlign: 'end', minWidth: 0 } as const;

interface Info { model: string; effort: string; vault: string; data: string }

export function AboutTab() {
  const [info, setInfo] = useState<Info | null>(null);

  useEffect(() => {
    let alive = true;
    getInfo().then(i => { if (alive) setInfo({ model: i.model, effort: i.effort, vault: i.vault, data: i.data }); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const screen = isWinApp ? pickf('{brand} Windows 앱', '{brand} Windows app', { brand: BRAND })
    : isNativeApp ? pickf('{brand} Mac 앱', '{brand} Mac app', { brand: BRAND }) : t('브라우저');

  return (
    <div>
      <SettingsTitle>About</SettingsTitle>
      <UpdateCard />
      <Card>
        {info ? (
          <>
            <Row label="두뇌"><small>{`${info.model} · ${pick('생각 깊이', 'Effort')} ${info.effort}`}</small></Row>
            <Row label="기억"><small style={path}>{info.vault}</small></Row>
            <Row label="대화 기록"><small style={path}>{info.data}</small></Row>
            <Row label="화면"><small>{screen}</small></Row>
          </>
        ) : (
          <Row label="불러오는 중…" />
        )}
      </Card>
    </div>
  );
}
