// First-run guide (classic onboarding(), index.html L1542-1560). Opens once per page load when settings say onboarded is
// false (classic L1529-1530). Checking: the address #/onboarding opens it without saving anything, so the owner's
// settings stay as they are; leaving the address (or the last button) returns to the chat.
// Mount <OnboardingPage /> once in the shell. It draws nothing when the guide is not open.
import * as stylex from '@stylexjs/stylex';
import { useEffect, type CSSProperties } from 'react';
import { settings } from '../state/settings';
import { routes } from '../state/route';
import { t } from '../i18n';
import { ob, openOnboarding, obSteps } from './onboarding/state';
import { StepBody } from './onboarding/steps';
import { ObKicker } from './onboarding/parts';
import { obPlaceAnswer } from './onboarding/actions';
import { useShellEvent } from '../bridge/useShellEvent';

const s = stylex.create({
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 90,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    paddingBlock: 24,
    paddingInline: 16,
    overflowX: 'hidden',
    overflowY: 'auto',
    backgroundColor: 'var(--color-background-body)',
    color: 'var(--color-text-primary)',
  },
  card: {
    width: 'min(620px, 100%)',
    marginTop: 'auto',
    marginBottom: 'auto',
    marginLeft: 'auto',
    marginRight: 'auto',
    borderLeftWidth: 2, borderLeftStyle: 'solid', borderLeftColor: 'var(--hl)',   // classic .ob-card border-left
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 30,
    paddingRight: 0,
    boxSizing: 'border-box',
    minWidth: 0,
    '@media (max-width: 560px)': { paddingLeft: 18 },
  },
});

// Classic .ob forces its own dark look whatever the app theme is (index.html L546). The palette is in riseTheme.ts (--rise-ob-*);
// the tokens are redefined on this element only, so the card, options and fields below pick them up through var().
const CLASSIC_DARK = {
  '--color-background-body': 'var(--rise-ob-bg)',
  '--color-background-surface': 'var(--rise-ob-bg)',
  '--color-background-card': 'var(--rise-ob-card)',
  '--color-background-muted': 'var(--rise-ob-hover)',
  '--color-text-primary': 'var(--rise-ob-fg)',
  '--color-text-secondary': 'var(--rise-ob-mute)',
  '--color-border': 'var(--rise-ob-line)',
  '--color-border-default': 'var(--rise-ob-line-strong)',
  '--color-border-emphasized': 'var(--rise-ob-line-strong)',
  '--color-icon-secondary': 'var(--rise-ob-mute)',
  '--rise-bubble': 'var(--rise-ob-bubble)',
  colorScheme: 'dark',
} as CSSProperties;

export function OnboardingPage() {
  const data = settings.useStore(x => x.data);
  const route = routes.useStore(x => x.route);
  const st = ob.useStore(x => x);
  const checking = route === 'onboarding';
  useShellEvent('risePlace', obPlaceAnswer);   // the app's answer about the app folder and vault (place step)

  useEffect(() => {
    const cur = ob.get();
    if (checking) {
      if (!(cur.active && cur.preview)) openOnboarding(data, true);
      return;
    }
    if (cur.active && cur.preview) {   // the address left the check: close the card
      ob.set({ active: false, preview: false });
      return;
    }
    if (data && !data.onboarded && !cur.started) openOnboarding(data, false);
  }, [checking, data]);

  if (!st.active) return null;
  const steps = obSteps(st);
  const index = steps.indexOf(st.step);
  return (
    <div {...stylex.props(s.overlay)} style={CLASSIC_DARK} role="dialog" aria-modal="true" aria-label={t('처음 안내')}>
      <div {...stylex.props(s.card)}>
        {st.step !== 'welcome' && <ObKicker index={index} last={steps.length - 1} />}
        <StepBody st={st} />
      </div>
    </div>
  );
}
