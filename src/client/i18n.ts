import { useSyncExternalStore } from 'react';
import { DEFAULT_LANG, detectLang, formatFor, t as translate, tx as render } from '../shared/i18n';
import type { Args, Format, Lang, MsgKey, Param } from '../shared/i18n';
import { createStore } from './store';

const STORAGE_KEY = 'reseau-de-noel.lang';

const stored = {
  read(): string | null {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  },
  write(lang: Lang): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* stockage indisponible (navigation privée) : le choix vaut pour la session */
    }
  },
};

/** Ordre de résolution : `?lang=`, choix mémorisé, langue du navigateur, puis français. */
function initialLang(): Lang {
  if (typeof window === 'undefined') return DEFAULT_LANG;
  const nav = window.navigator;
  return detectLang({
    query: new URLSearchParams(window.location.search).get('lang'),
    stored: stored.read(),
    languages: nav.languages?.length ? nav.languages : [nav.language],
  });
}

export const langStore = createStore<{ lang: Lang }>({ lang: initialLang() });
export const getLang = (): Lang => langStore.get().lang;

/** Attributs du document qui suivent la langue : `<html lang>`, titre de l’onglet et description. */
function syncDocument(lang: Lang): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.title = translate(lang, 'app.title');
  document.querySelector('meta[name="description"]')?.setAttribute('content', translate(lang, 'app.description'));
}

/** Un `?lang=` présent dans l’adresse suit le choix de l’utilisateur, sinon un rechargement l’annulerait. */
function syncUrl(lang: Lang): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('lang')) return;
  url.searchParams.set('lang', lang);
  window.history.replaceState(window.history.state, '', url);
}

export function setLang(lang: Lang): void {
  stored.write(lang);
  syncUrl(lang);
  if (lang === getLang()) return;
  syncDocument(lang);
  langStore.set({ lang });
}

syncDocument(getLang());

/** Traducteurs liés à une langue : `t` (clés du catalogue), `tx` (textes et messages structurés) et formateurs `f`. */
export interface I18n {
  readonly lang: Lang;
  t<K extends MsgKey>(key: K, ...args: Args<K>): string;
  tx(value: Param | null | undefined): string;
  readonly f: Format;
}

const bound = new Map<Lang, I18n>();

export function i18nFor(lang: Lang): I18n {
  let i18n = bound.get(lang);
  if (!i18n) {
    i18n = {
      lang,
      t: <K extends MsgKey>(key: K, ...args: Args<K>) => translate(lang, key, ...args),
      tx: (value) => render(lang, value),
      f: formatFor(lang),
    };
    bound.set(lang, i18n);
  }
  return i18n;
}

/** À appeler dans tout composant qui affiche du texte : il se redessine quand la langue change. */
export function useI18n(): I18n {
  return i18nFor(useSyncExternalStore(langStore.subscribe, getLang, () => DEFAULT_LANG));
}

/** Pour le code hors React (notifications, messages d’erreur) : langue courante au moment de l’appel. */
export const current = (): I18n => i18nFor(getLang());
