// A colour setting: quick swatches, a swatch that opens the system colour picker, and a box for the colour code.
// Each applies at once. The code box also works where a system picker does not open.
import { useEffect, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { ToggleButton, ToggleButtonGroup } from '@astryxdesign/core/ToggleButton';
import { TextInput } from '@astryxdesign/core/TextInput';
import { isHex, toHex } from '../theme/color';
import { fieldStyles } from '../pages/plugins/fields';
import { t } from '../i18n';

const styles = stylex.create({
  row: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, minWidth: 0 },
  // classic .hl-pick button (index.html L330-331): 22px squares, 3px corners, a faint inset ring
  swatch: { display: 'block', width: 22, height: 22, borderRadius: 3, boxShadow: 'inset 0 0 0 1px var(--rise-swatch-ring)' },
  own: {
    position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 28, height: 28, borderRadius: 6, cursor: 'pointer',
    ':focus-within': { boxShadow: '0 0 0 2px var(--color-text-primary)' },
  },
  ownOn: { backgroundColor: 'var(--rise-selected)' },
  code: { width: 92, minWidth: 0 },
  input: { position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' },
});

const WHEEL = 'conic-gradient(from 90deg, #f5533d, #f5c400, #1f8a4c, #00a3e0, #8a5cf6, #e0479e, #f5533d)';
const box = { width: 92 } as const;

export function ColorPicker({ label, value, presets, onPick }: {
  label: string; value: string; presets: ReadonlyArray<{ value: string; name: string }>; onPick: (v: string) => void;
}) {
  const own = isHex(value) && !presets.some(p => p.value === value);
  const [code, setCode] = useState(isHex(value) ? value : '');
  useEffect(() => { setCode(c => (toHex(c) === value ? c : isHex(value) ? value : '')); }, [value]);
  const type = (v: string) => {
    setCode(v.slice(0, 7));
    const hex = v.replace('#', '').length === 6 ? toHex(v) : null;   // three digits wait for Enter or leaving the box
    if (hex) onPick(hex);
  };
  const settle = () => { const hex = toHex(code); if (hex) { setCode(hex); onPick(hex); } else setCode(isHex(value) ? value : ''); };
  return (
    <div {...stylex.props(styles.row)}>
      <ToggleButtonGroup label={label} type="single" value={own ? null : value || 'default'} size="sm"
        onChange={v => { if (typeof v === 'string') onPick(v === 'default' ? '' : v); }}>
        {presets.map(p => (
          <ToggleButton key={p.name} label={t(p.name)} tooltip={t(p.name)} value={p.value || 'default'} size="sm" isIconOnly
            icon={<span {...stylex.props(styles.swatch)} style={{ backgroundColor: p.value || 'light-dark(#f0f0f2, #121214)' }} />} />
        ))}
      </ToggleButtonGroup>
      <label {...stylex.props(styles.own, own && styles.ownOn)} title={t('직접 고르기')}>
        <span {...stylex.props(styles.swatch)} style={{ background: own ? value : WHEEL }} />
        <input type="color" aria-label={`${label} · ${t('직접 고르기')}`} value={isHex(value) ? value : '#888888'} {...stylex.props(styles.input)}
          onChange={e => onPick(e.target.value)} />
      </label>
      <div style={box} onBlur={settle} onKeyDown={e => { if (e.key === 'Enter') settle(); }}>
        <TextInput label={`${label} · ${t('색 번호')}`} isLabelHidden size="sm" controlXstyle={[fieldStyles.input, styles.code]} placeholder="#1f8a4c" value={code} onChange={type} />
      </div>
    </div>
  );
}
