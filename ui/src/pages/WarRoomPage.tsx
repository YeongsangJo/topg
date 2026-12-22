// War Room settings dialog (classic warSettings, L1285-1298; header button L629). It is a dialog over the room, not a route.
// Mount <WarRoomSettings /> once in the shell. The header button is registered when this module loads (S2).
import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Modal } from '../components/Modal';
import { pillFont, pillXs } from './plugins/pill';
import { Menu } from '../components/Menu';
import { Icon } from '../components/Icon';
import { chats, chatOf } from '../state/chats';
import { registerHeaderAction } from '../shell/headerActions';
import { t } from '../i18n';
import { warDialog, patchWarRoom, WarMembers, useWarTitle } from '../chat/WarRoom';

const s = stylex.create({
  // Classic `.modal .settings` (L274): 20 px top and bottom, 22 px sides, 14 px between the fields.
  body: { display: 'flex', flexDirection: 'column', gap: 14, paddingBlock: 20, paddingInline: 22, boxSizing: 'border-box' },
  // Classic `.modal .settings label` (L276): 13 px secondary, 6 px above the control.
  label: { display: 'block', fontSize: 13, marginBottom: 6, color: 'var(--color-text-secondary)', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif' },
  // Classic `.modal .settings input` (L277): 1 px line, 10 px radius, 8 px by 10 px, 15 px text, no focus ring. The box is the
  // wrapper: Astryx's reset zeroes an input's border and padding (and gives it font: inherit), so only the text is the input.
  inputWrap: {
    boxSizing: 'border-box',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--color-border)',
    borderRadius: 10,
    paddingBlock: 8,
    paddingInline: 10,
    fontSize: 15,
    lineHeight: 1.7,   // classic body line height, inherited by the input
    fontFamily: '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif',
  },
  // Classic `.perm` (L269): plain 13 px text button, no border.
  perm: {
    marginInlineStart: -22,   // the button's and the text's own padding: the icon lines up with the fields above
    height: 30,
    borderWidth: 0,
    borderRadius: 8,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    whiteSpace: 'nowrap',
    ':hover': { backgroundColor: 'var(--color-background-muted)' },
  },
  // The text of a button sits in a span: Astryx's reset gives buttons font, colour and padding (inherit, inherit, 0)
  // above StyleX, so the button's own styles for those do not show.
  permText: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    paddingInline: 10,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif',
    fontSize: 13,
    fontWeight: 400,
    color: 'var(--color-text-secondary)',
  },
  permFull: { color: 'var(--color-text-primary)' },
  // Classic `.modal .row` (L279): the done button sits right.
  foot: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
});

// Settings dialog for the open War Room: name, members (same chips as under the input), permission.
export function WarRoomSettings() {
  const open = warDialog.useStore(x => x.open);
  const id = chats.useStore(x => x.current);
  const kind = chats.useStore(x => chatOf(x, x.current).kind);
  const messages = chats.useStore(x => chatOf(x, x.current).messages.length);
  const full = chats.useStore(x => chatOf(x, x.current).full);
  const title = useWarTitle(id);
  const [name, setName] = useState(title);
  useEffect(() => { if (open) setName(title); }, [open, title]);
  if (!open || kind !== 'war') return null;

  const close = () => {
    const next = name.trim();
    warDialog.set({ open: false });
    if (next && messages && next !== title) void patchWarRoom({ title: next });
  };

  return (
    <Modal isOpen onClose={close} title="War Room 설정" width={560}>
      <div {...stylex.props(s.body)}>
        <div>
          <span {...stylex.props(s.label)}>{t('이름')}</span>
          <TextInput label={t('이름')} isLabelHidden value={name} onChange={v => setName(v)} width="100%" controlXstyle={s.inputWrap} />
        </div>
        <div>
          <span {...stylex.props(s.label)}>{t('멤버')}</span>
          <WarMembers />
        </div>
        <div>
          <span {...stylex.props(s.label)}>{t('권한')}</span>
          <Menu
            items={[
              { label: t('기본'), onSelect: () => void patchWarRoom({ full: false }) },
              { label: t('전체 허용'), onSelect: () => void patchWarRoom({ full: true }) },
            ]}
            renderTrigger={p => (
              <Button {...p} variant="ghost" size="sm" label={full ? t('전체 허용') : t('기본')} xstyle={s.perm}>
                <span {...stylex.props(s.permText, full && s.permFull)}>
                  <Icon name={full ? 'bolt' : 'shield'} size={15} />
                  <span>{full ? t('전체 허용') : t('기본')}</span>
                  <span aria-hidden="true">▾</span>
                </span>
              </Button>
            )}
          />
        </div>
        <div {...stylex.props(s.foot)}>
          <Button variant="primary" size="sm" label={t('완료')} xstyle={pillXs.primary} style={pillFont} onClick={close} />
        </div>
      </div>
    </Modal>
  );
}

// Header button: visible in a War Room only, opens the dialog (classic L1285 and the warSettings hidden toggle, L1021).
let lastVisible: boolean | undefined;
function syncHeader(): void {
  const st = chats.get();
  const visible = chatOf(st, st.current).kind === 'war';
  if (visible === lastVisible) return;
  lastVisible = visible;
  registerHeaderAction('warSettings', { visible, run: () => warDialog.set({ open: true }) });
}
chats.subscribe(syncHeader);
syncHeader();
