import { BRAND } from '../config';
// "로그인 가져오기" (Codex's in-app browser has the same): pick sites whose logins (cookies) come over from the user's own
// Chrome-family browser into RISE's in-app browser and/or the agent computer's browser. The Mac app lists the sites (names only),
// and decrypts values only for the picked ones after macOS asks the user for the browser's key (riseCookies / riseCookiesDone).
import * as stylex from '@stylexjs/stylex';
import { Heading } from '@astryxdesign/core/Heading';
import { useEffect, useMemo, useState } from 'react';
import { createStore } from '../state/store';
import { onShell } from '../bridge/bus';
import { postNative } from '../bridge/native';
import { t } from '../i18n';
import { Modal } from '../components/Modal';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';

type Host = { host: string; count: number };
type BrowserInfo = { id: string; name: string; profiles: Array<{ id: string; name: string }> };
const picker = createStore<{ open: boolean; target: 'vm' | 'app' }>({ open: false, target: 'vm' });

export function openCookies(target: 'vm' | 'app'): void {
  picker.set({ open: true, target });
  postNative({ kind: 'cookies', action: 'list' });
}

// Dialog heading: classic .modal h3 size (the Astryx reset sets the heading size above StyleX, so it is inline).
const headingReset = { margin: 0, fontSize: 16, fontWeight: 600 } as const;

export const s = stylex.create({
  body: { display: 'flex', flexDirection: 'column', gap: 12, paddingBlock: 20, paddingInline: 22, boxSizing: 'border-box' },
  row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 },
  list: { flex: 1, minHeight: 160, overflowY: 'auto', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', borderRadius: 8 },
  item: { display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px', fontSize: 13, cursor: 'pointer',
    ':hover': { backgroundColor: 'var(--color-background-muted)' } },
  muted: { color: 'var(--color-text-secondary)', fontSize: 12 },
  foot: { display: 'flex', justifyContent: 'flex-end', gap: 8 },
});

export function CookiePicker() {
  const { open, target } = picker.useStore(x => x);
  const [browsers, setBrowsers] = useState<BrowserInfo[]>([]);
  const [browser, setBrowser] = useState('');
  const [profile, setProfile] = useState('');
  const [hosts, setHosts] = useState<Host[] | null>(null);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [toApp, setToApp] = useState(true);
  const [toVm, setToVm] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [blocked, setBlocked] = useState<string[]>([]);

  useEffect(() => { if (open) { setHosts(null); setPicked(new Set()); setQ(''); setToApp(true); setToVm(true); setBusy(false); setFailed(false); } }, [open]);
  useEffect(() => onShell('riseCookies', d => {
    setBrowsers(d.browsers ?? []); setBrowser(d.browser ?? ''); setProfile(d.profile ?? ''); setHosts(d.hosts ?? []); setBlocked(d.blocked ?? []);
  }), []);
  useEffect(() => onShell('riseCookiesDone', d => {
    setBusy(false);
    if (d.error) { setFailed(true); return; }   // macOS 키체인 허락을 받지 못함: 창 안에 한 줄
    picker.set({ open: false, target });   // Chrome처럼 조용히 닫힘
  }), [target]);

  const shown = useMemo(() => (hosts ?? []).filter(h => !q || h.host.includes(q.trim().toLowerCase())).slice(0, 300), [hosts, q]);
  const close = () => { if (!busy) picker.set({ open: false, target }); };
  const reload = (b: string, p: string) => { setHosts(null); setPicked(new Set()); postNative({ kind: 'cookies', action: 'list', browser: b, profile: p }); };
  const toggle = (h: string) => setPicked(p => { const n = new Set(p); if (n.has(h)) n.delete(h); else n.add(h); return n; });
  const go = () => {
    const targets = [...(toApp ? ['app'] : []), ...(toVm ? ['vm'] : [])];
    if (!picked.size || !targets.length) return;
    setBusy(true);
    postNative({ kind: 'cookies', action: 'import', browser, profile, hosts: [...picked], targets });
  };
  const profiles = browsers.find(b => b.id === browser)?.profiles ?? [];

  return (
    <Modal isOpen={open} onClose={close} ariaLabel={t('로그인 가져오기')} width={520}>
      <div {...stylex.props(s.body)}>
        <Heading level={2} style={headingReset}>{t('로그인 가져오기')}</Heading>
        {blocked.length ? (   // macOS가 브라우저 데이터를 막음: 시스템 설정 › 전체 디스크 접근 권한에서 RISE를 켜야 함 (사용자가)
          <div {...stylex.props(s.row)}>
            <span {...stylex.props(s.muted)}>{blocked.join(', ')} · {t('전체 디스크 접근 권한 필요')}</span>
            <Button label={t('설정 열기')} variant="secondary" size="sm" onClick={() => postNative({ kind: 'cookies', action: 'settings' })} />
          </div>
        ) : hosts !== null && !browsers.length ? (
          <div {...stylex.props(s.muted)}>{t('Chrome 계열 브라우저 없음')}</div>
        ) : (
          <>
            <div {...stylex.props(s.row)}>
              <Selector
                label={t('브라우저')}
                isLabelHidden
                value={browser}
                options={browsers.map(b => ({ value: b.id, label: b.name }))}
                onChange={b => { const p = browsers.find(x => x.id === b)?.profiles[0]?.id ?? ''; reload(b, p); }}
              />
              <Selector
                label={t('프로필')}
                isLabelHidden
                value={profile}
                options={profiles.map(p => ({ value: p.id, label: p.name }))}
                onChange={p => reload(browser, p)}
              />
            </div>
            <TextInput type="search" label={t('사이트 찾기')} isLabelHidden placeholder={t('사이트 찾기')} value={q} onChange={v => setQ(v)} />
            <div {...stylex.props(s.list)}>
              {hosts === null && <div {...stylex.props(s.item)}>{t('불러오는 중…')}</div>}
              {shown.map(h => (
                <div key={h.host} {...stylex.props(s.item)}>
                  <CheckboxInput label={h.host} value={picked.has(h.host)} onChange={() => toggle(h.host)} />
                </div>
              ))}
            </div>
            <div {...stylex.props(s.row)}>
              <span {...stylex.props(s.muted)}>{t('넣을 곳')}</span>
              <CheckboxInput label={t('에이전트 컴퓨터')} value={toVm} onChange={v => setToVm(v)} />
              <CheckboxInput label={t('RISE 브라우저').replace('RISE', BRAND)} value={toApp} onChange={v => setToApp(v)} />
            </div>
          </>
        )}
        {failed && <div {...stylex.props(s.muted)}>{t('키체인 허락을 받지 못해 가져오지 못함')}</div>}
        <div {...stylex.props(s.foot)}>
          <Button label={t('취소')} variant="secondary" onClick={close} isDisabled={busy} />
          {!blocked.length && (
            <Button
              label={busy ? t('가져오는 중…') : t('가져오기')}
              variant="primary"
              onClick={go}
              isDisabled={!picked.size || !(toApp || toVm) || busy}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
