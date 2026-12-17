// Incoming RISE-app calls (classic showRing L1828-1839; the 15 s poll at L1840 is replaced by the live channel).
// Mount <PhoneRings /> once in the shell. It fetches the queue on connect and whenever the live channel says `ring`.
// Each call is announced once: the Mac and Windows app speaks it (native call), the web speaks it and shows a
// Notification when permission was already granted (never asked for here).
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { t, LOCALE } from '../../i18n';
import { isNativeApp } from '../../config';
import { useLiveEvent } from '../../state/live';
import { navigate } from '../../state/route';
import { newChatId } from '../../state/chats';
import { phoneRings } from '../../api/endpoints';
import { nativeCall } from '../../bridge/native';
import { Modal } from '../../components/Modal';

interface Ring { title: string; text: string }

// Speak and notify once for a call that just arrived (classic showRing L1829-1834).
function announce(r: Ring): void {
  if (isNativeApp) {
    nativeCall(r.text);
    return;
  }
  try {
    const u = new SpeechSynthesisUtterance(r.text);
    u.lang = LOCALE;
    speechSynthesis.speak(u);
  } catch { /* no speech */ }
  if (window.Notification?.permission === 'granted') {
    try { new Notification(r.title, { body: r.text }); } catch { /* no notifications */ }
  }
}

export function PhoneRings() {
  const [queue, setQueue] = useState<Ring[]>([]);

  const fetchRings = useCallback(async () => {
    try {
      const list = (await phoneRings()) as Ring[];
      if (!Array.isArray(list) || !list.length) return;
      list.forEach(announce);
      setQueue(q => [...q, ...list]);
    } catch { /* the brain is not up; the next ring or focus tries again */ }
  }, []);

  useEffect(() => { void fetchRings(); }, [fetchRings]);
  useLiveEvent('ring', () => void fetchRings());

  const cur = queue[0];
  const close = () => setQueue(q => q.slice(1));
  const answer = () => {
    close();
    navigate(`c/${newChatId()}`);
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('textarea')?.focus());
  };

  return (
    <Modal isOpen={!!cur} onClose={close} width={380}>
      {cur && (
        <>
          <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 600 }}>☎ {cur.title}</h3>   {/* classic L1837: ☎ prefix */}
          <p style={{ margin: '0 0 16px', fontSize: 14, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{cur.text}</p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" label={t('닫기')} onClick={close} />
            <Button variant="primary" size="sm" label={t('답하기')} onClick={answer} />
          </div>
        </>
      )}
    </Modal>
  );
}
