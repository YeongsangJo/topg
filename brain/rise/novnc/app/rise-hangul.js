// RISE: 한글 조합. 이 컴퓨터의 한글 입력기는 화면(캔버스) 위에서 자모(ㅇ ㅏ ㄴ)를 하나씩 보내므로,
// 여기서 두벌식으로 묶어 완성된 글자(안)를 원격 컴퓨터에 보낸다. 글자가 바뀌면 지우기 + 새 글자.
// x11vnc 는 키맵에 없는 유니코드 키(0x1000000 + 코드)를 스스로 추가한다(-add_keysyms, 기본값).
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const VV = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
const CC = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ',
             'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };
const SPLIT = Object.fromEntries(Object.entries(CC).map(([k, v]) => [v, [k[0], k[1]]]));
const BACKSPACE = 0xff08;

export const isJamo = ch => ch >= 'ㄱ' && ch <= 'ㅣ';
const isVowel = ch => JUNG.includes(ch);

// 한 글자의 상태 {c, v, f} → 화면에 보일 글자
export function show(s) {
  if (s.c && s.v) return String.fromCharCode(0xac00 + (CHO.indexOf(s.c) * 21 + JUNG.indexOf(s.v)) * 28 + Math.max(0, JONG.indexOf(s.f || ' ')));
  return s.c || s.v || '';
}

// 자모 하나를 넣은 결과: { out: [['bs'] | ['ch', 글자] …], stack: 새 글자의 단계들 }
export function feed(stack, ch) {
  const s = stack[stack.length - 1] || null;
  const start = n => ({ out: [['ch', show(n)]], stack: [n] });
  const grow = n => ({ out: [['bs'], ['ch', show(n)]], stack: [...stack, n] });
  if (!s) return start(isVowel(ch) ? { v: ch } : { c: ch });
  if (isVowel(ch)) {
    if (s.c && !s.v) return grow({ c: s.c, v: ch });
    if (s.v && !s.f && VV[s.v + ch]) return grow({ ...s, v: VV[s.v + ch] });
    if (s.c && s.v && s.f) {   // 받침이 다음 글자의 첫소리로 넘어감
      const [keep, move] = SPLIT[s.f] || [null, s.f];
      const prev = { c: s.c, v: s.v, f: keep || undefined };
      const next = { c: move, v: ch };
      return { out: [['bs'], ['ch', show(prev)], ['ch', show(next)]], stack: [{ c: move }, next] };
    }
    return start({ v: ch });
  }
  if (s.c && s.v && !s.f && JONG.includes(ch)) return grow({ ...s, f: ch });
  if (s.c && s.v && s.f && CC[s.f + ch]) return grow({ ...s, f: CC[s.f + ch] });
  return start({ c: ch });
}

export function installHangul(rfb) {
  const send = rfb._keyboard.onkeyevent;   // 원래 보내는 함수 (보기 전용 등은 그 안에서 처리)
  const tap = (ks, code) => { send(ks, code, true); send(ks, code, false); };
  let stack = [];
  const held = new Set();   // 우리가 삼킨 자모 키 (뗄 때도 삼킴)
  rfb._keyboard.onkeyevent = (keysym, code, down) => {
    const ch = keysym > 0x1000000 ? String.fromCodePoint(keysym - 0x1000000) : '';
    if (isJamo(ch)) {
      if (!down) { held.delete(code); return; }
      held.add(code);
      const r = feed(stack, ch);
      stack = r.stack;
      for (const [k, c] of r.out) {
        if (k === 'bs') tap(BACKSPACE, 'Backspace');
        else tap(0x1000000 + c.codePointAt(0), code);
      }
      return;
    }
    if (!down && held.has(code)) { held.delete(code); return; }
    if (keysym === BACKSPACE && down && stack.length) {   // 조합 중 지우기: 마지막 자모만
      stack = stack.slice(0, -1);
      tap(BACKSPACE, 'Backspace');
      if (stack.length) tap(0x1000000 + show(stack[stack.length - 1]).codePointAt(0), code);
      return;
    }
    if (keysym === BACKSPACE && !down) { send(keysym, code, down); return; }
    const modifier = keysym >= 0xffe1 && keysym <= 0xffee;
    if (!modifier && down) stack = [];   // 다른 키를 누르면 조합 끝
    send(keysym, code, down);
  };
}
