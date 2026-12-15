import { describe, expect, it } from 'vitest';
import { LIMITS, validateRequest } from '../src/shared/decision/contract';
import { LANGS, MESSAGES, MsgError, detectLang, formatFor, langFromAcceptLanguage, lt, m, parseLang, t, tx } from '../src/shared/i18n';
import type { Lang } from '../src/shared/i18n';
import { comparisonInput, referenceCase, verdictRequest } from '../src/shared/sim/comparison';
import { Sim } from '../src/shared/sim/engine';
import { COMPARISON_POLICIES, MAX_POLICY, POLICIES, matchPolicy, policyText, translatePolicy } from '../src/shared/sim/policy';
import { buildRequest } from '../src/shared/sim/questions';

const placeholders = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join(',');
const variants = (v: string | { one: string; other: string }): string[] => (typeof v === 'string' ? [v] : [v.one, v.other]);

describe('catalogue de messages', () => {
  const entries = Object.entries(MESSAGES) as [string, { fr: string | { one: string; other: string }; en: string | { one: string; other: string } }][];

  it('porte un texte non vide dans chaque langue, avec les mêmes marqueurs et les mêmes variantes de pluriel', () => {
    const problems: string[] = [];
    for (const [key, e] of entries) {
      if (typeof e.fr !== typeof e.en) {
        problems.push(`${key} : pluriel dans une seule langue`);
        continue;
      }
      const fr = variants(e.fr);
      const en = variants(e.en);
      fr.forEach((text, i) => {
        if (!text.trim() || !en[i].trim()) problems.push(`${key} : texte vide`);
        if (placeholders(text) !== placeholders(en[i])) problems.push(`${key} : marqueurs différents (${placeholders(text)} / ${placeholders(en[i])})`);
        if (/[{}]/.test(text.replace(/\{\w+\}/g, '')) || /[{}]/.test(en[i].replace(/\{\w+\}/g, ''))) problems.push(`${key} : accolade littérale`);
      });
    }
    expect(problems).toEqual([]);
    expect(entries.length).toBeGreaterThan(500);
  });

  it('traduit réellement : la grande majorité des textes anglais diffère du français', () => {
    const same = entries.filter(([, e]) => JSON.stringify(e.fr) === JSON.stringify(e.en));
    expect(same.length / entries.length).toBeLessThan(0.05);
  });

  it('rend les messages imbriqués, les textes bilingues et les nombres dans la langue demandée', () => {
    const line = m('deskui.history.line', { verdict: m('deskui.history.admitted'), text: 'F1 d’abord', reason: lt('motif', 'reason') });
    expect(tx('fr', line)).toBe('Admis · F1 d’abord — motif');
    expect(tx('en', line)).toBe('Admitted · F1 d’abord — reason');
    expect(t('en', 'deskui.model.share', { p: 1234 })).toBe('1,234%');
    expect(t('fr', 'deskui.model.share', { p: 1234 })).toMatch(/^1\s234\s%$/);
    expect(tx('en', 'brut')).toBe('brut');
    expect(tx('en', null)).toBe('');
  });

  it('choisit la variante de pluriel selon la langue : zéro est singulier en français, pluriel en anglais', () => {
    expect(tx('fr', m('tech.exch.questions', { n: 0 }))).toBe('0 question');
    expect(tx('en', m('tech.exch.questions', { n: 0 }))).toBe('0 questions');
    expect(tx('fr', m('tech.exch.questions', { n: 1 }))).toBe('1 question');
    expect(tx('en', m('tech.exch.questions', { n: 1 }))).toBe('1 question');
    expect(tx('fr', m('tech.exch.questions', { n: 2 }))).toBe('2 questions');
    expect(tx('en', m('tech.exch.questions', { n: 2 }))).toBe('2 questions');
  });

  it('garde le texte français dans les erreurs à message structuré, pour les traces', () => {
    const msg = m('toast.noIncident');
    const error = new MsgError(msg);
    expect(error.message).toBe(tx('fr', msg));
    expect(tx('en', error.msg)).not.toBe(error.message);
  });

  it('formate les nombres et les probabilités selon la langue', () => {
    const fr = formatFor('fr');
    const en = formatFor('en');
    expect(fr.int(1234)).toMatch(/^1\s234$/);
    expect(en.int(1234)).toBe('1,234');
    expect(fr.prob(0.125)).toMatch(/^12,50\s%$/);
    expect(en.prob(0.125)).toBe('12.50%');
    expect(fr.prob(null)).toBe('Non fourni');
    expect(en.prob(null)).toBe('Not provided');
    expect(en.prob(0.99999)).toBe('> 99.99%');
    expect(fr.yesNo(true)).toBe('oui');
    expect(en.yesNo(false)).toBe('no');
    expect(en.list(['A', 'B', 'C'])).toBe('A, B and C');
    expect(fr.list(['A', 'B', 'C'])).toBe('A, B et C');
  });
});

describe('choix de la langue', () => {
  it('suit l’ordre : adresse (?lang=), choix mémorisé, langue du navigateur, puis français', () => {
    expect(detectLang({})).toBe('fr');
    expect(detectLang({ languages: ['en-US', 'fr'] })).toBe('en');
    expect(detectLang({ languages: ['de-DE', 'en-GB', 'fr'] })).toBe('en');
    expect(detectLang({ languages: ['de-DE', 'es'] })).toBe('fr');
    expect(detectLang({ stored: 'fr', languages: ['en-US'] })).toBe('fr');
    expect(detectLang({ stored: 'en', languages: ['fr-FR'] })).toBe('en');
    expect(detectLang({ query: 'en', stored: 'fr', languages: ['fr'] })).toBe('en');
    expect(detectLang({ query: 'xx', stored: 'en', languages: ['fr'] })).toBe('en');
    expect(detectLang({ query: 'EN-gb' })).toBe('en');
  });

  it('lit l’en-tête Accept-Language avec ses pondérations', () => {
    expect(langFromAcceptLanguage('en-GB,en;q=0.9,fr;q=0.8')).toBe('en');
    expect(langFromAcceptLanguage('fr;q=0.4, en;q=0.9')).toBe('en');
    expect(langFromAcceptLanguage('fr-CA')).toBe('fr');
    expect(langFromAcceptLanguage('de-DE,de;q=0.9')).toBeNull();
    expect(langFromAcceptLanguage('en;q=0, fr;q=0.1')).toBe('fr');
    expect(langFromAcceptLanguage('*')).toBeNull();
    expect(langFromAcceptLanguage(undefined)).toBeNull();
    expect(parseLang('en_US')).toBe('en');
    expect(parseLang('pt-BR')).toBeNull();
  });
});

describe('textes du réseau', () => {
  it('chaque lieu, passage à niveau, tronçon et ligne a un nom français et un nom anglais, sans toucher aux noms de trains', () => {
    const sim = new Sim();
    const named: [string, { fr: string; en: string }][] = [];
    for (const f of sim.net.facilities) named.push([`gare ${f.id}`, f.name], [`gare ${f.id} (court)`, f.short]);
    for (const c of sim.net.crossings) named.push([`passage ${c.id}`, c.name]);
    for (const e of sim.net.edges) named.push([`tronçon ${e.idx}`, e.label]);
    for (const l of sim.panelSnapshot().lines) named.push([`ligne ${l.id}`, l.name]);
    expect(named.length).toBeGreaterThan(40);
    for (const [what, text] of named) {
      expect(text.fr.trim(), what).not.toBe('');
      expect(text.en.trim(), what).not.toBe('');
    }
    expect(new Set(sim.net.facilities.map((f) => f.name.en)).size).toBe(sim.net.facilities.length);
    expect(sim.trains.map((tr) => tr.spec.id).sort()).toEqual(expect.arrayContaining(['E1', 'F1', 'F2', 'O1']));
    expect(sim.trains.some((tr) => tr.spec.name === 'F-Hotte-1')).toBe(true);
  });

  it('le journal et les notifications se traduisent à l’affichage, sans dépendre de la langue de la simulation', () => {
    const sim = new Sim({ seed: 2 });
    sim.triggerIncident('block');
    sim.advance(300);
    const events = sim.events;
    expect(events.length).toBeGreaterThan(5);
    for (const e of events) {
      expect(tx('fr', e.text)).not.toBe('');
      expect(tx('en', e.text)).not.toBe('');
      expect(tx('en', e.text)).not.toMatch(/undefined|\[object/);
    }
    expect(events.some((e) => tx('fr', e.text) !== tx('en', e.text))).toBe(true);
    const twin = new Sim({ seed: 2 });
    twin.triggerIncident('block');
    twin.advance(300);
    expect(JSON.stringify(twin.kpi)).toBe(JSON.stringify(sim.kpi));
  });
});

describe('requêtes envoyées à Decision', () => {
  const MARK: Record<Lang, { yes: string; no: string }> = {
    fr: { yes: 'Plusieurs trains veulent le même tronçon', no: 'Several trains want' },
    en: { yes: 'Several trains want the same stretch', no: 'Plusieurs trains' },
  };

  it.each(LANGS)('langue %s : le texte de structure suit la langue, les identifiants restent identiques', (lang) => {
    const { sim, ticket } = referenceCase();
    const policy = policyText('balanced', lang);
    const { request } = comparisonInput(sim, ticket, policy, lang);
    const instructions = request.questions[ticket.id].instructions;
    expect(instructions).toContain(MARK[lang].yes);
    expect(instructions).not.toContain(MARK[lang].no);
    expect(instructions).toContain(policy);
    expect(Object.keys(request.questions[ticket.id].criteria ?? {}).sort()).toEqual(['F1', 'F2']);
    expect(JSON.stringify(request)).not.toMatch(/[\u202f\u00a0]/);
    expect(validateRequest(request, lang).ok).toBe(true);
  });

  it('les deux langues posent exactement les mêmes questions : seules les phrases changent', () => {
    const fr = comparisonInput(referenceCase().sim, referenceCase().ticket, 'x', 'fr').request;
    const caseEn = referenceCase();
    const en = comparisonInput(caseEn.sim, caseEn.ticket, 'x', 'en').request;
    expect(Object.keys(en.questions)).toEqual(Object.keys(fr.questions));
    for (const [name, q] of Object.entries(fr.questions)) {
      const other = en.questions[name];
      expect(other.type).toBe(q.type);
      expect(other.instructions).not.toBe(q.instructions);
      if (q.type === 'choice' && other.type === 'choice') expect(Object.keys(other.criteria)).toEqual(Object.keys(q.criteria));
      if (q.type === 'score' && other.type === 'score') expect(other.criteria).toHaveLength(q.criteria.length);
    }
    expect(JSON.stringify(Object.keys(en.state as object))).toBe(JSON.stringify(Object.keys(fr.state as object)));
  });

  it.each(LANGS)('langue %s : la question de tension, le verdict et la consigne de rattrapage respectent les limites du contrat', (lang) => {
    const { sim, ticket } = referenceCase();
    const [a, b] = ticket.contenders.map((i) => sim.trains[i]);
    Object.assign(a.stats, { arrivals: 10, delaySum: 9000 });
    Object.assign(b.stats, { arrivals: 10, delaySum: 4000 });
    const tried = [
      { prompt: POLICIES.freight.text[lang], action: 'F1' },
      { prompt: POLICIES.catchUp.text[lang], action: 'F2' },
    ];
    const base = comparisonInput(sim, ticket, tried[0].prompt, lang).request;
    for (const text of [...Object.values(POLICIES), ...Object.values(COMPARISON_POLICIES)].map((p) => p.text[lang])) {
      expect(validateRequest(comparisonInput(sim, ticket, text, lang).request, lang).ok, text).toBe(true);
    }
    expect(validateRequest(verdictRequest(base, ticket, tried, lang), lang).ok).toBe(true);
    const worst = buildRequest(sim, { policy: 'é'.repeat(MAX_POLICY), includePressure: true, alwaysPolicy: true, lang })!;
    expect(validateRequest(worst.request, lang).ok).toBe(true);
    for (const q of Object.values(worst.request.questions)) expect(q.instructions.length).toBeLessThanOrEqual(LIMITS.maxInstructions);
    const catchUp = buildRequest(sim, { policy: policyText('catchUp', lang), includePressure: true, lang })!;
    expect(validateRequest(catchUp.request, lang).ok).toBe(true);
    expect(catchUp.policy).toContain(lang === 'fr' ? 'Cible : ' : 'Target: ');
    expect(catchUp.lang).toBe(lang);
  });

  it('construire une requête laisse la simulation dans le même état quelle que soit la langue', () => {
    const after = (lang: Lang) => {
      const { sim } = referenceCase();
      buildRequest(sim, { includePressure: true, lang });
      return JSON.stringify([sim.rng.state, sim.t, sim.kpi, sim.openDecisions.map((d) => [d.id, d.sent])]);
    };
    expect(after('en')).toBe(after('fr'));
  });

  it('traduit une consigne d’exemple dans la langue de la requête et laisse intacte une consigne personnelle', () => {
    expect(matchPolicy(policyText('freight', 'en'))).toBe('freight');
    expect(translatePolicy(policyText('freight', 'fr'), 'en')).toBe(policyText('freight', 'en'));
    expect(translatePolicy(policyText('freight', 'en'), 'fr')).toBe(policyText('freight', 'fr'));
    expect(translatePolicy('Ma consigne à moi.', 'en')).toBe('Ma consigne à moi.');
    const first = referenceCase();
    const asked = buildRequest(first.sim, { policy: policyText('freight', 'fr'), lang: 'en' })!;
    expect(asked.policy).toBe(policyText('freight', 'en'));
    expect(asked.request.questions[first.ticket.id].instructions).toContain(policyText('freight', 'en'));
    expect(asked.request.questions[first.ticket.id].instructions).not.toContain(policyText('freight', 'fr'));
    const second = referenceCase();
    const custom = buildRequest(second.sim, { policy: 'Ma consigne à moi.', lang: 'en' })!;
    expect(custom.request.questions[second.ticket.id].instructions).toContain('Ma consigne à moi.');
  });
});
