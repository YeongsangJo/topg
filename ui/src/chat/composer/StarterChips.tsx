// Suggestions above the message box of an empty chat (Antigravity: rows with an icon, left-aligned at the box width).
// Was the classic chip row (L674-678). The text sent follows the screen language (an English screen sends English).
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '../../components/Icon';
import { sendText } from '../../state/chats';
import { pick } from '../../i18n';

const ROWS: Array<[icon: string, ko: string, en: string]> = [
  ['brief', '오늘 브리핑해 줘', 'Give me my briefing for today'],
  ['folder', '바탕화면에 뭐 있어?', "What's on my Desktop?"],
  ['sun', '오늘 날씨 어때?', "How's the weather today?"],
];

const styles = stylex.create({
  rows: {
    width: '100%',
    maxWidth: 768,
    marginInline: 'auto',
    marginBottom: 10,
    paddingInline: 4,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    boxSizing: 'border-box',
  },
  row: {
    height: 32,
    maxWidth: '100%',
    borderRadius: 8,
    borderWidth: 0,
    backgroundColor: 'transparent',
    paddingInline: 0,
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  inner: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    height: '100%',
    paddingInline: 8,
    minWidth: 0,
    fontSize: 14,
    color: 'var(--color-text-primary)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  icon: { display: 'flex', color: 'var(--color-text-secondary)', flex: 'none' },
});

export function StarterChips() {
  return (
    <div {...stylex.props(styles.rows)}>
      {ROWS.map(([icon, ko, en]) => (
        <Button key={en} label={pick(ko, en)} variant="ghost" size="sm" onClick={() => void sendText(pick(ko, en))} xstyle={styles.row}>
          <span {...stylex.props(styles.inner)}>
            <span {...stylex.props(styles.icon)}><Icon name={icon} size={16} /></span>
            {pick(ko, en)}
          </span>
        </Button>
      ))}
    </div>
  );
}
