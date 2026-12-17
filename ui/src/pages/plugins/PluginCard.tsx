// One plugin row on the Plugins page (PARITY S9: F imports this for the onboarding tools step). Classic plCardHtml L1319-1339.
// One Connect button when not connected. A connected card folds open to show accounts and reach (repos, channels, tools).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Icon } from '../../components/Icon';
import { t, pickf } from '../../i18n';
import { LANG } from '../../config';
import * as ep from '../../api/endpoints';
import { pluginFlow, connectPlugin, disconnectPlugin, setOpen, submitPluginUrl } from './flow';
import { pillFont, pillXs } from './pill';
import type { PluginDetail, PluginInfo } from './types';

// Official logos (icons/SOURCES.txt). Other plugins show the plug icon (classic PL_LOGOS, L1310).
const PL_LOGOS = ['notion', 'slack', 'google', 'github', 'bland', 'home', 'x', 'reddit', 'instagram', 'facebook', 'linkedin'];

// Google account label (classic acctLabel L1303): the id for gmail.com, the company name for a work account.
export function acctLabel(email: string): string {
  const [user, domain = ''] = email.split('@');
  return domain === 'gmail.com' ? user : domain.split('.')[0];
}

// StyleX resolves only local constants inside stylex.create, so the system font stack is written here.
const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, sans-serif';

const s = stylex.create({
  logo: {
    width: 34,
    height: 34,
    borderRadius: 6,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 'none',
    overflow: 'hidden',
    backgroundColor: 'var(--rise-logo-tile)',   // classic .pl-ic: white tile in both themes so the logos read
    boxShadow: 'inset 0 0 0 1px var(--rise-logo-ring)',
    color: 'var(--rise-logo-ink)',
  },
  logoImg: { width: '62%', height: '62%', objectFit: 'contain' },
  logoFlat: { width: 32, height: 32, borderRadius: 8 },
  card: {
    borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)',
    borderRadius: 6,
    padding: '12px 14px',
    minWidth: 0,
    boxSizing: 'border-box',
  },
  // Plugins page rows (Antigravity two-column list): no frame; an open connected card spans both columns in a frame.
  // Border colours must be Astryx tokens (a new colour loses to Astryx's reset layer and shows currentcolor).
  cardFlat: { borderWidth: 0, borderRadius: 12, padding: '10px 10px' },
  cardOpen: { gridColumn: '1 / -1', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--color-border)', padding: '9px 9px', backgroundColor: 'var(--color-background-card)' },
  top: { display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 },
  topFold: { cursor: 'pointer' },
  // The connected header folds the card. A plain div with button semantics: an Astryx Button keeps its fixed height and
  // inner label box (its classes sit in a layer above StyleX), which stacked and clipped the row.
  meta: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.35 },
  name: {
    fontFamily: '"TopG Display", -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif',
    fontSize: 14,
    fontWeight: 600,
    color: 'var(--color-text-primary)',
    overflowWrap: 'anywhere',
  },
  nameEn: { letterSpacing: '.05em' },   // classic :lang(en) .pl-top .meta b (L33)
  nameFlat: { fontFamily: sans, fontWeight: 500, letterSpacing: 'normal', textTransform: 'none' },
  desc: { fontSize: 12, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' },
  right: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' },
  on: { fontSize: 12, color: 'var(--color-text-accent)', whiteSpace: 'nowrap' },
  muted: { fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' },
  code: {
    fontFamily: 'ui-monospace, Menlo, monospace',
    fontSize: 15,
    fontWeight: 600,
    letterSpacing: 'var(--rise-track, .08em)',
    color: 'var(--color-text-primary)',
    userSelect: 'all',
    whiteSpace: 'nowrap',
  },
  chev: { display: 'flex', color: 'var(--color-icon-secondary)', transform: 'rotate(0deg)' },
  chevOpen: { transform: 'rotate(90deg)' },
  bodyFlat: { marginLeft: 44 },
  body: { margin: '10px 0 2px 46px', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  acct: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    fontSize: 13,
    padding: '6px 6px 6px 12px',
    borderRadius: 10,
    backgroundColor: 'var(--rise-bubble)',
    minWidth: 0,
  },
  acctName: { minWidth: 0, overflowWrap: 'anywhere', fontSize: 'clamp(11px, 3.3vw, 13px)' },
  heading: { margin: '8px 0 0 12px', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', letterSpacing: '.05em' },
  item: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 13, padding: '5px 12px', minWidth: 0 },
  itemName: { minWidth: 0, overflowWrap: 'anywhere' },
  note: { fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' },
  paste: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, minWidth: 0 },
  pasteField: { flex: 1, minWidth: 0 },
  hint: { marginTop: 8, fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.5, overflowWrap: 'anywhere' },
  hintStrong: { fontWeight: 600, color: 'var(--color-text-primary)' },
});

export function PluginLogo({ id, logo, flat }: { id: string; logo?: boolean; flat?: boolean }) {
  return (
    <span {...stylex.props(s.logo, flat && s.logoFlat)}>
      {logo || PL_LOGOS.includes(id) ? <img src={`/icons/${id}.svg`} alt="" {...stylex.props(s.logoImg)} /> : <Icon name="plug" />}
    </span>
  );
}

// Address field for a paste-URL plugin (Home Assistant). Enter submits. The button is the card's one Connect button.
export function PasteRow({ id }: { id: string }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    await submitPluginUrl(id, value);
    setBusy(false);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') void submit(); };
  return (
    <div {...stylex.props(s.paste)}>
      <div {...stylex.props(s.pasteField)}>
        <TextInput
          ref={field}
          label={t('주소')}
          isLabelHidden
          type="url"
          placeholder="https://…/private_…"
          value={value}
          onChange={setValue}
          onKeyDown={onKey}
        />
      </div>
      <Button label={t('연결')} variant="primary" size="sm" xstyle={pillXs.primary} style={pillFont} isDisabled={busy} onClick={() => void submit()} />
    </div>
  );
}

export interface PluginCardProps {
  plugin: PluginInfo;
  /** Plugins page look (frameless row, system font). Onboarding keeps the framed card. */
  flat?: boolean;
}

export function PluginCard({ plugin: p, flat }: PluginCardProps) {
  const waiting = pluginFlow.useStore(f => f.waiting === p.id);
  const code = pluginFlow.useStore(f => (f.waiting === p.id ? f.code : ''));
  const ask = pluginFlow.useStore(f => f.ask === p.id);
  const open = pluginFlow.useStore(f => !!f.open[p.id]) && p.connected;
  const [detail, setDetail] = useState<PluginDetail | null>(null);

  // Detail is fetched each time the card opens (classic needDetail L1363-1370). Not on a timer.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setDetail(null);
    ep.pluginDetail(p.id)
      .then(d => { if (alive) setDetail(d as PluginDetail); })
      .catch(() => { if (alive) setDetail({ account: '', title: '', items: [] }); });
    return () => { alive = false; };
  }, [open, p.connected, p.id]);

  const accounts = p.accounts ?? [];
  const toggle = () => setOpen(p.id, !open);

  let right: ReactNode;
  if (waiting && p.gh && code) right = <span {...stylex.props(s.code)}>{code}</span>;      // GitHub: type this on github.com
  else if (waiting && !open) right = <span {...stylex.props(s.muted)}>{t('로그인 기다리는 중…')}</span>;
  else if (p.connected) {
    right = (
      <>
        <span {...stylex.props(s.on)}>
          {p.multi ? pickf('계정 {n}개', accounts.length > 1 ? '{n} accounts' : '{n} account', { n: accounts.length }) : t('연결됨')}
        </span>
        <span {...stylex.props(s.chev, open && s.chevOpen)} aria-hidden="true"><Icon name="chev" /></span>
      </>
    );
  } else if (ask) right = null;
  else right = (
    <>
      {p.ownApp && <Button label={t('앱 다시 넣기')} variant="ghost" size="sm" style={pillFont} onClick={() => void connectPlugin(p.id, p.name, { reset: '1' })} />}
      <Button label={t('연결')} variant={flat ? 'secondary' : 'primary'} size="sm" xstyle={flat ? pillXs.secondary : pillXs.primary} style={pillFont} onClick={() => void connectPlugin(p.id, p.name)} />
    </>
  );

  const head = (
    <>
      <PluginLogo id={p.id} logo={p.logo} flat={flat} />
      <div {...stylex.props(s.meta)}>
        <span {...stylex.props(s.name, LANG === 'en' && s.nameEn, flat && s.nameFlat)}>{p.name}</span>
        <span {...stylex.props(s.desc)}>{t(p.desc)}</span>
      </div>
      <div {...stylex.props(s.right)}>{right}</div>
    </>
  );

  return (
    <Card variant="transparent" padding={0} xstyle={[s.card, flat && s.cardFlat, flat && (open || ask || waiting) && s.cardOpen]} data-plugin={p.id}>
      {p.connected
        ? <div role="button" tabIndex={0} aria-expanded={open} aria-label={`${p.name} ${t(p.desc)}`} onClick={toggle}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }} {...stylex.props(s.top, s.topFold)}>{head}</div>
        : <div {...stylex.props(s.top)}>{head}</div>}

      {ask && <PasteRow id={p.id} />}

      {open && (
        <div {...stylex.props(s.body, flat && s.bodyFlat)}>
          {p.multi ? (
            <>
              {accounts.map(a => (
                <div key={a} {...stylex.props(s.acct)}>
                  <Tooltip content={a} hasHoverIndication={false}>
                    <span {...stylex.props(s.acctName)}>{p.google ? acctLabel(a) : a}</span>
                  </Tooltip>
                  <Button label={t('끊기')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void disconnectPlugin(p.id, a)} />
                </div>
              ))}
              {waiting
                ? <span {...stylex.props(s.muted)}>{t('로그인 기다리는 중…')}</span>
                : <Button label={t('+ 계정 추가')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void connectPlugin(p.id, p.name)} />}
            </>
          ) : (
            <div {...stylex.props(s.acct)}>
              <span {...stylex.props(s.acctName)}>{detail?.account || p.account || p.name}</span>
              <Button label={t('끊기')} variant="secondary" size="sm" xstyle={pillXs.secondary} style={pillFont} onClick={() => void disconnectPlugin(p.id)} />
            </div>
          )}
          {detail === null ? (
            <span {...stylex.props(s.note)}>{t('불러오는 중…')}</span>
          ) : detail.items.length > 0 ? (
            <>
              <h5 {...stylex.props(s.heading)}>{t(detail.title)}</h5>
              {detail.items.map((x, i) => (
                <div key={`${x.name}-${i}`} {...stylex.props(s.item)}>
                  <span {...stylex.props(s.itemName)}>{x.name}</span>
                  <span {...stylex.props(s.note)}>{x.note ?? ''}</span>
                </div>
              ))}
            </>
          ) : null}
        </div>
      )}

      {p.google && waiting && (
        <div {...stylex.props(s.hint)}>
          {t('‘확인하지 않은 앱’ 경고가 뜨면')} <span {...stylex.props(s.hintStrong)}>{t('고급')}</span> → <span {...stylex.props(s.hintStrong)}>{t('RISE(으)로 이동')}</span> → <span {...stylex.props(s.hintStrong)}>{t('모두 선택')}</span> → <span {...stylex.props(s.hintStrong)}>{t('계속')}</span>
        </div>
      )}
    </Card>
  );
}
