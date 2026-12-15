import { MESSAGES } from './messages';
import { num } from './format';
import { LOCALE } from './lang';
import type { Lang } from './lang';
import type { Catalog, LText, Variant } from './types';

export type { LText } from './types';
export { DEFAULT_LANG, LANGS, LANG_NAME, LOCALE, detectLang, isLang, langFromAcceptLanguage, parseLang } from './lang';
export type { Lang } from './lang';

export type MsgKey = keyof typeof MESSAGES;

type Source<V> = V extends string ? V : V extends { readonly other: infer O } ? O : never;
type Names<S> = S extends `${string}{${infer P}}${infer Rest}` ? P | Names<Rest> : never;

/** Noms des marqueurs `{nom}` du texte français de la clé : ils deviennent des paramètres obligatoires. */
export type ParamNames<K extends MsgKey> = Names<Source<(typeof MESSAGES)[K]['fr']>>;

/** Valeur de paramètre : texte, nombre (formaté selon la langue), texte bilingue ou message imbriqué. */
export type Param = string | number | LText | Msg;

/** Valeur d’affichage : texte brut, nombre, texte bilingue statique ou message structuré. */
export type Txt = Param;

/** Message structuré et indépendant de la langue : il est rendu au moment de l’affichage (ou de l’envoi au modèle). */
export interface Msg {
  readonly k: MsgKey;
  readonly p?: { readonly [name: string]: Param };
}

export type Params<K extends MsgKey> = { readonly [P in ParamNames<K>]: Param };
export type Args<K extends MsgKey> = [ParamNames<K>] extends [never] ? [params?: undefined] : [params: Params<K>];

const CATALOG: Catalog = MESSAGES;
const pluralRules = new Map<Lang, Intl.PluralRules>();

function pick(lang: Lang, v: Variant, p: Msg['p']): string {
  if (typeof v === 'string') return v;
  const n = p?.n;
  if (typeof n !== 'number') return v.other;
  let rules = pluralRules.get(lang);
  if (!rules) {
    rules = new Intl.PluralRules(LOCALE[lang]);
    pluralRules.set(lang, rules);
  }
  return rules.select(n) === 'one' ? v.one : v.other;
}

function translate(lang: Lang, key: string, p: Msg['p']): string {
  const entry = CATALOG[key];
  if (!entry) return key;
  const template = pick(lang, entry[lang], p);
  if (!p) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in p ? tx(lang, p[name]) : whole));
}

/** Rend n’importe quelle valeur textuelle de l’application dans la langue demandée. */
export function tx(lang: Lang, v: Param | null | undefined): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return num(lang, v);
  if ('k' in v) return translate(lang, v.k, v.p);
  return v[lang];
}

/** Traduit une clé du catalogue ; les paramètres sont vérifiés à la compilation. */
export function t<K extends MsgKey>(lang: Lang, key: K, ...args: Args<K>): string {
  return translate(lang, key, args[0]);
}

/** Construit un message structuré (stockable dans l’état de la simulation, rendu plus tard). */
export function m<K extends MsgKey>(key: K, ...args: Args<K>): Msg {
  const p = args[0];
  return p ? { k: key, p } : { k: key };
}

/** Texte bilingue statique. */
export const lt = (fr: string, en: string): LText => ({ fr, en });

export const isMsg = (v: unknown): v is Msg => typeof v === 'object' && v !== null && 'k' in v;

/** Erreur à message structuré : l’interface l’affiche dans sa langue ; le texte brut (français) sert aux traces et aux tests. */
export class MsgError extends Error {
  readonly msg: Msg;
  constructor(msg: Msg) {
    super(translate('fr', msg.k, msg.p));
    this.name = 'MsgError';
    this.msg = msg;
  }
}

export const hasKey = (key: string): key is MsgKey => key in CATALOG;

/** Traduction à clé dynamique (rare) : renvoie la clé elle-même si elle est absente. */
export function tDyn(lang: Lang, key: string, p?: Msg['p']): string {
  return translate(lang, key, p);
}

export { MESSAGES } from './messages';
export { formatFor } from './format';
export type { Format } from './format';
