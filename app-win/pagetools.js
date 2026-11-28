// TOP G Windows 앱: 오른쪽 패널 브라우저에서 AI가 쓰는 도구 (Mac 앱 RISE.swift의 pageTools와 같음)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SEL = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=option],[role=combobox],[role=textbox],[role=switch],[contenteditable=""],[contenteditable="true"],[onclick]';
const shown = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05; };
const name = el => (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || el.title || el.getAttribute('alt') || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const where = () => `${Math.round(scrollY)} / ${Math.max(0, document.documentElement.scrollHeight - innerHeight)}`;
function pointer() {
  let p = document.querySelector('[data-rise-pointer]');
  if (!p) {
    p = document.createElement('div');
    p.setAttribute('data-rise-pointer', '');
    p.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;transition:left .5s cubic-bezier(.25,.8,.25,1),top .5s cubic-bezier(.25,.8,.25,1);filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))';
    p.style.left = innerWidth / 2 + 'px'; p.style.top = innerHeight / 2 + 'px';
    p.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3v16.5l4.3-4.1 2.8 6.3 2.9-1.3-2.8-6.2H18.2L5 3Z" fill="#0d0d0d" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(p);
    p.getBoundingClientRect();
  }
  return p;
}
async function moveTo(x, y) { const p = pointer(); p.style.left = (x - 5.4) + 'px'; p.style.top = (y - 3.2) + 'px'; await sleep(550); }
function ripple(x, y) {
  const r = document.createElement('div');
  r.style.cssText = `position:fixed;z-index:2147483646;pointer-events:none;left:${x - 16}px;top:${y - 16}px;width:32px;height:32px;border-radius:50%;background:rgba(10,132,255,.35);transition:transform .45s ease-out,opacity .45s ease-out`;
  document.documentElement.appendChild(r);
  requestAnimationFrame(() => { r.style.transform = 'scale(1.9)'; r.style.opacity = '0'; });
  setTimeout(() => r.remove(), 500);
}
function find(id) {
  const el = document.querySelector(`[data-rise-id="${Number(id)}"]`);
  if (!el) throw new Error(`#${id} 요소가 없어요. read로 번호를 다시 받으세요.`);
  return el;
}
async function aim(el) {
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  await sleep(80);
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  await moveTo(x, y);
  return [x, y];
}
const R = {
  read() {
    document.querySelectorAll('[data-rise-id]').forEach(e => e.removeAttribute('data-rise-id'));
    const items = [];
    for (const el of document.querySelectorAll(SEL)) {
      if (items.length >= 300) break;
      if (el.disabled || !shown(el)) continue;
      const n = items.length + 1, tag = el.tagName.toLowerCase();
      el.setAttribute('data-rise-id', n);
      let d = `[${n}] ${el.getAttribute('role') || tag}${tag === 'input' ? ':' + el.type : ''} "${name(el)}"`;
      if (tag === 'a') d += ` -> ${el.href.slice(0, 120)}`;
      if ((tag === 'input' || tag === 'textarea') && el.type !== 'password' && el.value) d += ` 값="${el.value.slice(0, 60)}"`;
      if (tag === 'select') d += ` 선택="${el.selectedOptions[0]?.text || ''}"`;
      if (el.checked) d += ' (체크됨)';
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) d += ' (화면 밖)';
      items.push(d);
    }
    const body = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').trim();
    return `제목: ${document.title}\n주소: ${location.href}\n스크롤: ${where()}\n\n[본문]\n${body.slice(0, 12000)}${body.length > 12000 ? '\n…(이하 생략: scroll 뒤 다시 read)' : ''}\n\n[누를 수 있는 것 ${items.length}개]\n${items.join('\n')}`;
  },
  async click(id) {
    const el = find(id), label = name(el), [x, y] = await aim(el);
    ripple(x, y);
    const o = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new MouseEvent('mousedown', o));
    if (el.focus) el.focus();
    el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o));
    el.click();
    return `#${id} "${label}" 눌렀어요`;
  },
  async type(id, text, submit) {
    const el = find(id), [x, y] = await aim(el);
    ripple(x, y);
    el.focus();
    if (el.tagName === 'SELECT') {
      const opts = [...el.options], opt = opts.find(o => o.text.trim() === text || o.value === text) || opts.find(o => o.text.includes(text));
      if (!opt) throw new Error(`"${text}" 선택지가 없어요: ${opts.map(o => o.text.trim()).join(', ').slice(0, 300)}`);
      el.value = opt.value;
    } else if (el.isContentEditable) {
      document.execCommand('selectAll', false); document.execCommand('insertText', false, text);
    } else {   // 한 글자씩 보이게 입력 (원래 setter로 넣어 React 같은 화면도 알아챔)
      const step = Math.max(1, Math.ceil(text.length / 40));
      const set = v => { const p = Object.getPrototypeOf(el), d = Object.getOwnPropertyDescriptor(p, 'value'); d && d.set ? d.set.call(el, v) : (el.value = v); };
      for (let i = step; i < text.length; i += step) { set(text.slice(0, i)); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(25); }
      set(text);
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (submit) await R.press('Enter', el);
    return `#${id}에 "${text.slice(0, 80)}" 입력했어요${submit ? ' (+ Enter)' : ''}`;
  },
  async press(key, target) {
    const el = target || document.activeElement || document.body;
    const codes = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Space: 32, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, PageDown: 34, PageUp: 33, Home: 36, End: 35 };
    const k = key === 'Space' ? ' ' : key, c = codes[key] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
    const o = { key: k, code: k.length === 1 && k !== ' ' ? 'Key' + k.toUpperCase() : key, keyCode: c, which: c, bubbles: true, cancelable: true };
    const go = el.dispatchEvent(new KeyboardEvent('keydown', o));
    if (k.length === 1 || key === 'Enter') el.dispatchEvent(new KeyboardEvent('keypress', o));
    el.dispatchEvent(new KeyboardEvent('keyup', o));
    if (key === 'Enter' && go && el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
    return `${key} 눌렀어요`;
  },
  async scroll(dy) {
    const before = scrollY;
    await moveTo(innerWidth / 2, innerHeight * (dy > 0 ? 0.7 : 0.3));
    scrollBy({ top: dy, behavior: 'smooth' });
    await sleep(550);
    if (scrollY === before) {   // 창 대신 안쪽 칸이 스크롤되는 페이지
      let e = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      while (e && !(e.scrollHeight > e.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement;
      if (e) { e.scrollBy({ top: dy, behavior: 'smooth' }); await sleep(550); return `안쪽 칸을 스크롤했어요: ${Math.round(e.scrollTop)} / ${e.scrollHeight - e.clientHeight}`; }
    }
    return `스크롤했어요: ${where()}`;
  },
};
