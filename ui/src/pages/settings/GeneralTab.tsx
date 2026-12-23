// Settings > General (classic L1922-1931, save 1983-2015, photo 1841-1862, name 1863-1867).
// Name, assistant name, my number and Save. Photo, language, theme and accent apply at once (PARITY E39).
import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Switch } from '@astryxdesign/core/Switch';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Button } from '@astryxdesign/core/Button';
import { Spinner } from '@astryxdesign/core/Spinner';
import { t, saveLang, LANG } from '../../i18n';
import { LANGS, LANG_NAMES, isLang, keyLabel, BRAND } from '../../config';
import { settings as shellSettings } from '../../state/settings';
import { useSettings, refreshSettings } from '../../state/resources';
import { patchSettings, getPhone, setPhone, uploadProfilePhoto, removeProfilePhoto, profilePhotoUrl } from '../../api/endpoints';
import { setThemeMode, themeMode, type ThemeMode } from '../../theme/useThemeMode';
import { ColorPicker } from '../../components/ColorPicker';
import { ACCENTS, accent, setAccent } from '../../theme/accent';
import { SIDE_COLORS, setSideColor, sideColor } from '../../theme/sidebarColor';
import { showToast } from '../../components/Toast';
import { nativeSetLang } from '../../bridge/native';
import { Card, Row, SaveButton, SettingsTitle, errText, styles as shared } from './shared';
import { fieldStyles } from '../plugins/fields';
import { pillFont, rowXs } from '../plugins/pill';
import { PhoneNumberField, type PhoneStatus } from './PhoneNumber';
import { drop, useKept } from '../../lib/kept';

const stylesLocal = stylex.create({
  photo: { display: 'flex', alignItems: 'center', gap: 8 },
  avatar: {
    width: 36, height: 36, borderRadius: '50%', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'var(--rise-avatar)', color: 'var(--rise-white)', fontWeight: 600, flex: 'none',
  },
  img: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
});

// Center square, 256 px JPEG (classic pickPhoto L1841-1861).
function squareJpeg(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const n = Math.min(img.naturalWidth, img.naturalHeight);
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      cv.getContext('2d')?.drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      cv.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
    img.src = url;
  });
}

export function GeneralTab() {
  const { data } = useSettings();
  const fileRef = useRef<HTMLInputElement>(null);
  const mode = themeMode.useStore(s => s.mode);
  const [typed, setPhoneValue] = useKept<string | null>('draft:general/phone', null);
  const [storedPhone, setStoredPhone] = useState<string | null>(null);
  const phone = typed ?? storedPhone ?? '';

  useEffect(() => {
    let alive = true;
    getPhone().then(st => { if (alive) { const to = String((st as unknown as PhoneStatus).to ?? ''); setStoredPhone(to); } })
      .catch(() => { if (alive) setStoredPhone(''); });
    return () => { alive = false; };
  }, []);

  if (!data) return <Spinner label={t('불러오는 중…')} xstyle={shared.state} />;
  return (
    <GeneralForm
      key={`${data.name}|${data.assistant}`}
      name={data.name}
      assistant={data.assistant}
      photo={data.photo}
      lang={data.lang}
      answer={data.answer ?? ''}
      phone={phone}
      storedPhone={storedPhone}
      onPhone={setPhoneValue}
      onPhoneSaved={(st: PhoneStatus) => { setStoredPhone(st.to); drop('draft:general/phone'); }}
      mode={mode}
      fileRef={fileRef}
    />
  );
}

interface FormProps {
  name: string; assistant: string; photo: number; lang: string; answer: string;
  phone: string; storedPhone: string | null; onPhone: (v: string) => void; onPhoneSaved: (st: PhoneStatus) => void;
  mode: ThemeMode; fileRef: React.RefObject<HTMLInputElement | null>;
}

function GeneralForm(p: FormProps) {
  const hl = accent.useStore(s => s.value);
  const side = sideColor.useStore(s => s.value);
  const [name, setName] = useKept('draft:general/name', p.name);   // typed and not saved yet: still here after a visit to another tab
  const [assistant, setAssistant] = useKept('draft:general/assistant', p.assistant);
  const [photo, setPhoto] = useState(p.photo);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const blob = await squareJpeg(file);
      const r = await uploadProfilePhoto(blob);
      setPhoto(r.photo);
      void refreshSettings();
    } catch (e) {
      showToast(t('사진 변경 실패: ') + errText(e));
    }
  };

  const removePhoto = async () => {
    try {
      await removeProfilePhoto();
      setPhoto(0);
      void refreshSettings();
    } catch (e) {
      showToast(t('사진 변경 실패: ') + errText(e));
    }
  };

  const changeLang = (value: string) => {
    if (!isLang(value)) return;
    saveLang(value);
    nativeSetLang(value);
    // The language is fixed per page load: save it on the server, then reload (classic L2012-2013).
    void patchSettings({ lang: value }).catch(() => undefined).finally(() => location.reload());
  };

  const onSave = async () => {
    const a = assistant.trim();
    const n = name.trim();
    if (a && a !== p.assistant) {
      await patchSettings({ assistant: a });
    }
    if (n && n !== p.name) {
      await patchSettings({ name: n });
      showToast(t('이제 이렇게 부름 · ') + n);
    }
    if (p.storedPhone !== null && p.phone !== p.storedPhone) {
      const st = await setPhone({ to: p.phone });
      p.onPhoneSaved(st as unknown as PhoneStatus);
    }
    await refreshSettings();
    drop('draft:general/*');
  };

  return (
    <div>
      <SettingsTitle>General</SettingsTitle>
      <Card>
        <Row label="이름">
          <TextInput label={t('이름')} isLabelHidden size="sm" value={name} onChange={v => setName(v.slice(0, 20))} controlXstyle={fieldStyles.input} />
        </Row>
        <Row label="비서 이름">
          <TextInput label={t('비서 이름')} isLabelHidden size="sm" value={assistant} onChange={v => setAssistant(v.slice(0, 20))} controlXstyle={fieldStyles.input} />
        </Row>
        <Row label="내 휴대폰 번호">
          {p.storedPhone !== null && <PhoneNumberField value={p.phone} onChange={p.onPhone} onSaved={p.onPhoneSaved} />}
        </Row>
        <Row label="프로필 사진">
          <div {...stylex.props(stylesLocal.photo)}>
            <span {...stylex.props(stylesLocal.avatar)} aria-hidden="true">
              {photo ? <img {...stylex.props(stylesLocal.img)} src={profilePhotoUrl(photo)} alt="" /> : [...p.name][0] ?? '?'}
            </span>
            <Button variant="secondary" size="sm" label={t('바꾸기')} xstyle={rowXs.secondary} style={pillFont} onClick={() => p.fileRef.current?.click()} />
            {photo > 0 && <Button variant="secondary" size="sm" label={t('지우기')} xstyle={rowXs.secondary} style={pillFont} onClick={() => void removePhoto()} />}
            <input
              ref={p.fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={e => { void pickPhoto(e.target.files?.[0]); e.target.value = ''; }}
            />
          </div>
        </Row>
        <Row label="언어">
          <Selector
            label={t('언어')}
            isLabelHidden
            size="sm"
            value={LANG}
            options={LANGS.map(v => ({ value: v, label: LANG_NAMES[v] }))}
            onChange={changeLang}
            controlXstyle={fieldStyles.select}
          />
        </Row>
        <Row label="답변 언어">
          <Selector
            label={t('답변 언어')}
            isLabelHidden
            size="sm"
            value={isLang(p.answer) ? p.answer : 'same'}
            options={[{ value: 'same', label: t('화면 언어와 같게') }, ...LANGS.map(v => ({ value: v, label: LANG_NAMES[v] }))]}
            onChange={v => void patchSettings({ answer: v === 'same' ? '' : v }).then(() => refreshSettings()).catch(() => undefined)}
            controlXstyle={fieldStyles.select}
          />
        </Row>
        <FollowUpRow />
        <AppBehaviorRows />
        <Row label="테마">
          <Selector
            label={t('테마')}
            isLabelHidden
            size="sm"
            value={p.mode}
            options={[{ value: 'system', label: t('시스템') }, { value: 'light', label: t('라이트') }, { value: 'dark', label: t('다크') }]}
            onChange={v => setThemeMode(v as ThemeMode)}
            controlXstyle={fieldStyles.select}
          />
        </Row>
        <Row label="강조 색">
          <ColorPicker label={t('강조 색')} value={hl} presets={ACCENTS} onPick={setAccent} />
        </Row>
        <Row label="왼쪽 메뉴 색">
          <ColorPicker label={t('왼쪽 메뉴 색')} value={side} presets={SIDE_COLORS} onPick={setSideColor} />
        </Row>
      </Card>
      <SaveButton onSave={onSave} />
    </div>
  );
}


// Codex Settings > General > "Follow-up behavior": what a message sent while an answer runs does. Saved at once.
function FollowUpRow() {
  const mode = shellSettings.useStore(x => (x.data?.followUp === 'steer' ? 'steer' : 'queue'));
  const help = t('{appName} 실행 중 후속 요청을 대기열에 추가하거나 현재 작업을 조정합니다. {key} 키를 누르면 메시지 하나에 대해 반대 동작이 수행됩니다.')
    .replace('{appName}', shellSettings.get().data?.assistant || BRAND).replace('{key}', keyLabel('⌘⇧Enter'));
  return (
    <Row label="후속 메시지 처리 방식" small={help}>
      <Selector
        label={t('후속 메시지 처리 방식')}
        isLabelHidden
        size="sm"
        value={mode}
        options={[{ value: 'queue', label: t('대기열에 추가') }, { value: 'steer', label: t('현재 작업 조정') }]}
        onChange={v => void patchSettings({ followUp: v }).then(() => refreshSettings()).catch(() => showToast(t('후속 메시지 처리 방식을 저장하지 못했습니다')))}
        controlXstyle={fieldStyles.select}
      />
    </Row>
  );
}

// Codex Settings > General: keep the computer awake while an answer runs (Mac and Windows apps), and archive chats nobody
// touched for a while (checked when the chat list loads, not on a timer). Both saved at once.
function AppBehaviorRows() {
  const awake = shellSettings.useStore(x => !!x.data?.keepAwake);
  const days = shellSettings.useStore(x => x.data?.autoArchiveDays ?? 0);
  const save = (body: Record<string, unknown>) => void patchSettings(body).then(() => refreshSettings()).catch(() => showToast(t('저장 실패')));
  return (
    <>
      <Row label="실행 중 절전 모드 방지">
        <Switch label={t('실행 중 절전 모드 방지')} isLabelHidden value={awake} onChange={on => save({ keepAwake: on })} />
      </Row>
      <Row label="비활성 채팅 자동 보관">
        <Selector label={t('비활성 채팅 자동 보관')} isLabelHidden size="sm" value={String(days)}
          options={[{ value: '0', label: t('끔') }, { value: '7', label: t('7일 후') }, { value: '30', label: t('30일 후') }, { value: '90', label: t('90일 후') }]}
          onChange={v => save({ autoArchiveDays: Number(v) })} controlXstyle={fieldStyles.select} />
      </Row>
    </>
  );
}
