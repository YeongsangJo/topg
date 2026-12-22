#!/usr/bin/env node
// Bridge check: the native shells and the page must agree on every global and every message kind.
//
//   Shell -> page   every window.riseX the Mac app (TOPG.swift) and the Windows app (app-win/*.cs, pagetools.js)
//                   call, and every name the classic page exposes, must be defined in ui/src (bridge/globals.ts).
//   Page -> shell   every kind the classic page posts must be in PageMessage (bridge/native.ts), and the new source
//                   must not post a kind the classic page never posted. Each kind must also have a case in the shells.
//
// Exit code 1 when anything is missing. Run: npm run check:bridge  (from ui/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAC_SHELL = path.join(ROOT, 'app', 'TOPG.swift');
const WIN_DIR = path.join(ROOT, 'app-win');
const CLASSIC = path.join(ROOT, 'brain', 'topg', 'index.html');
const NEW_SRC = path.join(ROOT, 'ui', 'src');
const NATIVE_TS = path.join(NEW_SRC, 'bridge', 'native.ts');

const read = f => fs.readFileSync(f, 'utf8');
const lines = s => s.split('\n');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const failures = [];
const fail = msg => failures.push(msg);

// ---- 1. identifiers the shells call -------------------------------------------------------------------------
const shellCalls = new Map(); // name -> Set(where)
const note = (name, where) => {
  if (!shellCalls.has(name)) shellCalls.set(name, new Set());
  shellCalls.get(name).add(where);
};

const macLines = lines(read(MAC_SHELL));
macLines.forEach((l, i) => {
  if (!/evaluateJavaScript|webView\.|web\.evaluate/.test(l)) return;
  for (const m of l.matchAll(/\b(rise[A-Z][A-Za-z]*)\b/g)) note(m[1], `TOPG.swift:${i + 1}`);
});
// Windows: every C# file and pagetools.js
const winFiles = fs.existsSync(WIN_DIR) ? walk(WIN_DIR).filter(f => /\.(cs|js)$/.test(f)) : [];
for (const f of winFiles) {
  lines(read(f)).forEach((l, i) => {
    if (!/Js\(|ExecuteScript|evaluateJavaScript/.test(l)) return;
    for (const m of l.matchAll(/\b(rise[A-Z][A-Za-z]*)\b/g)) note(m[1], `${path.relative(WIN_DIR, f)}:${i + 1}`);
  });
}
// Dynamic call sites are listed, not checked: TOPG.swift codexAsk passes the name in (window.\(js)).
const dynamic = macLines.filter(l => /window\.\\\(js\)/.test(l)).length;

// Names the classic page exposes (window.riseX = ...). The new page must expose all of them too.
const classicSrc = read(CLASSIC);
const classicExposed = new Set([...classicSrc.matchAll(/window\.(rise[A-Z][A-Za-z]*)\s*=(?!=)/g)].map(m => m[1]));
// Names the shells read at load (no call).
const readAtLoad = ['riseOS', 'riseHotkey', 'riseHotkeys'];

const srcFiles = walk(NEW_SRC).filter(f => /\.(ts|tsx)$/.test(f));
const srcText = new Map(srcFiles.map(f => [f, read(f)]));
const defined = new Map(); // name -> file:line
for (const [f, s] of srcText) {
  lines(s).forEach((l, i) => {
    for (const m of l.matchAll(/\bwindow\.(rise[A-Z][A-Za-z]*)\s*=(?!=)|\bw\.(rise[A-Z][A-Za-z]*)\s*=(?!=)|defineProperty\(window,\s*'(rise[A-Z][A-Za-z]*)'/g)) {
      defined.set(m[1] ?? m[2] ?? m[3], `${path.relative(ROOT, f)}:${i + 1}`);
    }
  });
}
const readInSrc = new Set();
for (const [, s] of srcText) for (const n of readAtLoad) if (new RegExp(`window\\.${n}\\b`).test(s)) readInSrc.add(n);

const identRows = [];
const allNames = new Set([...shellCalls.keys(), ...classicExposed]);
for (const name of [...allNames].sort()) {
  const where = [...(shellCalls.get(name) ?? [])];
  const ok = defined.has(name);
  identRows.push({ name, shell: where.slice(0, 2).join(', ') + (where.length > 2 ? ` +${where.length - 2}` : '') || '-', classic: classicExposed.has(name) ? 'yes' : '-', src: ok ? defined.get(name) : 'MISSING' });
  if (!ok) fail(`global ${name} is called by a shell (${where[0]}) or exposed by classic, but ui/src does not define it`);
}
for (const n of readAtLoad) {
  if (!readInSrc.has(n)) fail(`${n} is set by the shells before load and must be read in ui/src`);
}

// ---- 2. message kinds the page posts ------------------------------------------------------------------------
const classicKinds = new Set();
classicSrc.split('\n').forEach(l => {
  if (/postMessage/.test(l) || /const note = \{ kind:/.test(l)) for (const m of l.matchAll(/kind:\s*"(\w+)"/g)) classicKinds.add(m[1]);
});
// macRun posts the event type itself: kinds mac, browser, codex (classic onEvent L2212-2215).
if (/kind:e\.type/.test(classicSrc)) ['mac', 'browser', 'codex'].forEach(k => classicKinds.add(k));

const nativeText = read(NATIVE_TS);
const unionBlock = nativeText.match(/export type PageMessage\s*=([\s\S]*?);\s*\n/);
const newKinds = new Set(unionBlock ? [...unionBlock[1].matchAll(/kind:\s*'(\w+)'|kind:\s*'(\w+)'\s*\|/g)].flatMap(m => (m[1] ?? m[2] ? [m[1] ?? m[2]] : [])) : []);
// Also kinds in the union written as: kind: 'mac' | 'browser' | 'codex'
if (unionBlock) for (const m of unionBlock[1].matchAll(/kind:\s*((?:'\w+'\s*\|?\s*)+)/g)) for (const k of m[1].matchAll(/'(\w+)'/g)) newKinds.add(k[1]);

// Kinds the new source actually posts (outside native.ts): postNative({ kind: '...' }) and kind: e.type style.
const postedBySrc = new Map();
for (const [f, s] of srcText) {
  if (f === NATIVE_TS) continue;
  lines(s).forEach((l, i) => {
    for (const m of l.matchAll(/postNative\(\{\s*kind:\s*'(\w+)'/g)) postedBySrc.set(m[1], `${path.relative(ROOT, f)}:${i + 1}`);
  });
}
for (const [k, where] of postedBySrc) if (!newKinds.has(k)) fail(`${where} posts kind '${k}' that PageMessage does not declare`);

// Shell handling: Mac switch cases and Windows switch cases (explicit), plus default branches.
const macCases = new Set([...read(MAC_SHELL).matchAll(/case "(\w+)"/g)].map(m => m[1]));
const macHasDefault = /default:\s*notify\(d\)/.test(read(MAC_SHELL));
const winMainCases = new Set();
const winMain = path.join(WIN_DIR, 'MainForm.cs');
if (fs.existsSync(winMain)) for (const m of read(winMain).matchAll(/case "(\w+)"/g)) winMainCases.add(m[1]);

const kindRows = [];
const kinds = new Set([...classicKinds, ...newKinds]);
for (const k of [...kinds].sort()) {
  const inClassic = classicKinds.has(k), inSrc = newKinds.has(k);
  const mac = macCases.has(k) ? 'case' : (macHasDefault && inClassic ? 'default' : '-');
  const win = winMainCases.has(k) ? 'case' : '-';
  kindRows.push({ kind: k, classic: inClassic ? 'posts' : '-', src: inSrc ? 'declared' : 'MISSING', mac, win });
  if (inClassic && !inSrc) fail(`classic page posts kind '${k}' and ui/src/bridge/native.ts does not declare it`);
  // A kind only the new screens post (no classic page for it) must have an explicit case in both shells.
  if (!inClassic && inSrc && !(macCases.has(k) && winMainCases.has(k))) fail(`ui/src declares kind '${k}' that the classic page never posts and a shell does not handle`);
  if (inClassic && mac === '-') fail(`kind '${k}' has no handler in the Mac shell`);
}
const shellOnlyKinds = [...winMainCases].filter(k => !classicKinds.has(k)).sort();

// ---- report ---------------------------------------------------------------------------------------------------
const table = (rows, cols) => {
  const w = cols.map(c => Math.max(c.length, ...rows.map(r => String(r[c] ?? '').length)));
  const head = cols.map((c, i) => c.padEnd(w[i])).join('  ');
  const body = rows.map(r => cols.map((c, i) => String(r[c] ?? '').padEnd(w[i])).join('  '));
  return [head, ...w.map(n => '-'.repeat(n)).join('  ').split('\n'), ...body].join('\n');
};
console.log('check-bridge: shell globals and page message kinds vs ui/src\n');
console.log('Globals (shell-called or classic-exposed):');
console.log(table(identRows, ['name', 'shell', 'classic', 'src']));
console.log(`\n(${dynamic} dynamic call site(s) in TOPG.swift codexAsk are not checked by name.)`);
console.log('\nPage message kinds (page -> shell):');
console.log(table(kindRows, ['kind', 'classic', 'src', 'mac', 'win']));
console.log(`\nWindows handles kinds the classic page never posts (informational): ${shellOnlyKinds.join(', ') || '-'}`);
console.log(`Mac default branch (notify) handles unmatched kinds: ${macHasDefault ? 'yes' : 'no'}`);
if (failures.length) {
  console.log('\nFAIL');
  for (const f of failures) console.log(' - ' + f);
  process.exit(1);
}
console.log('\nOK: every shell-called global and every page message kind is defined in ui/src.');
