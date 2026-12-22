// Korean, Japanese and Chinese beside the English display font ("TopG Display", styles/global.css). That font is wide and all
// capitals, so letters of these languages at the same size looked much smaller. Here the same family gets the system's own
// font for those letters, drawn larger; English sizes do not change and nothing is downloaded.
// One weight range for every face (100 900, as the English one): faces with different ranges are not combined, and the
// English letters would fall back to the system font.
import { LANG } from '../config';

const SCALE = '116%';
const FONTS = {
  ko: ['AppleSDGothicNeo-Medium', 'Apple SD Gothic Neo Medium', 'Apple SD Gothic Neo', 'Malgun Gothic'],
  ja: ['HiraginoSans-W4', 'Hiragino Sans W4', 'Hiragino Sans', 'Yu Gothic UI', 'Yu Gothic Medium', 'Meiryo'],
  zh: ['PingFangSC-Medium', 'PingFang SC Medium', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei'],
};
const face = (fonts: string[], range: string): string =>
  `@font-face{font-family:"TopG Display";src:${fonts.map(f => `local("${f}")`).join(',')};font-weight:100 900;size-adjust:${SCALE};unicode-range:${range}}`;

export function addDisplayFonts(): void {
  const el = document.createElement('style');
  el.textContent = face(FONTS.ko, 'U+1100-11FF,U+3130-318F,U+AC00-D7A3')
    + face(FONTS.ja, 'U+3040-30FF,U+31F0-31FF')
    + face(LANG === 'ja' ? FONTS.ja : LANG === 'ko' ? FONTS.ko : FONTS.zh, 'U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF');   // shared characters: each language draws them its own way
  document.head.append(el);
}
