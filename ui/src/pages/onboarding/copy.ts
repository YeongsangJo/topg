// Onboarding copy and the brain cards (classic OB_BRAINS, index.html L1531-1538). Keys are the Korean source strings
// (informal 반말) and go through t(). Placeholders in {braces} are filled with fill().
import { t } from '../../i18n';

export interface ObBrain {
  id: 'claude' | 'gpt' | 'gemini';
  name: string;
  plan: string;   // Korean source
  icon: string;   // ICONS key
  how: string;    // Korean source: the login hint shown in the login box (classic keeps this sentence)
}

export const OB_BRAINS: readonly ObBrain[] = [
  {
    id: 'claude', name: 'Claude', plan: 'Claude Pro · Max 구독', icon: 'icon_claude',
    how: "브라우저에 열린 페이지에서 Claude에 로그인하고 승인하세요. 끝나면 저절로 이어져요.",
  },
  {
    id: 'gpt', name: 'ChatGPT', plan: 'ChatGPT Plus · Pro 구독', icon: 'icon_openai',
    how: "브라우저에 열린 페이지에서 ChatGPT에 로그인하고 계속을 누르세요. 끝나면 저절로 이어져요.",
  },
  {
    id: 'gemini', name: 'Gemini', plan: 'Google AI Pro · Ultra 구독', icon: 'icon_gemini',
    how: "브라우저에 열린 페이지에서 Google에 로그인하세요. 코드가 나오면 60초 안에 아래 칸에 붙여 넣고 '연결'을 누르세요.",
  },
];

export const obBrain = (id: string): ObBrain | undefined => OB_BRAINS.find(b => b.id === id);

// t() plus {name}-style placeholders. The Korean key holds the placeholder; the English entry in extra.ts does too.
export function fill(key: string, vars: Record<string, string>): string {
  let s = t(key);
  for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
  return s;
}

// Korean particle for a name (classic josa, L1517): 이 after a final consonant, 가 otherwise.
export function particle(word: string, withFinal: string, without: string): string {
  const c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withFinal : without;
}
