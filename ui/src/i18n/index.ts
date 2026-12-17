import {EN, KO_TITLES} from './dictionary';
import {EN_EXTRA} from './extra';
import {TABLES} from './langs';
import {KO, LANG, LOCALE, type Lang} from '../config';

// t(source): the classic convention. Korean sources are the keys in code; English-source markup strings map through
// KO_TITLES when the language is Korean. Unknown strings pass through unchanged.
//   Korean UI: KO_TITLES[source] ?? source        English UI: EN[source] ?? source
//   Any other language: the English text looked up in that language's table (langs/<code>.ts, keyed by the English
//   text); a string the table does not have yet is shown in English.
// Language changes reload the page (as classic does), so the language is fixed for one page load.
const table: Record<string, string> | undefined = TABLES[LANG];
const english = (source: string): string => EN[source] ?? EN_EXTRA[source] ?? source;

export function t(source: string): string {
  if (KO) return KO_TITLES[source] ?? source;
  const en = english(source);
  return table ? (table[en] ?? en) : en;
}

// Pick the Korean or English text in one place: pick(ko, en). Other languages translate the English one.
export function pick<T>(ko: T, en: T): T {
  if (KO) return ko;
  return (table && typeof en === 'string' ? (table[en] ?? en) : en) as T;
}

// Fill {name} placeholders: fillVars('{n} steps', { n: 3 }) gives '3 steps'.
export function fillVars(s: string, vars: Record<string, string | number>): string {
  let out = s;
  for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

// pickf(ko, en, vars): pick() for a template with {name} placeholders. Korean is shown as written; other languages
// look up the English template (the table key) and then fill the placeholders.
export function pickf(ko: string, en: string, vars: Record<string, string | number> = {}): string {
  return fillVars(KO ? ko : (table?.[en] ?? en), vars);
}

export {LANG, KO, LOCALE};

// Persist the language choice; the caller then reloads (the native shell is told through bridge/native.ts).
export function saveLang(value: Lang): void {
  try { localStorage.setItem('rise-lang', value); } catch { /* no storage */ }
}
