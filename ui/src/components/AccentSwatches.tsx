// Seven accent swatches (PARITY F5). Picking one applies it at once (theme/accent.ts).
// Astryx ToggleButtonGroup (single) with one icon-only ToggleButton per colour: the swatch is the icon.
import * as stylex from '@stylexjs/stylex';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { ACCENTS, accent, setAccent } from '../theme/accent';
import { t } from '../i18n';

const styles = stylex.create({
  // classic .hl-pick button (index.html L330-331): 22px squares, 3px corners, a faint inset ring
  swatch: {
    display: 'block',
    width: 22,
    height: 22,
    borderRadius: 3,
    boxShadow: 'inset 0 0 0 1px var(--rise-swatch-ring)',
  },
});

export function AccentSwatches() {
  const value = accent.useStore(s => s.value);
  return (
    <ToggleButtonGroup
      label={t('강조 색')}
      type="single"
      value={value}
      size="sm"
      onChange={v => { if (typeof v === 'string') setAccent(v); }}
    >
      {ACCENTS.map(a => (
        <ToggleButton
          key={a.name}
          label={t(a.name)}
          tooltip={t(a.name)}
          value={a.value}
          size="sm"
          isIconOnly
          icon={<span {...stylex.props(styles.swatch)} style={{ backgroundColor: a.value }} />}
        />
      ))}
    </ToggleButtonGroup>
  );
}
