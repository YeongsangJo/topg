// Settings > Voice (classic markup L1936-1941, save L2009, voiceReply L2258). The hotkey and the spoken-reply switch
// exist only in the native apps; on the web they show "Mac 앱에서만" (PARITY E28, E29).
import { useState } from 'react';
import { Switch } from '@astryxdesign/core/Switch';
import { Selector } from '@astryxdesign/core/Selector';
import { t } from '../../i18n';
import { isNativeApp } from '../../config';
import { useShellEvent } from '../../bridge/useShellEvent';
import { nativeHotkeys, nativeHotkeyLabel, nativeSetHotkey } from '../../bridge/native';
import { showToast } from '../../components/Toast';
import { Card, Row, SaveButton, SettingsTitle, errText } from './shared';
import { fieldStyles } from '../plugins/fields';
import { TalkCard } from './TalkCard';

// Same default list as the classic page (index.html L1880).
const DEFAULT_HOTKEYS = ['⌃⌥ Space', '⇧⌥ Space', '⌥ R', '⌥ Space'];

function readReply(): boolean {
  try { return localStorage.getItem('rise-voice-reply') === '1'; } catch { return false; }
}

export function VoiceTab() {
  const list = nativeHotkeys().length ? nativeHotkeys() : DEFAULT_HOTKEYS;
  const [start] = useState(() => nativeHotkeyLabel() || list[0]);
  const [hk, setHk] = useState(start);
  const [reply, setReply] = useState(readReply());

  // The native menu may change the hotkey while this page is open.
  useShellEvent('riseHotkeyChanged', label => setHk(label));

  const onSave = async () => {
    try {
      if (isNativeApp && hk !== start) {
        const index = Math.max(0, list.indexOf(hk));
        nativeSetHotkey(index);
      }
      if (isNativeApp) {
        try { localStorage.setItem('rise-voice-reply', reply ? '1' : '0'); } catch { /* no storage */ }
      }
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
      throw e;
    }
  };

  return (
    <div>
      <SettingsTitle>Voice</SettingsTitle>
      <Card>
        <Row label="음성 단축키">
          {isNativeApp ? (
            <Selector label={t('음성 단축키')} isLabelHidden size="sm" value={hk} options={list.map(h => ({ value: h, label: h }))} onChange={setHk} controlXstyle={fieldStyles.select} />
          ) : (
            <small>{t('Mac 앱에서만')}</small>
          )}
        </Row>
        <Row label="소리로 답하기">
          {isNativeApp ? (
            <Switch label={t('소리로 답하기')} isLabelHidden value={reply} onChange={setReply} />
          ) : (
            <small>{t('Mac 앱에서만')}</small>
          )}
        </Row>
      </Card>
      <SaveButton onSave={onSave} />
      <TalkCard />
    </div>
  );
}
