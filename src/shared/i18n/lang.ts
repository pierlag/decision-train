/** Langues de l’application. Le français est la langue de référence et le repli par défaut. */
export type Lang = 'fr' | 'en';

export const LANGS: readonly Lang[] = ['fr', 'en'];
export const DEFAULT_LANG: Lang = 'fr';

/** Libellé de chaque langue, dans sa propre langue (jamais traduit). */
export const LANG_NAME: Record<Lang, string> = { fr: 'Français', en: 'English' };

/** Paramètres régionaux utilisés pour les nombres. */
export const LOCALE: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB' };

export const isLang = (v: unknown): v is Lang => v === 'fr' || v === 'en';

/** « fr », « FR », « fr-CA », « en_US »… → langue prise en charge, sinon null. */
export function parseLang(v: unknown): Lang | null {
  if (typeof v !== 'string') return null;
  const base = v.trim().toLowerCase().split(/[-_;,\s]/)[0];
  return base === 'fr' || base === 'en' ? base : null;
}

export interface LangSources {
  /** Valeur de `?lang=` dans l’URL. */
  query?: string | null;
  /** Choix mémorisé par l’utilisateur. */
  stored?: string | null;
  /** Langues préférées du navigateur, par ordre de préférence. */
  languages?: readonly string[] | null;
}

/**
 * Ordre de résolution : paramètre d’URL, choix mémorisé, première langue prise en charge du navigateur, sinon français.
 */
export function detectLang(src: LangSources): Lang {
  const explicit = parseLang(src.query) ?? parseLang(src.stored);
  if (explicit) return explicit;
  for (const candidate of src.languages ?? []) {
    const found = parseLang(candidate);
    if (found) return found;
  }
  return DEFAULT_LANG;
}

/** En-tête HTTP `Accept-Language` → langue prise en charge (la plus prioritaire), sinon null. */
export function langFromAcceptLanguage(header: string | undefined): Lang | null {
  if (!header) return null;
  const ranked = header
    .split(',')
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.map((p) => /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p)?.[1]).find((x) => x !== undefined);
      return { tag, q: q === undefined ? 1 : Number(q), i };
    })
    .filter((x) => x.tag && Number.isFinite(x.q) && x.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { tag } of ranked) {
    const found = parseLang(tag);
    if (found) return found;
  }
  return null;
}
