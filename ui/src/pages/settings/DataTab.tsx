// Settings > Data controls (classic markup L1947-1952, handlers 1479-1484 and 2018-2037). Every destructive action asks first.
// Requests: archive all = DELETE /api/chats/{id} per chat; archive empty = POST /api/archive/delete {all: true};
// erase all = POST /api/chats/purge; memory = POST /api/memory/reset.
import { useEffect, useState } from 'react';
import { t, pick, pickf } from '../../i18n';
import { getInfo, getStorage, deleteChat, deleteArchive, purgeChats, resetMemory, type StorageItem } from '../../api/endpoints';
import { isNativeApp, BRAND } from '../../config';
import { nativeReveal, nativeUninstall } from '../../bridge/native';
import { useShellEvent } from '../../bridge/useShellEvent';
import { showToast } from '../../components/Toast';
import { confirmAction, confirmCheck } from '../../components/Confirm';
import { navigate } from '../../state/route';
import { newChatId } from '../../state/chats';
import { refreshChats, useChats } from '../../state/resources';
import { Card, Row, RowButton, SettingsTitle, errText } from './shared';
import { openObsidian } from './obsidian';
import { ImportCard } from '../import/ImportCard';

// The vault path as this computer shows it: ~ for the home folder (classic L1510).
function vaultLabel(info: { vault?: string; vaultHost?: string; hostHome?: string }): string {
  const v = info.vaultHost || info.vault || '';
  const h = info.hostHome || '';
  return h && h.length > 1 && v.startsWith(h + '/') ? '~' + v.slice(h.length) : v;
}

// After the list is cleared the screen opens a fresh chat, as classic newChat() does.
function openFreshChat() {
  navigate(`c/${newChatId()}`);
}

// Where this program keeps things, as this computer shows the paths. The apps open each folder in Finder / File Explorer;
// in a plain browser the path can be copied.
function Storage() {
  const [items, setItems] = useState<StorageItem[]>([]);
  useEffect(() => { getStorage().then(setItems).catch(() => undefined); }, []);
  const copy = (p: string) => { void navigator.clipboard?.writeText(p).then(() => showToast(t('복사됨'))).catch(() => showToast(t('복사 실패'))); };
  return (
    <Card>
      {items.map(x => {
        const note = pick(x.noteKo, x.noteEn);
        return (
          <Row key={x.id} label={pick(x.ko, x.en)} small={note ? `${note} · ${x.path}` : x.path}>
            {x.open && isNativeApp
              ? <RowButton variant="secondary" label={t('열기')} onClick={() => nativeReveal(x.path)} />
              : x.open && <RowButton variant="secondary" label={t('복사')} onClick={() => copy(x.path)} />}
          </Row>
        );
      })}
    </Card>
  );
}

// 383 MB, 2.1 GB (the size the app reports for what it would delete).
function sizeText(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b >= 1e6) return `${Math.max(1, Math.round(b / 1e6))} MB`;
  return `${Math.max(1, Math.round(b / 1e3))} KB`;
}

// Delete the app (TOP G apps only: they answer riseUninstall with the sizes; the web and the owner's RISE app never do,
// so the row is not there). States: no answer → no row; sizes → Delete; deleting → disabled until the app closes;
// error → toast, Delete again. The chats and memory box is off at first.
function Uninstall() {
  const [size, setSize] = useState<{ app: number; data: number } | null>(null);
  const [busy, setBusy] = useState(false);
  useShellEvent('riseUninstall', v => {
    if (v.error) { setBusy(false); showToast(v.error); return; }
    if (typeof v.app === 'number') setSize({ app: v.app, data: v.data ?? 0 });
  });
  useEffect(() => { if (isNativeApp) nativeUninstall('status'); }, []);
  if (!size) return null;
  const run = async () => {
    const data = await confirmCheck({
      title: pickf('{b} 삭제', 'Delete {b}', { b: BRAND }),
      text: pickf('앱 · {s}', 'App · {s}', { s: sizeText(size.app) }),
      check: pickf('대화·기억도 삭제 · {s}', 'Also delete chats and memory · {s}', { s: sizeText(size.data) }),
      ok: '삭제',
      danger: true,
    });
    if (data === null) return;
    setBusy(true);
    nativeUninstall('run', data);
  };
  return (
    <>
      <div style={{ height: 16 }} />
      <Card>
        <Row label={pickf('{b} 삭제', 'Delete {b}', { b: BRAND })}>
          <RowButton variant="danger" label={busy ? pick('삭제 중…', 'Deleting…') : t('삭제')} isDisabled={busy} onClick={() => void run()} />
        </Row>
      </Card>
    </>
  );
}

export function DataTab() {
  const { list } = useChats();
  const [vault, setVault] = useState('');

  useEffect(() => {
    let alive = true;
    getInfo().then(i => { if (alive) setVault(vaultLabel(i)); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const archiveAll = async () => {
    const ok = await confirmAction({
      title: 'Archive all chats?',
      text: pickf('대화 {n}개', '{n} chats', { n: list.length }),
      ok: '모두 아카이브',
    });
    if (!ok) return;
    try {
      for (const it of list) await deleteChat(it.id);
      await refreshChats();
      openFreshChat();
      showToast(pick('전부 아카이브됨', 'Clean slate.'));
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
    }
  };

  const emptyArchive = async () => {
    const ok = await confirmAction({
      title: 'Burn it all?',
      text: pick('아카이브를 전부 지워요. 되돌릴 수 없어요.', 'Everything in Archive. No undo.'),
      ok: '모두 삭제',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteArchive({ all: true });
      showToast(pick('전부 지움', 'Burned. No looking back.'));
    } catch {
      showToast(pick('실패. 다시 시도하세요.', 'Failed. Hit it again.'));
    }
  };

  const eraseAll = async () => {
    const ok = await confirmAction({
      title: 'Erase every chat?',
      text: pick('목록과 아카이브의 대화를 전부 지워요. 되돌릴 수 없어요.', 'Every chat, in the list and in Archive. No undo.'),
      ok: '모두 삭제',
      danger: true,
    });
    if (!ok) return;
    try {
      await purgeChats();
      await refreshChats();
      openFreshChat();
      showToast(pick('대화를 전부 지움', 'Clean slate. Zero history.'));
    } catch {
      showToast(pick('실패. 다시 시도하세요.', 'Failed. Hit it again.'));
    }
  };

  const wipeMemory = async () => {
    const ok = await confirmAction({
      title: 'Wipe your memory?',
      text: pick('처음부터 다시 배워요. 지금 기억은 아카이브로 옮겨요.', 'Back to zero. The old memory goes to Archive.'),
      ok: '리셋',
      danger: true,
    });
    if (!ok) return;
    try {
      await resetMemory();
      showToast(pick('기억 초기화됨', 'Memory wiped. Fresh start.'));
    } catch {
      showToast(pick('실패. 다시 시도하세요.', 'Wipe failed. Hit it again.'));
    }
  };

  return (
    <div>
      <SettingsTitle>Data controls</SettingsTitle>
      <h3 style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-text-secondary)', margin: '4px 0 8px' }}>{t('저장 위치')}</h3>
      <Storage />
      <div style={{ height: 16 }} />
      <ImportCard />
      <Card>
        <Row label="기억 저장 위치" small={vault || undefined}>
          <RowButton variant="secondary" label={t('Obsidian에서 열기')} onClick={() => void openObsidian()} />
        </Row>
        <Row label="Archive">
          <RowButton variant="secondary" label={t('열기')} onClick={() => navigate('archive')} />
        </Row>
        <Row label="모든 채팅 아카이브">
          <RowButton variant="secondary" label={t('모두 아카이브')} onClick={() => void archiveAll()} />
        </Row>
        <Row label="아카이브 비우기">
          <RowButton variant="danger" label={t('모두 삭제')} onClick={() => void emptyArchive()} />
        </Row>
        <Row label="대화 기록 전부 삭제">
          <RowButton variant="danger" label={t('모두 삭제')} onClick={() => void eraseAll()} />
        </Row>
        <Row label="메모리 전부 삭제 및 리셋">
          <RowButton variant="danger" label={t('리셋')} onClick={() => void wipeMemory()} />
        </Row>
      </Card>
      <Uninstall />
    </div>
  );
}

