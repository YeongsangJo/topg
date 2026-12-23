// Phone section (classic phoneForm L1750-1827, phoneStatus 1766, phLogin 1799, phOff 1805, phSave 1809, phTest 1819).
// Shared with package F: the onboarding phone step uses this with onboarding={true} and calls save() through the ref.
// No timer: the Bland approval is picked up on window focus and by the "다시 확인" button (PARITY 4.6, E22).
import { ServiceLogo } from '../../components/ServiceLogo';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { t, pick, pickf } from '../../i18n';
import { BRAND } from '../../config';
import { useSettings } from '../../state/resources';
import { getPhone, setPhone, loginPhone, testPhone } from '../../api/endpoints';
import { showToast } from '../../components/Toast';
import { confirmAction } from '../../components/Confirm';
import { styles as shared, PillButton, errText } from './shared';
import { SelectableCard } from '@astryxdesign/core/SelectableCard';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Link } from '@astryxdesign/core/Link';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Icon } from '../../components/Icon';
import { PhoneNumberField, type PhoneStatus } from './PhoneNumber';
import { drop, useKept } from '../../lib/kept';

const BLAND_PLAN = 'https://app.bland.ai/dashboard/pay?tab=plan';

const porsche = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';
const sys = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif';
const LINE = 'var(--color-border)';

// Classic phone page (CSS L424-428 options, L429-436 fields and status, L437-444 actions and number, L393-401 Porsche).
const styles = stylex.create({
  opts: { display: 'grid', gap: 8 },
  opt: {
    display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', boxSizing: 'border-box',
    paddingBlock: 12, paddingInline: 14, borderRadius: 6,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1, borderStyle: 'solid',
    borderTopColor: LINE, borderRightColor: LINE, borderBottomColor: LINE, borderLeftColor: LINE,
    backgroundColor: 'var(--color-background-card)',
    color: 'var(--color-text-primary)', cursor: 'pointer', minWidth: 0,
  },
  optOn: {
    borderTopColor: 'var(--color-text-primary)', borderRightColor: 'var(--color-text-primary)',
    borderBottomColor: 'var(--color-text-primary)', borderLeftColor: 'var(--color-text-primary)',
    boxShadow: 'inset 0 0 0 1px var(--color-text-primary)',
  },
  optRow: { display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, textAlign: 'start', color: 'var(--color-text-primary)' },
  optImg: { width: 30, height: 30, borderRadius: 4, flex: 'none', objectFit: 'cover' },
  optNone: { width: 30, height: 30, borderRadius: 4, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-text-secondary)' },
  // classic .pl-ic.bland: the Bland mark alone, no tile
  optBland: { width: 30, height: 30, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  optText: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' },
  optName: { fontFamily: porsche, fontSize: 14, fontWeight: 600, lineHeight: 1.7 },
  optDesc: { display: 'block', marginTop: 9.5, fontSize: 12.5, lineHeight: 1.4, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  optCheck: { marginLeft: 'auto', paddingLeft: 10, flex: 'none', fontStyle: 'normal' },
  fields: {
    marginTop: 12, padding: 14, borderRadius: 6, display: 'grid', gap: 12, minWidth: 0,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1, borderStyle: 'solid',
    borderTopColor: LINE, borderRightColor: LINE, borderBottomColor: LINE, borderLeftColor: LINE,
  },
  field: { display: 'block', minWidth: 0 },
  fieldLabel: { display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, fontFamily: porsche },
  status: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingBlock: 10, paddingInline: 12, borderRadius: 12, backgroundColor: 'var(--rise-bubble)', minWidth: 0 },
  statusBody: { flex: '1 1 160px', minWidth: 0 },
  statusTitle: { display: 'block', margin: 0, fontSize: 14, fontWeight: 600 },
  statusDetail: { display: 'block', fontSize: 12.5, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  statusDotBox: { flex: 'none' },
  statusButtons: { display: 'flex', gap: 6, flex: 'none', flexWrap: 'wrap', justifyContent: 'flex-end' },
  num: { display: 'grid', gap: 2, paddingBlock: 12, paddingInline: 14, borderRadius: 12, backgroundColor: 'var(--rise-bubble)' },
  numLabel: { fontSize: 12.5, color: 'var(--color-text-secondary)' },
  numValue: { fontSize: 20, fontWeight: 600, letterSpacing: '.02em' },
  link: { color: 'var(--color-text-accent)', fontSize: 12.5 },
  select: {
    width: '100%', boxSizing: 'border-box', paddingBlock: 9, paddingInline: 12, borderRadius: 8, fontSize: 14,
    borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1, borderLeftWidth: 1, borderStyle: 'solid',
    borderTopColor: LINE, borderRightColor: LINE, borderBottomColor: LINE, borderLeftColor: LINE,
    backgroundColor: 'var(--color-background-card)', color: 'var(--color-text-primary)',
  },
  danger: { color: 'var(--color-error)', fontSize: 13, marginTop: 10 },
  acts: { display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  sched: { fontFamily: sys, fontSize: 12.5, color: 'var(--color-text-secondary)', margin: '6px 0 0', overflowWrap: 'anywhere' },
  root: { minWidth: 0 },
});

export interface PhoneFormProps {
  onboarding?: boolean;                  // true: no Save or test button; call save() from the ref instead
  onSaved?: (st: PhoneStatus) => void;   // after a save or a Bland connect
}

export interface PhoneFormHandle {
  save: () => Promise<PhoneStatus>;      // POST /api/phone with the chosen provider, number and voice
  chosen: () => string;                  // '', 'app' or 'bland'
}

// Classic PHONE_OPTS (index.html L1694-1698): the three choices, each with its line of text.
const PROVIDERS = (brand: string) => [
  { value: '', name: t('연결 안 함'), desc: '' },
  { value: 'app', name: pickf('{brand} 앱', '{brand} app', { brand }), desc: t('이 컴퓨터로 전화') },
  { value: 'bland', name: 'Bland', desc: t('내 휴대폰으로 전화') },
];

function PhoneOption({ on, onPick, label, children }: { on: boolean; onPick: () => void; label: string; children: ReactNode }) {
  return (
    <SelectableCard label={label} isSelected={on} onChange={() => onPick()} padding={3} width="100%">
      <span {...stylex.props(styles.optRow)}>{children}</span>
    </SelectableCard>
  );
}

export const PhoneForm = forwardRef<PhoneFormHandle, PhoneFormProps>(function PhoneForm({ onboarding = false, onSaved }, ref) {
  const { data: settings } = useSettings();
  const agentName = settings?.assistant || BRAND;
  const [s, setS] = useState<PhoneStatus | null>(null);
  // Chosen or typed here and not saved yet: still here after a visit to another tab. The rest is what the brain has.
  const [edit, setEdit] = useKept<{ prov?: string; to?: string; voice?: string }>('draft:phone', {});
  const prov = edit.prov ?? s?.provider ?? '', to = edit.to ?? s?.to ?? '', voice = edit.voice ?? s?.voice ?? '';
  const setProv = (v: string) => setEdit(e => ({ ...e, prov: v }));
  const setTo = (v: string) => setEdit(e => ({ ...e, to: v }));
  const setVoice = (v: string) => setEdit(e => ({ ...e, voice: v }));
  const [busy, setBusy] = useState(false);
  const sRef = useRef<PhoneStatus | null>(null);
  sRef.current = s;
  const toRef = useRef('');
  toRef.current = to;
  const voiceRef = useRef('');
  voiceRef.current = voice;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  // First read: the saved choice (classic phoneForm L1751 reads /api/phone?check=1 when the tab opens).
  useEffect(() => {
    void getPhone(true).then(raw => {
      const st = raw as unknown as PhoneStatus;
      setS(st);
    }).catch(e => showToast(t('저장 실패: ') + errText(e)));
  }, []);

  // Re-read the status when the window comes back: the Bland approval happens in the browser.
  const refreshStatus = async () => {
    try {
      const st = await getPhone(true) as unknown as PhoneStatus;
      const was = sRef.current;
      setS(st);
      if (was?.login && !st.login && st.key && !st.error) {
        showToast(st.from ? pickf('연결됨 · {name}의 번호 {num}', "Connected · {name}'s number {num}", { name: agentName, num: String(st.from) }) : t('Bland 연결됨'));
      }
      onSavedRef.current?.(st);
    } catch { /* the brain is not reachable; the next focus tries again */ }
  };
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible' && sRef.current?.login) void refreshStatus(); };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentName]);

  // Classic wait (L1761-1771): while a Bland login is in progress, read the status every 4 s until the key arrives.
  // Only while s.login is set: it stops when the login clears and when the form closes (no background polling).
  const loginPending = !!s?.login;
  useEffect(() => {
    if (!loginPending) return;
    const id = setInterval(() => { void refreshStatus(); }, 4000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loginPending]);

  const save = async (): Promise<PhoneStatus> => {
    const body: Record<string, unknown> = { provider: prov, to: toRef.current };
    if (voiceRef.current) body.voice = voiceRef.current;
    const st = await setPhone(body) as unknown as PhoneStatus;
    setS(st);
    drop('draft:phone');
    onSavedRef.current?.(st);
    return st;
  };

  useImperativeHandle(ref, () => ({ save, chosen: () => prov }), [prov]);

  if (!s) return <Spinner label={t('불러오는 중…')} xstyle={shared.state} />;

  const mine = s.provider === prov;
  const real = prov === 'bland';
  const on = mine && s.key;
  const pending = mine && !!s.login;
  const a = s.account ?? {};
  const low = !!on && !a.plan && a.balance != null && a.balance <= 0;
  const statusCls: 'wait' | 'off' | 'bad' | 'ok' = pending ? 'wait' : !on ? 'off' : (a.error || s.error) ? 'bad' : 'ok';
  const statusLabel = pending ? '로그인 기다리는 중' : !on ? '연결 안 됨' : (a.error || s.error) ? '연결 문제' : '연결됨';
  const statusDetail = pending ? '' : !on ? '' : (a.error || s.error) ? (a.error || s.error || '') : (a.plan
    ? a.plan
    : `${t('무료 크레딧')}${a.balance != null ? pick(' · 잔액 ', ' · Balance ') + (a.balance < 0 ? '-' : '') + '$' + Math.abs(a.balance).toFixed(2) : ''}`);
  const dotVariant = statusCls === 'ok' ? 'success' : statusCls === 'bad' ? 'error' : statusCls === 'wait' ? 'warning' : 'neutral';

  const login = async () => {
    try {
      const r = await loginPhone(toRef.current);
      if (r.url) window.open(r.url, '_blank', 'noopener');
      const st = await getPhone(true) as unknown as PhoneStatus;
      setS(st);
    } catch (e) {
      showToast(pick('Bland 연결 실패: ', "Couldn't connect Bland: ") + errText(e));
    }
  };

  const disconnect = async () => {
    const ok = await confirmAction({ title: 'Bland 연결을 끊을까요?', ok: '연결 끊기', danger: true });
    if (!ok) return;
    try {
      const st = await setPhone({ provider: '' }) as unknown as PhoneStatus;
      setS({ ...st, account: undefined });
      setProv('bland');
      showToast(t('Bland 연결 끊김'));
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
    }
  };

  const doSave = async () => {
    const voiceChanged = !!voice && voice !== s.voice;
    setBusy(true);
    try {
      const st = await save();
      const label = s.voices?.[voice] ?? voice;
      showToast(st.error ? st.error
        : !prov ? t('전화 연결 끔')
        : prov === 'app' ? t('이제 RISE 앱으로 전화가 옴').replace('RISE', BRAND)
        : st.ready ? t('저장 완료') + (voiceChanged ? ` · ${t('목소리')} ${label}` : '')
        : t('Bland에 로그인하고 내 휴대폰 번호를 넣으세요'));
    } catch (e) {
      showToast(t('저장 실패: ') + errText(e));
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    try {
      await testPhone();
      showToast(t('시험 전화를 걸었어요. 받아 보세요.'));
    } catch (e) {
      showToast(pick('전화 걸기 실패: ', "Couldn't place the call: ") + errText(e));
    }
  };

  const optionIcon = (id: string) => {
    if (id === 'bland') return <span {...stylex.props(styles.optBland)}><ServiceLogo id="bland" size={26} /></span>;
    if (id === 'app') return <img src="/logo.png" alt="" {...stylex.props(styles.optImg)} />;
    return <span {...stylex.props(styles.optNone)} aria-hidden="true"><Icon name="x" /></span>;
  };

  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.opts)}>
        {PROVIDERS(BRAND).map(o => (
          <PhoneOption key={o.value || 'off'} on={prov === o.value} label={o.name} onPick={() => setProv(o.value)}>
            {optionIcon(o.value)}
            <span {...stylex.props(styles.optText)}>
              <b {...stylex.props(styles.optName)}>{o.name}</b>
              {o.desc && <span {...stylex.props(styles.optDesc)}>{o.desc}</span>}
            </span>
            {prov === o.value && <span {...stylex.props(styles.optCheck)}>✓</span>}
          </PhoneOption>
        ))}
      </div>
      {real && (
        <div {...stylex.props(styles.fields)}>
          <div {...stylex.props(styles.status)}>
            <StatusDot variant={dotVariant} label={`Bland ${t(statusLabel)}`} xstyle={styles.statusDotBox} />
            <div {...stylex.props(styles.statusBody)}>
              <b {...stylex.props(styles.statusTitle)}>Bland {t(statusLabel)}</b>
              <small {...stylex.props(styles.statusDetail)}>
                {statusDetail}
                {low && <>{' · '}<Link href={BLAND_PLAN} target="_blank" rel="noreferrer" xstyle={styles.link}>{t('충전')}</Link></>}
              </small>
            </div>
            <span {...stylex.props(styles.statusButtons)}>
              {statusCls === 'off' && <PillButton variant="primary" label={t('연결하기')} onClick={() => void login()} />}
              {statusCls === 'wait' && <PillButton label={t('처음부터 다시')} onClick={() => void login()} />}
              {pending && <PillButton label={t('다시 확인')} onClick={() => void refreshStatus()} />}
              {(statusCls === 'ok' || statusCls === 'bad') && <PillButton label={t('다시 연결')} onClick={() => void login()} />}
              {(statusCls === 'ok' || statusCls === 'bad') && <PillButton label={t('연결 끊기')} onClick={() => void disconnect()} />}
            </span>
          </div>
          {on && s.from && (
            <div {...stylex.props(styles.num)}>
              <span {...stylex.props(styles.numLabel)}>{pickf('{name}의 전화번호', "{name}'s number", { name: agentName })}</span>
              <b {...stylex.props(styles.numValue)}>{s.from}</b>
            </div>
          )}
          <div {...stylex.props(styles.field)}>
            <b {...stylex.props(styles.fieldLabel)}>{t('내 휴대폰 번호')}</b>
            <PhoneNumberField value={to} onChange={setTo} onSaved={st => { setS(st); setEdit(({ to: _saved, ...rest }) => rest); }} />
          </div>
          {on && (
            <div {...stylex.props(styles.field)}>
              <b {...stylex.props(styles.fieldLabel)}>{t('목소리')}</b>
              <Selector
                label={t('목소리')}
                isLabelHidden
                size="sm"
                placeholder=""
                value={voice || Object.keys(s.voices ?? {})[0] || ''}
                options={Object.entries(s.voices ?? {}).map(([k, l]) => ({ value: k, label: l }))}
                onChange={v => setVoice(v)}
                controlXstyle={styles.select}
              />
            </div>
          )}
          {pending && (
            <div {...stylex.props(styles.num)}>
              <span {...stylex.props(styles.numLabel)}>{t('Bland 로그인 코드')}</span>
              <b {...stylex.props(styles.numValue)}>{s.code}</b>
              {s.login && <small><Link href={s.login} target="_blank" rel="noreferrer" xstyle={styles.link}>{t('로그인 창 다시 열기')}</Link></small>}
            </div>
          )}
          {mine && s.error && <span {...stylex.props(styles.danger)}>{s.error}</span>}
        </div>
      )}
      {!onboarding && (
        <div {...stylex.props(styles.acts)}>
          {s.ready && mine && <PillButton label={t('시험 전화')} onClick={() => void test()} />}
          <PillButton variant="primary" label={busy ? t('저장하는 중…') : t('저장')} isDisabled={busy} onClick={() => void doSave()} />
        </div>
      )}
      {!!s.scheduled?.length && (
        <p {...stylex.props(styles.sched)}>
          {t('예약된 전화')} · {s.scheduled.map(x => `${x.when} ${x.message.slice(0, 40)}`).join(' · ')}
        </p>
      )}
    </div>
  );
});
