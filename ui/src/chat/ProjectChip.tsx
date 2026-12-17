// The project a chat belongs to, shown above the composer. Click opens the project page.
import * as stylex from '@stylexjs/stylex';
import { chats, chatOf } from '../state/chats';
import { navigate } from '../state/route';
import { t } from '../i18n';
import { Button } from '@astryxdesign/core/Button';

const s = stylex.create({
  chip: {
    alignSelf: 'center',
    maxWidth: '100%',
    marginBottom: 6,
    paddingBlock: 4,
    paddingInline: 10,
    borderWidth: 0,
    borderRadius: 999,
    backgroundColor: 'var(--color-background-muted)',
    color: 'var(--color-text-secondary)',
    fontSize: 13,
    cursor: 'pointer',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    ':hover': { color: 'var(--color-text-primary)' },
  },
});

export function ProjectChip() {
  const pid = chats.useStore(s => chatOf(s, s.current).project);
  const name = chats.useStore(s => chatOf(s, s.current).projectName);
  if (!pid) return null;
  return (
    <Button label={name || t('프로젝트')} variant="ghost" size="sm" onClick={() => navigate(`projects/${pid}`)} xstyle={s.chip} />
  );
}
