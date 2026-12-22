// The / and @ list above the input (B11-B18). Rows are picked on mousedown so the textarea keeps focus.
// Port of classic updateSlash and optHtml (L2322-2355).
import * as stylex from '@stylexjs/stylex';
import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
import { ServiceLogo } from '../../components/ServiceLogo';
import { t } from '../../i18n';
import { LOGO_IDS, type MentionRow } from './plugins';
import type { SlashGroup, SlashRow } from './slash';
import { styles } from './styles';

export function PluginIcon({ plugin }: { plugin: MentionRow }) {
  const logo = plugin.logo || LOGO_IDS.includes(plugin.id);
  return (
    <span {...stylex.props(styles.plIcon)}>
      {logo ? <ServiceLogo id={plugin.id} size={18} /> : <Icon name="plug" />}
    </span>
  );
}

// below: on an empty chat the input sits mid-page, so the list opens under it (more room, the greeting stays visible).
export function SlashMenu({ groups, sel, onPick, below }: { groups: SlashGroup[]; sel: number; onPick: (row: SlashRow) => void; below?: boolean }) {
  const selRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => { selRef.current?.scrollIntoView({ block: 'nearest' }); }, [sel, groups]);
  let index = -1;
  return (
    <div role="listbox" {...stylex.props(styles.slash, below && styles.slashBelow)}>
      {groups.map(g => (
        <div key={g.title}>
          <div {...stylex.props(styles.slashHead)}>{t(g.title)}</div>
          {g.rows.map(row => {
            index += 1;
            const on = index === sel;
            const body = row.kind === 'plugin' && row.plugin ? (
              <>
                <PluginIcon plugin={row.plugin} />
                <b {...stylex.props(styles.optName, styles.optNamePlugin)}>{row.name}</b>
                <span {...stylex.props(styles.optLabel)}>{row.connected ? row.label : t('연결 필요')}</span>
              </>
            ) : (
              <>
                <b {...stylex.props(styles.optName, row.kind === 'skill' && styles.optSkill)}>{row.name}</b>
                <span {...stylex.props(styles.optLabel)}>{row.kind === 'command' ? t(row.label) : row.label}</span>
              </>
            );
            return (
              <button
                key={row.key}
                type="button"
                role="option"
                aria-selected={on}
                ref={on ? selRef : undefined}
                {...stylex.props(styles.opt, on && styles.optSel)}
                onMouseDown={e => { e.preventDefault(); onPick(row); }}
              >
                <span {...stylex.props(styles.optInner, row.kind === 'plugin' && styles.optInnerPlugin)}>{body}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
