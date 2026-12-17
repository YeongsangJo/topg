// One table per extra language, keyed by the English text (generated from the string list; see i18n/index.ts).
import type {Lang} from '../../config';
import {ES} from './es';
import {PT} from './pt';
import {JA} from './ja';
import {ZH} from './zh';
import {IT} from './it';

export const TABLES: Partial<Record<Lang, Record<string, string>>> = {es: ES, pt: PT, ja: JA, zh: ZH, it: IT};
