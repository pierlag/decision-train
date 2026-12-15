import type { Lang } from './lang';
import { LOCALE } from './lang';

const NB = '\u00a0';
const NNB = '\u202f';

const numberFormats = new Map<string, Intl.NumberFormat>();

function numberFormat(lang: Lang, min: number, max: number): Intl.NumberFormat {
  const key = `${lang}:${min}:${max}`;
  let nf = numberFormats.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: min, maximumFractionDigits: max });
    numberFormats.set(key, nf);
  }
  return nf;
}

/** Nombre entier arrondi, avec séparateur de milliers de la langue. */
export const int = (lang: Lang, n: number): string => numberFormat(lang, 0, 0).format(Math.round(n));

/** Nombre décimal à `digits` décimales exactement (virgule en français, point en anglais). */
export const dec = (lang: Lang, n: number, digits = 1): string => numberFormat(lang, digits, digits).format(n);

/** Nombre libre : jusqu’à 2 décimales, sans zéros inutiles (valeur des paramètres de messages). */
export const num = (lang: Lang, n: number): string => numberFormat(lang, 0, 2).format(n);

/** Pourcentage : « 12 % » en français (espace fine insécable), « 12% » en anglais. */
export function pct(lang: Lang, x: number, digits = 0): string {
  return `${digits ? dec(lang, x, digits) : int(lang, x)}${lang === 'fr' ? NNB : ''}%`;
}

/** Durée lisible : « 42 s », « 1 min 05 s », « 1 h 02 min ». Les unités sont identiques dans les deux langues. */
export function dur(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}${NB}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}${NB}min${s % 60 ? ` ${String(s % 60).padStart(2, '0')}${NB}s` : ''}`;
  return `${Math.floor(m / 60)}${NB}h ${String(m % 60).padStart(2, '0')}${NB}min`;
}

/** Écart à l’horaire : positif = retard. */
export function gap(lang: Lang, seconds: number): string {
  if (Math.abs(seconds) < 5) return lang === 'fr' ? 'à l’heure' : 'on time';
  return `${seconds > 0 ? '+' : '−'}${dur(Math.abs(seconds))}`;
}

/** Latence : « 180 ms », « 1,2 s ». */
export function ms(lang: Lang, value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return value >= 1000 ? `${dec(lang, value / 1000, 1)}${NB}s` : `${Math.round(value)}${NB}ms`;
}

/** Probabilité d’un choix (de 0 à 1) : « 12,34 % », bornée à « < 0,01 % » et « > 99,99 % » ; absente : « Non fourni ». */
export function prob(lang: Lang, p: number | null | undefined): string {
  if (p === null || p === undefined) return lang === 'fr' ? 'Non fourni' : 'Not provided';
  if (p > 0 && p < 0.0001) return `< ${pct(lang, 0.01, 2)}`;
  if (p < 1 && p > 0.9999) return `> ${pct(lang, 99.99, 2)}`;
  return pct(lang, p * 100, 2);
}

export const yesNo = (lang: Lang, v: boolean): string => (lang === 'fr' ? (v ? 'oui' : 'non') : v ? 'yes' : 'no');

/** Liste lisible : « A, B et C » / « A, B and C ». */
export function list(lang: Lang, items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  const word = lang === 'fr' ? 'et' : 'and';
  return `${items.slice(0, -1).join(', ')} ${word} ${items[items.length - 1]}`;
}

/** Formateurs liés à une langue. */
export interface Format {
  readonly lang: Lang;
  int(n: number): string;
  dec(n: number, digits?: number): string;
  num(n: number): string;
  pct(x: number, digits?: number): string;
  dur(seconds: number): string;
  gap(seconds: number): string;
  ms(value: number | null | undefined): string;
  prob(p: number | null | undefined): string;
  yesNo(v: boolean): string;
  list(items: readonly string[]): string;
}

const bound = new Map<Lang, Format>();

export function formatFor(lang: Lang): Format {
  let f = bound.get(lang);
  if (!f) {
    f = {
      lang,
      int: (n) => int(lang, n),
      dec: (n, digits) => dec(lang, n, digits),
      num: (n) => num(lang, n),
      pct: (x, digits) => pct(lang, x, digits),
      dur,
      gap: (s) => gap(lang, s),
      ms: (v) => ms(lang, v),
      prob: (p) => prob(lang, p),
      yesNo: (v) => yesNo(lang, v),
      list: (items) => list(lang, items),
    };
    bound.set(lang, f);
  }
  return f;
}
