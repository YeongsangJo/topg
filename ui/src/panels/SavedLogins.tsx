// 저장된 비밀번호 (the Mac app's in-app browser saves site logins in the macOS Keychain, as Chrome's password manager does).
// The app lists sites and account names only; a password never comes to this page: 복사 has the app put it on the clipboard.
import * as stylex from '@stylexjs/stylex';
import { useEffect, useMemo, useState } from 'react';
import { createStore } from '../state/store';
import { onShell } from '../bridge/bus';
import { postNative } from '../bridge/native';
import { confirmAction } from '../components/Confirm';
import { Modal } from '../components/Modal';
import { showToast } from '../components/Toast';
import { t } from '../i18n';
import { s } from './CookiePicker';
import { Button } from '@astryxdesign/core/Button';
import { Item } from '@astryxdesign/core/Item';
import { List } from '@astryxdesign/core/List';
import { TextInput } from '@astryxdesign/core/TextInput';

const box = createStore<{ open: boolean }>({ open: false });
const act = (action: 'list' | 'copy' | 'delete' | 'unblock', host = '', user = '') => postNative({ kind: 'logins', action, host, user });
export function openLogins(): void { box.set({ open: true }); act('list'); }

export function SavedLogins() {
  const open = box.useStore(x => x.open);
  const [items, setItems] = useState<Array<{ host: string; user: string }> | null>(null);
  const [never, setNever] = useState<string[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { if (open) { setItems(null); setQ(''); } }, [open]);
  useEffect(() => onShell('riseLogins', d => {
    if (d.copied) { showToast(t('비밀번호 복사됨')); return; }
    if (d.error) { showToast(t('지우지 못함')); return; }
    setItems(d.items ?? []); setNever(d.never ?? []);
  }), []);
  const shown = useMemo(() => (items ?? []).filter(i => !q || (i.host + ' ' + i.user).toLowerCase().includes(q.trim().toLowerCase())), [items, q]);
  const close = () => box.set({ open: false });
  const del = async (host: string, user: string) => {
    if (await confirmAction({ title: '비밀번호를 지울까요?', text: `${host}${user ? ' · ' + user : ''}`, ok: '지우기', danger: true })) act('delete', host, user);
  };
  return (
    <Modal isOpen={open} onClose={close} ariaLabel={t('저장된 비밀번호')} width={520}>
      <div {...stylex.props(s.body)}>
        <TextInput type="search" label={t('사이트 찾기')} isLabelHidden placeholder={t('사이트 찾기')} value={q} onChange={v => setQ(v)} />
        <div {...stylex.props(s.list)}>
          {items === null && <div {...stylex.props(s.item)}>{t('불러오는 중…')}</div>}
          {items !== null && !items.length && !never.length && <div {...stylex.props(s.item, s.muted)}>{t('저장된 비밀번호 없음')}</div>}
          <List>
            {shown.map(i => (
              <Item
                key={i.host + '\u0001' + i.user}
                label={<>{i.host}<span {...stylex.props(s.muted)}> · {i.user || '—'}</span></>}
                endContent={(
                  <span style={{ display: 'flex', gap: 6, flex: 'none' }}>
                    <Button label={t('복사')} variant="secondary" size="sm" onClick={() => act('copy', i.host, i.user)} />
                    <Button label={t('지우기')} variant="secondary" size="sm" onClick={() => void del(i.host, i.user)} />
                  </span>
                )}
              />
            ))}
            {never.length > 0 && <div {...stylex.props(s.item, s.muted)}>{t('저장 안 함')}</div>}
            {never.map(h => (
              <Item
                key={'n' + h}
                label={h}
                endContent={<Button label={t('지우기')} variant="secondary" size="sm" onClick={() => act('unblock', h)} />}
              />
            ))}
          </List>
        </div>
        <div {...stylex.props(s.foot)}>
          <Button label={t('닫기')} variant="secondary" onClick={close} />
        </div>
      </div>
    </Modal>
  );
}
