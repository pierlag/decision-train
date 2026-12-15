import { afterEach, describe, expect, it, vi } from 'vitest';

const KEY = 'reseau-de-noel.lang';

interface Browser {
  storage: Map<string, string>;
  doc: { documentElement: { lang: string }; title: string; description: string };
  replaceState: ReturnType<typeof vi.fn>;
}

/** Navigateur minimal simulé : le module de langue lit l’adresse, le stockage local et les langues préférées au chargement. */
function browser(opts: { search?: string; stored?: string; languages?: string[] } = {}): Browser {
  const storage = new Map<string, string>(opts.stored ? [[KEY, opts.stored]] : []);
  const languages = opts.languages ?? ['fr-FR'];
  const doc = { documentElement: { lang: '' }, title: '', description: '' };
  const replaceState = vi.fn();
  vi.stubGlobal('window', {
    localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => void storage.set(k, v) },
    navigator: { languages, language: languages[0] },
    location: { search: opts.search ?? '', href: `http://127.0.0.1:4747/${opts.search ?? ''}` },
    history: { state: null, replaceState },
  });
  vi.stubGlobal('document', {
    documentElement: doc.documentElement,
    set title(v: string) {
      doc.title = v;
    },
    get title() {
      return doc.title;
    },
    querySelector: () => ({ setAttribute: (_name: string, value: string) => void (doc.description = value) }),
  });
  return { storage, doc, replaceState };
}

const load = async () => {
  vi.resetModules();
  return import('../../src/client/i18n');
};

afterEach(() => vi.unstubAllGlobals());

describe('langue de l’interface', () => {
  it('suit la langue du navigateur, avec repli sur le français', async () => {
    browser({ languages: ['en-US', 'en'] });
    expect((await load()).getLang()).toBe('en');
    browser({ languages: ['de-DE', 'es-ES'] });
    expect((await load()).getLang()).toBe('fr');
  });

  it('mémorise le choix et le retrouve au rechargement, avant la langue du navigateur', async () => {
    const first = browser({ languages: ['en-US'] });
    const app = await load();
    expect(app.getLang()).toBe('en');
    app.setLang('fr');
    expect(first.storage.get(KEY)).toBe('fr');
    expect(app.getLang()).toBe('fr');
    browser({ stored: 'fr', languages: ['en-US'] });
    expect((await load()).getLang()).toBe('fr');
    browser({ stored: 'en', languages: ['fr-FR'] });
    expect((await load()).getLang()).toBe('en');
  });

  it('?lang= passe avant le choix mémorisé et suit le sélecteur pour survivre à un rechargement', async () => {
    const page = browser({ search: '?lang=en', stored: 'fr', languages: ['fr-FR'] });
    const app = await load();
    expect(app.getLang()).toBe('en');
    app.setLang('fr');
    expect(page.replaceState).toHaveBeenCalledTimes(1);
    expect(String(page.replaceState.mock.calls[0][2])).toContain('lang=fr');
    expect(page.storage.get(KEY)).toBe('fr');
  });

  it('tient à jour <html lang>, le titre et la description du document', async () => {
    const page = browser({ languages: ['en-GB'] });
    const app = await load();
    expect(page.doc.documentElement.lang).toBe('en');
    expect(page.doc.title).toBe('The Christmas Railway — Decision Rail');
    expect(page.doc.description).toMatch(/^A Christmas electric toy-train network/);
    app.setLang('fr');
    expect(page.doc.documentElement.lang).toBe('fr');
    expect(page.doc.title).toBe('Le Réseau de Noël — Decision Rail');
    expect(page.doc.description).toMatch(/trains électriques de Noël/);
  });

  it('prévient les abonnés quand la langue change, et rend les textes dans la nouvelle langue', async () => {
    browser({ languages: ['fr-FR'] });
    const app = await load();
    const seen: string[] = [];
    const stop = app.langStore.subscribe(() => seen.push(app.getLang()));
    expect(app.current().t('app.name')).toBe('Le Réseau de Noël');
    app.setLang('en');
    app.setLang('en');
    stop();
    expect(seen).toEqual(['en']);
    expect(app.current().t('app.name')).toBe('The Christmas Railway');
    expect(app.current().f.prob(0.5)).toBe('50.00%');
  });
});
