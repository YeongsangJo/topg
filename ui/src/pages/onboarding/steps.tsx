// The twelve steps of the first-run card (classic obDraw, index.html L1561-1611). Each step is a title, its body and the
// navigation row. Answers are written through actions.ts and state.ts.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { ob, obSteps, type ObState } from './state';
import { OB_BRAINS, obBrain, fill, particle } from './copy';
import {
  ObTitle, ObOption, ObNav, LangSwitch, Logo, optsStyle, stepsStyle, stepsLiStyle, fieldInputStyle,
  whoStyle, avStyle, avImgStyle, cardKeyStyle, noteStyle,
} from './parts';
import { obBack, obNext, obPickLang, obPickPhoto, obOpenObsidian, obMacPerm, obPickPlace, setPhoneHandle } from './actions';
import { BrainLogin } from '../settings/BrainLogin';
import { cancelLogin } from '../../state/brainLogin';
import { PhoneForm, type PhoneFormHandle } from '../settings/PhoneForm';
import { PluginCard } from '../plugins/PluginCard';
import type { PluginInfo } from '../plugins/types';
import { useBrains, refreshBrains, usePlugins, refreshAfterLogin, recheckGemini } from '../../state/resources';
import { settings } from '../../state/settings';
import { profilePhotoUrl, getInfo, prepareBrain } from '../../api/endpoints';
import { useShellEvent } from '../../bridge/useShellEvent';
import { LANG, pick, t } from '../../i18n';
import { ImportPanel } from '../import/ImportPanel';
import { BRAND, LANGS, LANG_NAMES, isLang } from '../../config';
import { Selector } from '@astryxdesign/core/Selector';

const s = stylex.create({
  field: { marginBottom: 16, minWidth: 0 },
});

// Index and count for the dots (the Mac step exists only in the Mac app).
function position(st: ObState): { index: number; count: number } {
  const list = obSteps(st);
  return { index: list.indexOf(st.step), count: list.length };
}

export function StepBody({ st }: { st: ObState }) {
  const { index, count } = position(st);
  const nav = (p: { back?: boolean; next: string; nextDisabled?: boolean }) => (
    <ObNav count={count} index={index} back={p.back ?? index > 0} next={p.next} nextDisabled={p.nextDisabled} onBack={obBack} onNext={() => void obNext()} />
  );
  switch (st.step) {
    case 'welcome':
      return (
        <>
          <LangSwitch value={LANG} onPick={v => void obPickLang(v)} />
          <Logo />
          <ObTitle welcome>{t('RISE에 오신 걸 환영해요.').replace('RISE', BRAND)}</ObTitle>
          {nav({ back: false, next: t('시작') })}
        </>
      );
    case 'place':
      return <Place st={st} nav={nav} />;
    case 'subs':
      return <Subs st={st} nav={nav} />;
    case 'main':
      return <Main st={st} nav={nav} />;
    case 'login':
      return <Login st={st} nav={nav} />;
    case 'me':
      return <Me st={st} nav={nav} />;
    case 'photo':
      return <Photo st={st} nav={nav} />;
    case 'agent':
      return <Agent st={st} nav={nav} />;
    case 'import':
      return (
        <>
          <ObTitle>{pick('쓰던 대화를 가져오세요.', 'Bring your chats along.')}</ObTitle>
          <div {...stylex.props(s.field)}><ImportPanel preview={st.preview} /></div>
          {nav({ next: t('다음') })}
        </>
      );
    case 'tools':
      return <Tools nav={nav} />;
    case 'obsidian':
      return <Obsidian st={st} nav={nav} />;
    case 'phone':
      return <Phone st={st} nav={nav} />;
    case 'mac':
      return <Mac st={st} nav={nav} />;
    case 'done':
      return (
        <>
          <Logo small />
          <ObTitle>{t('준비 완료')}</ObTitle>
          {nav({ next: t('RISE 시작').replace('RISE', BRAND) })}
        </>
      );
    default:
      return null;
  }
}

type Nav = (p: { back?: boolean; next: string; nextDisabled?: boolean }) => ReactNode;

function Subs({ st, nav }: { st: ObState; nav: Nav }) {
  const toggle = (id: string) => {
    if (!st.preview && !st.subs.includes(id)) void prepareBrain(id).catch(() => undefined);   // picked: its sign-in program starts downloading now
    ob.set(s => ({ subs: s.subs.includes(id) ? s.subs.filter(x => x !== id) : [...s.subs, id] }));
  };
  return (
    <>
      <ObTitle>{t('쓰는 AI를 모두 고르세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        {OB_BRAINS.map(b => {
          const on = st.subs.includes(b.id);
          return (
            <ObOption key={b.id} on={on} icon={b.icon} name={b.name} sub={t(b.plan)} right={on ? '✓' : undefined} onClick={() => toggle(b.id)} />
          );
        })}
      </div>
      {nav({ next: t('다음'), nextDisabled: st.subs.length === 0 })}
    </>
  );
}

function Main({ st, nav }: { st: ObState; nav: Nav }) {
  return (
    <>
      <ObTitle>{t('주로 쓸 AI를 하나 정하세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        {st.subs.map(id => {
          const b = obBrain(id);
          if (!b) return null;
          const on = st.brain === id;
          return (
            <ObOption key={id} on={on} icon={b.icon} name={b.name} sub={t(b.plan)} right={on ? '✓' : undefined} onClick={() => ob.set({ brain: id })} />
          );
        })}
      </div>
      {nav({ next: t('다음'), nextDisabled: !st.subs.includes(st.brain) })}
    </>
  );
}

function Login({ st, nav }: { st: ObState; nav: Nav }) {
  const brains = useBrains();
  // The login state is read when the step is shown (classic obCheck, L1551), not on a timer.
  useEffect(() => { void refreshBrains(); }, []);
  const loggedIn = (id: string): boolean | undefined => brains.data.find(x => x.id === id)?.loggedIn;
  const verifyOf = (id: string): string => String(brains.data.find(x => x.id === id)?.verify ?? '');
  const mainOk = loggedIn(st.brain) === true && !verifyOf(st.brain);
  const mainName = obBrain(st.brain)?.name ?? '';
  return (
    <>
      <ObTitle>{t('구독 계정으로 로그인하세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        {st.subs.map(id => {
          const b = obBrain(id);
          if (!b) return null;
          const ok = loggedIn(id);
          const open = st.loginOpen === id;
          const verify = verifyOf(id);
          const right = ok === true && verify
            ? <span style={{ display: 'flex', gap: 6 }}>
                <Button size="sm" variant="primary" label={t('계정 확인')} onClick={() => window.open(verify, '_blank')} />
                <Button size="sm" variant="secondary" label={t('확인 완료')} onClick={() => void recheckGemini()} />
              </span>
            : ok === true
            ? <span {...stylex.props(cardKeyStyle)}><span>{t('연결 완료 ✓')}</span></span>
            : ok === false
              ? <Button size="sm" variant="primary" label={open ? t('처음부터') : t('로그인')} onClick={() => { cancelLogin(id); ob.set({ loginOpen: '' }); setTimeout(() => ob.set({ loginOpen: id }), 0); }} />
              : brains.error && !brains.loading
                ? <Button size="sm" variant="secondary" label={t('다시 확인')} onClick={() => void refreshBrains()} />   // the check failed: not "checking" forever
                : <span>{t('확인 중…')}</span>;
          return (
            <div key={id}>
              <ObOption icon={b.icon} name={b.name} nameTag={id === st.brain ? ` · ${t('주 두뇌')}` : undefined} sub={t(b.plan)} right={right} />
              {open && (
                <>
                  <p {...stylex.props(noteStyle)}>{t(b.how)}</p>
                  <BrainLogin brainId={id} name={b.name} onDone={() => { ob.set({ loginOpen: '' }); void refreshAfterLogin(); }} />
                </>
              )}
            </div>
          );
        })}
      </div>
      {nav({
        next: mainOk ? t('다음') : fill('{name}에 먼저 로그인하세요', { name: mainName }),
        nextDisabled: !mainOk,
      })}
    </>
  );
}

function Me({ st, nav }: { st: ObState; nav: Nav }) {
  const set = (patch: Partial<ObState['me']>) => ob.set(s => ({ me: { ...s.me, ...patch } }));
  const clip = (v: string, n: number) => v.slice(0, n);
  return (
    <>
      <ObTitle>{t('누구인지 알려 주세요.')}</ObTitle>
      <div {...stylex.props(s.field)}>
        <TextInput label={t('이름')} value={st.me.realname} placeholder={t('예: 김민수')} onChange={v => { set({ realname: clip(v, 20) }); }} controlXstyle={fieldInputStyle} />
      </div>
      <div {...stylex.props(s.field)}>
        <TextInput label={`${t('하는 일')} · ${t('선택')}`} value={st.me.job} placeholder={t('예: 스타트업 대표, 대학생, 디자이너')} onChange={v => set({ job: clip(v, 60) })} controlXstyle={fieldInputStyle} />
      </div>
      <div {...stylex.props(s.field)}>
        <TextInput label={`${t('사는 곳')} · ${t('선택')}`} value={st.me.city} placeholder={t('예: 서울')} onChange={v => set({ city: clip(v, 60) })} controlXstyle={fieldInputStyle} />
      </div>
      <div {...stylex.props(s.field)}>
        <TextArea label={`${t('비서가 알면 좋은 정보')} · ${t('선택')}`} rows={3} value={st.me.notes} placeholder={t('예: 아침형, 답은 짧게, 요즘 이직 준비 중')} onChange={v => set({ notes: v })} />
      </div>
      {nav({ next: t('다음'), nextDisabled: !st.me.realname.trim() })}
    </>
  );
}

function Photo({ st, nav }: { st: ObState; nav: Nav }) {
  const photo = settings.useStore(x => x.data?.photo ?? 0);
  const initial = [...st.me.realname][0] ?? '';
  return (
    <>
      <ObTitle>{t('프로필 사진을 고르세요.')}</ObTitle>
      <div {...stylex.props(whoStyle)}>
        <div {...stylex.props(avStyle)}>
          {photo ? <img src={profilePhotoUrl(photo)} alt="" {...stylex.props(avImgStyle)} /> : <span>{initial}</span>}
        </div>
        <Button label={photo ? t('다른 사진으로') : t('사진 고르기')} variant={photo ? 'secondary' : 'primary'} onClick={obPickPhoto} />
      </div>
      {nav({ next: photo ? t('다음') : t('건너뛰기') })}
    </>
  );
}

function Agent({ st, nav }: { st: ObState; nav: Nav }) {
  return (
    <>
      <ObTitle>{t('비서 이름을 정하세요.')}</ObTitle>
      <div {...stylex.props(s.field)}>
        <TextInput label={t('비서 이름')} value={st.assistant} placeholder={t('예: 자비스, 하루, 모아')} onChange={v => ob.set({ assistant: v.slice(0, 20) })} controlXstyle={fieldInputStyle} />
      </div>
      <div {...stylex.props(s.field)}>
        <Selector
          label={t('답변 언어')}
          value={isLang(st.answer) ? st.answer : 'same'}
          options={[{ value: 'same', label: t('화면 언어와 같게') }, ...LANGS.map(v => ({ value: v, label: LANG_NAMES[v] }))]}
          onChange={v => ob.set({ answer: v === 'same' ? '' : v })}
        />
      </div>
      {nav({ next: t('다음'), nextDisabled: !st.assistant.trim() })}
    </>
  );
}

function Tools({ nav }: { nav: Nav }) {
  const plugins = usePlugins().data as PluginInfo[];
  return (
    <>
      <ObTitle>{t('쓰는 도구를 모두 연결하세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        {plugins.filter(p => !p.noca).map(p => <PluginCard key={p.id} plugin={p} />)}
      </div>
      {nav({ next: t('다음') })}
    </>
  );
}

// Where the app folder and the Obsidian vault live. Each row shows the path and a Change button (a folder picker in the app).
function Place({ st, nav }: { st: ObState; nav: Nav }) {
  const p = st.place;
  const short = (path: string) => (p?.user && p.user.length > 1 && path.startsWith(p.user) && /^[\\/]/.test(path.slice(p.user.length, p.user.length + 1))
    ? `~${path.slice(p.user.length)}` : path);
  const row = (what: 'home' | 'vault', icon: string, name: string, path: string) => (
    <ObOption
      icon={icon}
      name={name}
      sub={short(path)}
      right={p?.moving === what
        ? <span>{t('옮기는 중…')}</span>
        : <Button size="sm" variant="secondary" label={t('바꾸기')} isDisabled={!!p?.moving || st.preview} onClick={() => obPickPlace(what)} />}
    />
  );
  return (
    <>
      <ObTitle>{t('저장 위치를 고르세요.')}</ObTitle>
      {p && (
        <div {...stylex.props(optsStyle)}>
          {row('home', 'folder', fill('{brand} 폴더', { brand: BRAND }), p.home)}
          {row('vault', 'obsidian', 'Obsidian vault', p.vault)}
        </div>
      )}
      {nav({ next: t('다음'), nextDisabled: !p || !!p.moving })}
    </>
  );
}

function Obsidian({ st, nav }: { st: ObState; nav: Nav }) {
  const [vault, setVault] = useState('');
  useEffect(() => {
    let alive = true;
    getInfo().then(i => {
      const v = i.vaultHost || i.vault || '';
      const h = i.hostHome || '';
      if (alive) setVault(h && h.length > 1 && v.startsWith(`${h}/`) ? `~${v.slice(h.length)}` : v);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return (
    <>
      <ObTitle>{t('두 번째 두뇌를 열어 보세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        <ObOption
          on={st.obsidian}
          icon="obsidian"
          name={st.obsidian ? t('연결됨') : t('Obsidian에서 열기')}
          sub={vault}
          right={st.obsidian ? '✓' : undefined}
          onClick={() => void obOpenObsidian()}
        />
      </div>
      {nav({ next: st.obsidian ? t('다음') : t('건너뛰기') })}
    </>
  );
}

function Phone({ st, nav }: { st: ObState; nav: Nav }) {
  const ref = useRef<PhoneFormHandle>(null);
  useEffect(() => {
    setPhoneHandle(ref.current);
    return () => setPhoneHandle(null);
  }, []);
  const name = st.assistant || settings.get().data?.assistant || BRAND;
  return (
    <>
      <ObTitle>{fill('{name}{josa} 전화해요. 받기만 하면 돼요.', { name, josa: particle(name, '이', '가') })}</ObTitle>
      <PhoneForm ref={ref} onboarding />
      {nav({ next: t('다음') })}
    </>
  );
}

function Mac({ st, nav }: { st: ObState; nav: Nav }) {
  useEffect(() => {
    obMacPerm('check');
    const again = () => { if (document.visibilityState === 'visible') obMacPerm('check'); };
    window.addEventListener('focus', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.removeEventListener('focus', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);
  // The shell answers each check (riseMacPerm); the last answer replays if the step is shown again.
  useShellEvent('riseMacPerm', v => ob.set({ macOk: v }), true);
  return (
    <>
      <ObTitle>{t('Mac 조작을 맡기세요.')}</ObTitle>
      <div {...stylex.props(optsStyle)}>
        <ObOption
          on={st.macOk}
          icon="icon_shield"
          name={t('손쉬운 사용')}
          sub={st.macOk ? t('켜짐') : t('시스템 설정에서 직접 켜야 함')}
          right={st.macOk
            ? <span>✓</span>
            : <Button size="sm" variant="primary" label={t('설정 열기')} onClick={() => obMacPerm('open')} />}
        />
      </div>
      {!st.macOk && (
        <ol {...stylex.props(stepsStyle)}>
          <li {...stylex.props(stepsLiStyle)}>{t('설정 열기 누르기')}</li>
          <li {...stylex.props(stepsLiStyle)}>{fill('목록에서 {brand} 켜기', { brand: BRAND })}</li>
          <li {...stylex.props(stepsLiStyle)}>{t('여기로 돌아오기')}</li>
        </ol>
      )}
      {nav({ next: st.macOk ? t('다음') : t('건너뛰기') })}
    </>
  );
}

