// "내 휴대폰 번호": country select and a formatted number box (classic COUNTRIES, fmtPhone, toE164 at index.html L1695-1749).
// On the Mac app the Contacts "my card" number fills it once per session (riseMyPhone). Value is E.164 (+821012345678) or "".
import { useCallback, useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Selector } from '@astryxdesign/core/Selector';
import { fieldStyles } from '../plugins/fields';
import { TextInput } from '@astryxdesign/core/TextInput';
import { t } from '../../i18n';
import { BRAND, isNativeApp, isWinApp } from '../../config';
import { useShellEvent } from '../../bridge/useShellEvent';
import { nativeAskMyPhone } from '../../bridge/native';
import { showToast } from '../../components/Toast';
import { setPhone } from '../../api/endpoints';

// Phone status as the brain returns it (GET/POST /api/phone, phone.py status()). Only the fields the screens read.
export interface PhoneStatus {
  provider: string; to: string; from: string; key: boolean; ready: boolean; error: string; login: string; code: string;
  providers: Record<string, string>; voice: string; voices: Record<string, string>;
  scheduled?: Array<{ when: string; message: string }>;
  account?: { plan?: string; balance?: number | null; error?: string };
}

// [code, classic name, example in that country's shape]
// Flag before each country in the list (classic COUNTRIES L1700-1703 carries the flag in its name).
const FLAG: Readonly<Record<string, string>> = {
  '+1': '🇺🇸', '+82': '🇰🇷', '+81': '🇯🇵', '+86': '🇨🇳', '+886': '🇹🇼', '+852': '🇭🇰', '+65': '🇸🇬', '+84': '🇻🇳',
  '+63': '🇵🇭', '+91': '🇮🇳', '+61': '🇦🇺', '+44': '🇬🇧', '+49': '🇩🇪', '+33': '🇫🇷',
};

export const COUNTRIES: ReadonlyArray<readonly [string, string, string]> = [
  ['+1', '미국·캐나다', '(212) 555-1234'], ['+82', '한국', '010-1234-5678'], ['+81', '일본', '090-1234-5678'],
  ['+86', '중국', '131 2345 6789'], ['+886', '대만', '0912 345 678'], ['+852', '홍콩', '5123 4567'],
  ['+65', '싱가포르', '8123 4567'], ['+84', '베트남', '091 234 56 78'], ['+63', '필리핀', '0917 123 4567'],
  ['+91', '인도', '98765 43210'], ['+61', '호주', '0412 345 678'], ['+44', '영국', '07400 123456'],
  ['+49', '독일', '01512 3456789'], ['+33', '프랑스', '06 12 34 56 78'],
];

const country = (cc: string) => COUNTRIES.find(x => x[0] === cc) ?? COUNTRIES[0];

// Format the digits in the shape of the chosen country (classic fmtPhone L1701).
export function fmtPhone(raw: string, cc: string): string {
  const ex = country(cc)[2];
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length > ex.replace(/\D/g, '').length && d.startsWith(cc.slice(1))) d = d.slice(cc.length - 1);
  if (ex.startsWith('0') && d && !d.startsWith('0')) d = '0' + d;
  let out = '', i = 0;
  for (const ch of ex) {
    if (i >= d.length) break;
    out += /\d/.test(ch) ? d[i++] : ch;
  }
  return out + d.slice(i);
}

// "+821012345678" -> ["+82", "1012345678"] (classic splitPhone L1728)
export function splitPhone(e164: string): [string, string] {
  const c = COUNTRIES.map(x => x[0]).sort((a, b) => b.length - a.length).find(x => (e164 || '').startsWith(x));
  return c ? [c, e164.slice(c.length)] : ['+1', (e164 || '').replace(/^\+/, '')];
}

// Country plus what was typed -> E.164 (classic toE164 L1723). A typed +country number is kept as it is.
export function toE164(raw: string, code: string): string {
  raw = String(raw || '').trim();
  if (raw.startsWith('+')) return '+' + raw.replace(/\D/g, '');
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  const cc = code.slice(1);
  if (d.startsWith(cc) && d.length > 10) d = d.slice(cc.length);
  return code + d.replace(/^0+/, '');
}

let askedThisSession = false;   // classic askMyPhone.asked: ask the Mac app once per page load

const styles = stylex.create({
  row: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' },
  country: { flex: '0 0 auto', minWidth: 0 },
  number: { flex: '0 1 170px', minWidth: 0, maxWidth: '100%' },
});
// classic .page .set .card .ph-in (L494): the number field is 150 wide in a card

export function PhoneNumberField({ value, onChange, onSaved, label = '내 휴대폰 번호' }: {
  value: string;                       // E.164 or ''
  onChange: (e164: string) => void;    // every edit
  onSaved?: (st: PhoneStatus) => void; // after a number arrives from Contacts and is saved
  label?: string;
}) {
  const [cc, setCc] = useState(() => splitPhone(value)[0]);
  const [text, setText] = useState(() => { const [c, n] = splitPhone(value); return n ? fmtPhone(n, c) : ''; });
  const last = useRef(value);
  const ccRef = useRef(cc);
  ccRef.current = cc;

  // The value changed from outside (Contacts, or a save): show it.
  useEffect(() => {
    if (value === last.current) return;
    last.current = value;
    const [c, n] = splitPhone(value);
    setCc(c);
    setText(n ? fmtPhone(n, c) : '');
  }, [value]);

  const emit = (nextCc: string, nextText: string) => {
    const e164 = toE164(nextText, nextCc);
    last.current = e164;
    onChange(e164);
  };

  // Mac app only: ask Contacts for "my card" once per page load, when no number is stored yet.
  useEffect(() => {
    if (!value && isNativeApp && !isWinApp && !askedThisSession) {
      askedThisSession = true;
      nativeAskMyPhone();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const native = useCallback((p: { number: string; ok: boolean }) => {
    if (!p.number) {
      showToast(p.ok
        ? t("연락처 '내 카드'에 휴대폰 번호가 없어요. 직접 입력하세요")
        : t('연락처 권한이 없어 번호를 가져오지 못했어요. 직접 입력하거나 시스템 설정 › 개인정보 보호 › 연락처에서 RISE를 켜세요').replace('RISE', BRAND));
      return;
    }
    const to = toE164(p.number, ccRef.current || '+1');
    void setPhone({ to }).then(raw => {
      const st = raw as unknown as PhoneStatus;
      showToast(t("연락처 '내 카드'에서 내 휴대폰 번호를 가져옴 · ") + String(st.to ?? ''));
      last.current = String(st.to ?? '');
      const [c, n] = splitPhone(String(st.to ?? ''));
      setCc(c);
      setText(n ? fmtPhone(n, c) : '');
      onSaved?.(st);
      onChange(String(st.to ?? ''));
    }).catch(e => showToast(t('저장 실패: ') + (e instanceof Error ? e.message : String(e))));
  }, [onChange, onSaved]);
  useShellEvent('riseMyPhone', native);

  return (
    <div {...stylex.props(styles.row)}>
      <div {...stylex.props(styles.country)}>
        <Selector
          label={t('나라')}
          isLabelHidden
          size="sm"
          value={cc}
          options={COUNTRIES.map(([v, name]) => ({ value: v, label: `${t(`${FLAG[v] ?? ''} ${name}`)} ${v}` }))}
          onChange={v => { setCc(v); const nt = text; const e = toE164(nt, v); last.current = e; onChange(e); setText(fmtPhone(nt, v)); }}
          controlXstyle={fieldStyles.select}
        />
      </div>
      <div {...stylex.props(styles.number)}>
        <TextInput
          label={t(label)}
          isLabelHidden
          size="sm"
          type="tel"
          value={text}
          placeholder={country(cc)[2]}
          onChange={v => {
            const next = v.trim().startsWith('+') ? v : fmtPhone(v, cc);
            setText(next);
            emit(cc, next);
          }}
          controlXstyle={fieldStyles.inputWide}
        />
      </div>
    </div>
  );
}
