// The in-page login terminal for one brain (classic brainLogin L1658-1697). Shared with package F (onboarding).
// The sign-in itself runs in state/brainLogin.ts, so it goes on while another tab is open; this box shows it.
// States: getting the program ready (first time only, a progress bar) → opening → the page is open: the program opens it in the
// browser itself, once, and goes on when the user has signed in; the button here only opens it again → ended: Restart.
import { useEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { t, pick, pickf } from '../../i18n';
import { loginOf, logins, sendLoginCode, setLogin, startLogin, watchLogin } from '../../state/brainLogin';

const styles = stylex.create({
  box: { display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0, padding: '12px 16px', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: 'var(--color-border)' },
  row: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 },
  input: { flex: '1 1 180px', minWidth: 0, maxWidth: 320 },
  state: { fontSize: 13, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere', margin: 0 },
  log: {
    margin: 0, padding: 10, borderRadius: 8, maxHeight: 200, overflow: 'auto', fontSize: 12, whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere', backgroundColor: 'var(--color-background-muted)', fontFamily: 'var(--font-family-code)',
  },
  summary: { fontSize: 13, color: 'var(--color-text-secondary)', cursor: 'pointer' },
});

export interface BrainLoginProps {
  brainId: string;          // 'claude' | 'gpt' | 'gemini'
  name: string;             // display name, for the toast
  onDone?: () => void;      // the brain reports logged in (the socket closed and /api/brains says loggedIn)
}

export function BrainLogin({ brainId, name, onDone }: BrainLoginProps) {
  const { prep, url, log, note, closed, again, code } = logins.useStore(x => loginOf(x, brainId));
  const ready = !!prep?.ready, opens = prep?.opens !== false;
  const needsCode = brainId === 'gemini' || (brainId === 'claude' && (again || !opens));   // ChatGPT, and the page Claude opened itself, finish in the browser
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => watchLogin(brainId, name, () => done.current?.()), [brainId, name]);
  const retry = () => startLogin(brainId, name, () => done.current?.());

  if (!ready) {
    const pct = prep?.total ? Math.floor(prep.done / prep.total * 100) : 0;
    return (
      <div {...stylex.props(styles.box)}>
        {prep?.error ? (
          <>
            <p {...stylex.props(styles.state)}>{pickf('{name} 준비 실패: {why}', 'Could not get {name} ready: {why}', { name, why: prep.error })}</p>
            <div {...stylex.props(styles.row)}><Button variant="secondary" size="sm" label={t('다시 시도')} onClick={retry} /></div>
          </>
        ) : (
          <>
            <ProgressBar label={pickf('{name} 준비하는 중 (처음 한 번만)', 'Getting {name} ready (first time only)', { name })} value={pct} max={100} />
            <p {...stylex.props(styles.state)}>{prep?.total ? `${pct}% · ${Math.round(prep.done / 1e6)} / ${Math.round(prep.total / 1e6)} MB` : '…'}</p>
          </>
        )}
      </div>
    );
  }
  const openPage = () => {
    window.open(url, '_blank', 'noopener');
    setLogin(brainId, { again: true, note: brainId === 'gpt' ? t('브라우저에서 로그인한 뒤 계속을 누르면 돼요') : t('받은 코드를 아래에 붙여 넣으세요') });
  };
  return (
    <div {...stylex.props(styles.box)}>
      {!closed && (
        <div {...stylex.props(styles.row)}>
          {opens && <span {...stylex.props(styles.state)}>{url ? pick('브라우저에 로그인 페이지를 열었어요', 'The sign-in page opened in your browser') : pick('로그인 페이지를 여는 중', 'Opening the sign-in page')}</span>}
          {url && <Button variant={opens ? 'secondary' : 'primary'} size="sm" label={opens ? pick('안 열렸으면 다시 열기', 'No page? Open it again') : t('로그인 페이지 열기')} onClick={openPage} />}
          {!url && !opens && <Button variant="secondary" size="sm" label={t('로그인 페이지 준비 중…')} isDisabled onClick={() => undefined} />}
        </div>
      )}
      {closed && (
        <div {...stylex.props(styles.row)}>
          <Button variant="secondary" size="sm" label={t('다시 시작')} onClick={retry} />
        </div>
      )}
      {needsCode && !closed && (
        <div {...stylex.props(styles.row)}>
          <div {...stylex.props(styles.input)}>
            <TextInput label={t('로그인 후 받은 코드를 붙여 넣으세요')} isLabelHidden size="sm" placeholder={t('로그인 후 받은 코드를 붙여 넣으세요')} value={code} onChange={v => setLogin(brainId, { code: v })}
              onKeyDown={e => { if (e.key === 'Enter') sendLoginCode(brainId); }} />
          </div>
          <Button variant="secondary" size="sm" label={t('연결')} isDisabled={!code.trim()} onClick={() => sendLoginCode(brainId)} />
        </div>
      )}
      {note && <p {...stylex.props(styles.state)}>{note}</p>}
      <Collapsible className="rise-fold" defaultIsOpen={false} trigger={<span {...stylex.props(styles.summary)}>{t('문제가 있으면 진행 화면 보기')}</span>}>
        <pre {...stylex.props(styles.log)}>{log}</pre>
      </Collapsible>
    </div>
  );
}
