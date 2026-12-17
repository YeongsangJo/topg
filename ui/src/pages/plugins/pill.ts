// Buttons of the Plugins, Settings, Tasks, Projects and Archive screens (Antigravity look): rounded pills, the system font
// at 13 px, sentence case. Primary is the solid accent; secondary is a soft fill. Not used by onboarding.
// Astryx's stock Button is 28px, 10px corners and system 14px; these overrides are passed as the Button's xstyle.
import * as stylex from '@stylexjs/stylex';

// System font on both builds: San Francisco and Apple SD Gothic Neo on Mac, Segoe UI and Malgun Gothic on Windows.
export const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

// Astryx's button CSS sets font-family: inherit in the same layer as these, and it wins for the family
// (font size, weight and radius do follow xstyle). The family is therefore passed as an inline style.
export const pillFont = { fontFamily: sans } as const;

const base = {
  paddingBlock: 0,
  borderRadius: 999,
  borderWidth: 0,
  fontFamily: sans,
  fontWeight: 500,
  letterSpacing: 'normal',
  textTransform: 'none',
  lineHeight: 1,
  whiteSpace: 'nowrap',
} as const;

export const pillStyles = stylex.create({
  enLetter: {},
  primary: { ...base, height: 30, paddingInline: 14, fontSize: 13, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' },
  secondary: {
    ...base, height: 30, paddingInline: 14, fontSize: 13,
    backgroundColor: 'var(--rise-selected)', color: 'var(--color-text-primary)',
    ':hover': { backgroundColor: 'var(--color-border-emphasized)' },
  },
});

// Buttons inside settings rows: 28 px, 13 px.
export const rowPillStyles = stylex.create({
  enLetter: {},
  secondary: {
    ...base, height: 28, paddingInline: 12, fontSize: 13, borderRadius: 8,
    backgroundColor: 'var(--rise-selected)', color: 'var(--color-text-primary)',
    ':hover': { backgroundColor: 'var(--color-border-emphasized)' },
  },
  primary: { ...base, height: 28, paddingInline: 12, fontSize: 13, borderRadius: 8, backgroundColor: 'var(--color-accent)', color: 'var(--color-on-accent)' },
  danger: { ...base, height: 28, paddingInline: 12, fontSize: 13, borderRadius: 8, backgroundColor: 'var(--rise-danger)', color: 'var(--rise-on-danger)' },
});

export const pillXs = { primary: pillStyles.primary, secondary: pillStyles.secondary };
export const rowXs = { primary: rowPillStyles.primary, secondary: rowPillStyles.secondary, danger: rowPillStyles.danger };
