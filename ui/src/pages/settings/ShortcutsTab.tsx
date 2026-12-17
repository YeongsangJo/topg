// Settings > Shortcuts: a read-only list (classic keys tab, index.html L1942-1945). PARITY E30.
import * as stylex from '@stylexjs/stylex';
import { nativeHotkeyLabel } from '../../bridge/native';
import { keyLabel } from '../../config';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Card, Row, SettingsTitle } from './shared';

const styles = stylex.create({
  keys: { display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' },
  or: { color: 'var(--color-text-secondary)', fontSize: 12 },
});

const DEFAULT_HOTKEY = '⌃⌥ Space';   // the Windows shell sends its own label (Voice.Label) through riseHotkey

export function ShortcutsTab() {
  const hotkey = nativeHotkeyLabel() || DEFAULT_HOTKEY;
  const rows: Array<[string, string]> = [
    ['목록 열기·닫기', '⌘ B'],
    ['검색', '⌘ K · ⌘ F'],
    ['새 대화', '⌘ ⇧ O'],
    ['오른쪽 패널 (브라우저·터미널)', '⌘ J'],
    ['이전·다음 대화', '⌥ ⌘ ↑ ↓'],
    ['패널의 이전·다음 탭', '⌃ ⇧ Tab · ⌃ Tab'],
    ['화면 확대·축소·실제 크기', '⌘ = · ⌘ - · ⌘ 0'],
    ['설정', '⌘ ,'],
    ['스킬·명령', '/'],
    ['줄 바꿈', '⇧ ↩'],
    ['음성으로 묻기 (다시 누르면 보내기)', hotkey],
    ['음성 바로 보내기 (듣는 중)', '↩'],
    ['음성 취소 (듣는 중)', 'esc'],
  ];
  return (
    <div>
      <SettingsTitle>Shortcuts</SettingsTitle>
      <Card>
        {rows.map(([label, keys]) => (
          <Row key={label} label={label}>
            <span {...stylex.props(styles.keys)}>
              {keyLabel(keys).split(' · ').map((k, i) => (
                <span key={k} {...stylex.props(styles.keys)}>
                  {i > 0 && <span {...stylex.props(styles.or)}>·</span>}
                  <Kbd keys={k} />
                </span>
              ))}
            </span>
          </Row>
        ))}
      </Card>
    </div>
  );
}
