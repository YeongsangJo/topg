// Classic form fields in settings (index.html L332-333, L483-507, L511): flat grey fields with a 1px line border,
// 3px corners, 14px text. Astryx's stock field has a white fill, a 10px corner and a focus ring. These overrides go
// through TextInput's controlXstyle and Selector's controlXstyle, which set the field box itself.
import * as stylex from '@stylexjs/stylex';

export const fieldStyles = stylex.create({
  // classic .set input: 160px wide (card phone fields 150px, phone number 220px)
  input: {
    width: 160,
    height: 36,
    paddingBlock: 5,
    paddingInline: 8,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
    borderStyle: 'solid',
    borderTopColor: 'var(--color-border)', borderRightColor: 'var(--color-border)',
    borderBottomColor: 'var(--color-border)', borderLeftColor: 'var(--color-border)',
    borderRadius: 3,
    backgroundColor: 'var(--rise-bubble)',
    boxShadow: 'none',
  },
  // classic .page .set .card .ph-in input (150 wide in a card) and .set .ph-in input (220 wide)
  inputWide: {
    width: 150,
    maxWidth: '100%',
    height: 36,
    paddingBlock: 5,
    paddingInline: 8,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
    borderStyle: 'solid',
    borderTopColor: 'var(--color-border)', borderRightColor: 'var(--color-border)',
    borderBottomColor: 'var(--color-border)', borderLeftColor: 'var(--color-border)',
    borderRadius: 3,
    backgroundColor: 'var(--rise-bubble)',
    boxShadow: 'none',
  },
  inputPhone: {
    width: 220,
    height: 36,
    paddingBlock: 5,
    paddingInline: 8,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
    borderStyle: 'solid',
    borderTopColor: 'var(--color-border)', borderRightColor: 'var(--color-border)',
    borderBottomColor: 'var(--color-border)', borderLeftColor: 'var(--color-border)',
    borderRadius: 3,
    backgroundColor: 'var(--rise-bubble)',
    boxShadow: 'none',
  },
  // classic .set select: auto width, same look as the input
  select: {
    height: 31,
    paddingBlock: 5,
    paddingInline: 8,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1,
    borderStyle: 'solid',
    borderTopColor: 'var(--color-border)', borderRightColor: 'var(--color-border)',
    borderBottomColor: 'var(--color-border)', borderLeftColor: 'var(--color-border)',
    borderRadius: 3,
    backgroundColor: 'var(--rise-bubble)',
    boxShadow: 'none',
  },
});
