// Under a coding chat's box, on the right: its folder and how much changed there. Opens the work panel.
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '../components/Icon';
import { chats, chatOf } from '../state/chats';
import { work } from '../state/work';
import { showWork } from '../panels/actions';
import { StatPair } from './ToolRow';
import { t } from '../i18n';

const s = stylex.create({
  btn: { height: 30, borderRadius: 8, minWidth: 0, flex: '0 1 auto', maxWidth: 260, marginInlineStart: 'auto' },
  in: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)' },
  name: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
});

export function WorkChip() {
  const folder = chats.useStore(x => chatOf(x, x.current).folder) ?? '';
  const id = chats.useStore(x => x.current);
  const d = work.useStore(x => (x.id === id ? x.data : null));
  if (!folder) return null;
  const add = d?.changes.reduce((a, f) => a + (f.add ?? 0), 0) ?? 0;
  const del = d?.changes.reduce((a, f) => a + (f.del ?? 0), 0) ?? 0;
  const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
  return (
    <Button label={`${t('작업')} · ${name}`} variant="ghost" size="sm" className="rise-fit" xstyle={s.btn} onClick={() => showWork()}>
      <span {...stylex.props(s.in)}>
        <Icon name="folder" size={14} />
        <span {...stylex.props(s.name)}>{name}{d?.git?.branch ? ` · ${d.git.branch}` : ''}</span>
        {!!d?.changes.length && <StatPair add={add} del={del} />}
      </span>
    </Button>
  );
}
