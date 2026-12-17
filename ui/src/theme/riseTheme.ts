import {defineTheme} from '@astryxdesign/core/theme';
import {neutralTheme} from '@astryxdesign/theme-neutral';

// Classic RISE colours (brain/rise/index.html :root and :root[data-theme=dark]) mapped onto Astryx tokens.
// Each value is [light, dark]. This is the ONLY place colours are defined; screens use Astryx tokens.
export const riseTheme = defineTheme({
  name: 'rise',
  extends: neutralTheme,
  // Classic colours with no Astryx token. Read as var(--rise-*) in screen styles.
  localTokens: {
    '--rise-bubble': ['#f2f2f4', '#171719'],                  // user message bubble (Antigravity-measured: #171719)
    '--rise-card-line': ['rgba(0,0,0,.08)', '#171719'],       // 1 px edge of the inset main card and floating cards
    '--rise-composer': ['#ffffff', '#151519'],                // message box fill (Antigravity-measured #131317-#151519)
    '--rise-composer-line': ['rgba(0,0,0,.10)', '#1f1f23'],   // message box edge
    '--rise-composer-strip': ['#f4f4f6', '#0f0f13'],          // context strip behind the box (new conversation)
    '--rise-selected': ['#e6e6ea', '#272729'],                // selected row / segmented choice
    '--rise-code': ['#f6f6f7', '#111114'],                    // classic --code
    '--rise-skill': ['#0969da', '#6cb6ff'],                   // classic --skill
    '--rise-skill-bg': ['rgba(9,105,218,.12)', 'rgba(108,182,255,.16)'], // classic --skill-bg
    // Classic --shadow and --pop are shadows. light-dark() takes colours only, so the theme holds the INK of each shadow
    // and the screen writes the geometry: '0 2px 12px var(--rise-shadow-ink), 0 0 0 1px var(--rise-ring-ink)'.
    // Dark mode has no shadow ink (alpha 0 = classic dark --shadow:none).
    '--rise-shadow-ink': ['rgba(0,0,0,.06)', 'rgba(0,0,0,0)'],
    '--rise-ring-ink': ['rgba(0,0,0,.04)', 'rgba(0,0,0,0)'],
    '--rise-pop-ink': ['rgba(0,0,0,.14)', 'rgba(0,0,0,.5)'],
    '--rise-pop-ring-ink': ['rgba(0,0,0,.06)', 'rgba(255,255,255,.06)'],
    '--rise-warn': ['#f76b15', '#f76b15'],                    // classic usage bar 60-84 % (orange, Lava Orange)
    '--rise-ok': ['#10a37f', '#10a37f'],                      // classic usage bar under 60 % and the "on" dots
    // Attachment icon by file type (classic fileColor, L832-833)
    '--rise-file-pdf': ['#f93a37', '#f93a37'],
    '--rise-file-doc': ['#2b7fff', '#2b7fff'],
    '--rise-file-sheet': ['#10a37f', '#10a37f'],
    '--rise-file-slide': ['#ff8a00', '#ff8a00'],
    '--rise-file-media': ['#a855f7', '#a855f7'],
    '--rise-file-other': ['#8e8e8e', '#8e8e8e'],
    '--rise-logo-tile': ['#ffffff', '#ffffff'],               // classic .pl-ic: white tile in both themes so the logos read
    '--rise-avatar': ['#5b4bd6', '#5b4bd6'],                  // classic .me-av fill (index.html L311, L316)
    '--rise-white': ['#ffffff', '#ffffff'],                   // classic #fff labels on solid fills
    '--rise-swatch-ring': ['rgba(0,0,0,.12)', 'rgba(0,0,0,.12)'],  // classic .hl-pick ring
    '--rise-av-claude-bg': ['#f5ede6', '#3a2a22'],           // classic .av-claude (index.html L268-269)
    '--rise-av-claude-ink': ['#d97757', '#d97757'],
    '--rise-av-gpt-bg': ['#0d0d0d', '#ffffff'],              // classic .av-gpt
    '--rise-av-gpt-ink': ['#ffffff', '#0d0d0d'],
    '--rise-status-ok': ['#2e9e5b', '#2e9e5b'],              // classic .ph-status dots (index.html L436)
    '--rise-status-bad': ['#d64545', '#d64545'],
    '--rise-status-wait': ['#e0a020', '#e0a020'],
    '--rise-status-off': ['#9aa0a6', '#9aa0a6'],
    '--rise-danger': ['#d5001c', '#d5001c'],                  // classic --danger (index.html L203): the red of .btn-s.danger and .pill.danger
    '--rise-on-danger': ['#ffffff', '#ffffff'],               // classic label on a danger button (#fff, !important)
    '--rise-logo-ring': ['rgba(0,0,0,.08)', 'rgba(0,0,0,.08)'],  // classic .pl-ic inset ring
    '--rise-logo-ink': ['#555555', '#555555'],                // classic .pl-ic icon colour
    '--rise-scrim': ['rgba(0,0,0,.2)', 'rgba(0,0,0,.2)'],     // narrow-screen sidebar scrim (classic)
    '--rise-vm-bg': ['#000000', '#000000'],                   // classic .vwrap: black behind the Computer view
    // Onboarding forces the classic dark look whatever the theme is (classic .ob, index.html L546). Used only inside OnboardingPage.
    '--rise-ob-bg': ['#0a0a0a', '#0a0a0a'],
    '--rise-ob-card': ['#121212', '#121212'],
    '--rise-ob-hover': ['#171717', '#171717'],
    '--rise-ob-bubble': ['#1b1b1b', '#1b1b1b'],
    '--rise-ob-fg': ['#f3f3f3', '#f3f3f3'],
    '--rise-ob-mute': ['#8b8b8b', '#8b8b8b'],
    '--rise-ob-line': ['#262626', '#262626'],
    '--rise-ob-line-strong': ['#3a3a3a', '#3a3a3a'],
  },
  tokens: {
    '--color-background-body': ['#f0f0f2', '#121214'],       // window chrome and sidebar (Antigravity-measured #121214)
    '--color-background-surface': ['#ffffff', '#0b0b0d'],    // the inset main card (Antigravity-measured #0b0b0d)
    '--color-background-card': ['#ffffff', '#151519'],       // cards and boxes on the main card
    '--color-background-popover': ['#ffffff', '#1a1a1d'],    // menus and popovers
    '--color-background-muted': ['#ececef', '#202023'],      // hover
    '--color-text-primary': ['#18181b', '#e2e2e4'],          // main text
    '--color-text-secondary': ['#6b6b73', '#8b8a91'],        // muted text (Antigravity-measured #8b8a91)
    '--color-icon-primary': ['#18181b', '#e2e2e4'],
    '--color-icon-secondary': ['#6b6b73', '#8b8a91'],
    '--color-border': ['#e4e4e7', '#1f1f23'],                // lines
    '--color-border-emphasized': ['#d4d4d8', '#2c2c31'],
    '--color-accent': ['#18181b', '#f4f4f5'],                // solid buttons (the white round send button in dark)
    '--color-on-accent': ['#ffffff', '#0b0b0d'],
    '--color-text-accent': ['#18181b', '#e2e2e4'],
    '--color-icon-accent': ['#18181b', '#e2e2e4'],
    '--color-error': ['#d5001c', '#d5001c'],                 // classic --danger: #d5001c in both themes (index.html L510, :root override)
    '--color-shadow': ['rgba(0,0,0,.06)', 'rgba(0,0,0,0)'],  // classic --shadow (none in dark)
    '--color-overlay': ['rgba(0,0,0,.35)', 'rgba(0,0,0,.35)'], // classic .modal-bg (same in both themes)
    '--font-family-body': '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", system-ui, sans-serif',
    '--font-family-heading': '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", system-ui, sans-serif',
    '--font-family-code': 'ui-monospace, Menlo, monospace',
  },
});
