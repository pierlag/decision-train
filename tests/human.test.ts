import { describe, expect, it } from 'vitest';
import { tx } from '../src/shared/i18n';
import { expireDecisions, grantManual } from '../src/shared/sim/decisions';
import { Sim } from '../src/shared/sim/engine';
import { checkedOrder, intentRequest, literalOrder, presets, previewOrder, rearm, stopNetwork } from '../src/shared/sim/human';
import { NODE_KEY } from '../src/shared/sim/planning';
import { buildRequest, interpret, resolveOpenLocally } from '../src/shared/sim/questions';
import { simulateCentralOutage } from '../src/shared/sim/scenario';

function incident() {
  const sim = new Sim({ seed: 1 });
  const before = buildRequest(sim, { includePressure: true })!;
  const ticket = simulateCentralOutage(sim);
  if (!ticket) throw new Error('La démonstration de départ doit capturer une double demande réelle.');
  expect(sim.allStopped && sim.signalLost && sim.trains.every(t=>t.v===0)).toBe(true);
  expect(grantManual(sim,ticket,ticket.options[0].id)).toBeTruthy();
  expect(rearm(sim,ticket)).toBe(true);
  return { sim, ticket, before };
}

describe('poste humain', () => {
  it('ne sollicite pas le poste pour les conflits ordinaires, même en cas de retard ou de voie fermée', () => {
    const sim = new Sim();
    sim.triggerIncident('block');
    sim.advance(3600);
    expect(sim.t).toBe(3600);
    expect(sim.kpi.conflicts).toBeGreaterThan(1);
    expect(sim.manualId).toBeNull();
    expect(sim.kpi.bySource.human).toBe(0);
  });
  it('gèle le temps sans arbitrage automatique, et ignore même une ancienne réponse livrée après la reprise', () => {
    const { sim, ticket, before } = incident();
    const t = sim.t;
    expect(buildRequest(sim, { includePressure: true })).toBeNull();
    expect(resolveOpenLocally(sim)).toBe(0);
    expect(sim.applyDecision(ticket.id, ticket.localAnswer, 'azure')).toBeNull();
    ticket.deadline = t;
    expireDecisions(sim);
    sim.advance(600);
    expect(sim.t).toBe(t);
    expect(grantManual(sim, ticket, 'inconnu')).toBeTruthy();
    expect(grantManual(sim, ticket, ticket.options[0].id)).toBeNull();
    expect(sim.manualId).toBeNull();
    const key = Number(ticket.facts.resource);
    expect(key >= NODE_KEY ? sim.nodeOwner[key-NODE_KEY] : sim.edgeOwner[key]).toBe(ticket.contenders[0]);
    expect(sim.decisionLog.at(-1)).toMatchObject({source:'human',applied:ticket.options[0].id});
    expect(grantManual(sim, ticket, ticket.options[1].id)).toBeTruthy();
    expect(interpret(sim, before, {pressure:{type:'score',score:2,mode:2,label:'high',confidence:1,probabilities:{high:1},legend:['low','medium','high']}})).toEqual([]);
    expect(sim.pressureSource).toBe('local');
    sim.advance(60);
    expect(sim.t).toBeGreaterThan(t);
    expect(sim.kpi.violations).toBe(0);
  });

  it('projette séparément chaque priorité et le contact contrefactuel sans rien changer à la maquette', () => {
    const { sim, ticket } = incident();
    const state = () => structuredClone([sim.rng.state,sim.t,sim.trains,sim.stations,sim.edgeOwner,sim.nodeOwner,sim.setTo,sim.openDecisions,sim.kpi,sim.events,sim.decisionLog]);
    const original = state();
    for (const order of ['first', 'second'] as const) {
      const replay = previewOrder(sim, ticket, order);
      expect(replay.allowed).toBe(true);
      expect(replay.frames.length).toBeGreaterThan(1);
      expect(replay.frames.at(-1)).not.toEqual(replay.frames[0]);
    }
    const both = previewOrder(sim, ticket, 'together');
    expect(both.allowed).toBe(false);
    expect(both.contact).not.toBeNull();
    expect(tx('fr',both.reason)).toContain(tx('fr',ticket.place));
    expect(tx('en',both.reason)).toContain(tx('en',ticket.place));
    expect(tx('en',both.reason)).not.toBe(tx('fr',both.reason));
    expect(state()).toEqual(original);
  });

  it('interdit les passages après perte du contact ; le réarmement ne donne pas de feu vert', () => {
    const { sim, ticket } = incident();
    sim.signalLost = true;
    for (const order of ['first','second','together'] as const) expect(previewOrder(sim,ticket,order)).toMatchObject({allowed:false,emergency:true});
    expect(grantManual(sim,ticket,ticket.options[0].id)).toBeTruthy();
    expect(rearm(sim,ticket)).toBe(false);
    expect(previewOrder(sim,ticket,'stop').allowed).toBe(true);
    const t = sim.t;
    expect(stopNetwork(sim,ticket)).toBe(true);
    sim.clearIncidents();
    sim.advance(180);
    const snap = sim.panelSnapshot();
    expect(snap.allStopped && snap.trains.every(tr=>tr.speed===0 && tx('fr',tr.phaseLabel)==='Arrêt général' && tx('en',tr.phaseLabel)==='General stop')).toBe(true);
    expect(snap.activeTrains).toBe(0);
    expect(sim.t).toBe(t);
    expect(grantManual(sim,ticket,ticket.options[0].id)).toBeTruthy();
    expect(rearm(sim,ticket)).toBe(true);
    sim.advance(30);
    expect(sim.t).toBe(t);
    expect(sim.manualId).toBe(ticket.id);
    expect(grantManual(sim,ticket,ticket.options[1].id)).toBeNull();
    sim.advance(60);
    expect(sim.trains.some(tr=>tr.v>0)).toBe(true);
    expect(sim.kpi.violations).toBe(0);
  });

  it('comprend les exemples sans Azure et bloque les ordres incompatibles, étrangers ou mal identifiés', () => {
    const { ticket } = incident();
    for (const lang of ['fr', 'en'] as const) for (const p of presets(ticket, lang)) expect(literalOrder(p.text,ticket)).toBe(p.order);
    const [a,b] = ticket.options.map(o=>o.id);
    expect(literalOrder(`${b} puis ${a}`,ticket)).toBe('second');
    expect(literalOrder(`${a} avant ${b} ou ${b} avant ${a}`,ticket)).toBe('unclear');
    expect(literalOrder('Donne la priorité à Z9.',ticket)).toBe('unclear');
    expect(checkedOrder('first','second',0.99).order).toBe('unclear');
    expect(checkedOrder('together','first',1).order).toBe('together');
    expect(checkedOrder(null,'first',null).order).toBe('unclear');
    expect(checkedOrder(null,'second',0.6).order).toBe('unclear');
    expect(checkedOrder(null,'second',0.98).order).toBe('second');
  });

  it('comprend aussi les ordres écrits en anglais, et leur reformulation reste ambiguë ou refusée comme en français', () => {
    const { ticket } = incident();
    const [a,b] = ticket.options.map(o=>o.id);
    expect(literalOrder(`Give priority to ${a}.`,ticket)).toBe('first');
    expect(literalOrder(`${b} first`,ticket)).toBe('second');
    expect(literalOrder(`let ${b} pass before ${a}`,ticket)).toBe('second');
    expect(literalOrder(`${a} then ${b}`,ticket)).toBe('first');
    expect(literalOrder('Let both in at the same time',ticket)).toBe('together');
    expect(literalOrder('General stop',ticket)).toBe('stop');
    expect(literalOrder(`${a} before ${b}, but also ${b} before ${a}`,ticket)).toBe('unclear');
    expect(literalOrder(`${a} unless ${b} is late`,ticket)).toBe('unclear');
    expect(literalOrder('Give priority to Z9.',ticket)).toBe('unclear');
    expect(literalOrder(`Do not give priority to ${a}`,ticket)).toBeNull();
  });

  it('fournit à Decision la question d’ordre dans la langue choisie, avec les mêmes identifiants', () => {
    const { ticket } = incident();
    const fr = intentRequest('Priorité', ticket, 'fr').questions.intent;
    const en = intentRequest('Priority', ticket, 'en').questions.intent;
    if (fr.type !== 'choice' || en.type !== 'choice') throw new Error('Question de choix attendue.');
    expect(Object.keys(en.criteria)).toEqual(Object.keys(fr.criteria));
    expect(en.instructions).not.toBe(fr.instructions);
    expect(en.instructions).toMatch(/^[\x20-\x7E’]+$/);
  });
});
