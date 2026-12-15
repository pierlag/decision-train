import { describe, expect, it } from 'vitest';
import { normalizeResponse, validateRequest } from '../src/shared/decision/contract';
import type { Answer } from '../src/shared/decision/contract';
import { obbCorners, obbOverlap } from '../src/shared/geometry';
import { tx } from '../src/shared/i18n';
import { Rng } from '../src/shared/rng';
import { Sim } from '../src/shared/sim/engine';
import { buildRequest, interpret } from '../src/shared/sim/questions';
import { CAR_WIDTH, validate } from '../src/shared/sim/safety';
import { DELAY_MINUTES } from '../src/shared/sim/incidents';
import { planChunk } from '../src/shared/sim/planning';
import type { IncidentKind, OpenDecision } from '../src/shared/sim/types';

const INCIDENTS: IncidentKind[] = ['snow', 'block', 'crossing', 'stall', 'surge'];

/** Contrôle géométrique indépendant du validateur : aucun couple de voitures de trains différents ne se chevauche. */
function overlapping(sim: Sim): string | null {
  const boxes = sim.trains.map((tr) => sim.carPoses(tr).map((c) => obbCorners(c.x, c.y, c.a, c.len, CAR_WIDTH)));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      for (const a of boxes[i]) for (const b of boxes[j]) if (obbOverlap(a, b, 0)) return `${sim.trains[i].spec.id}/${sim.trains[j].spec.id} à ${sim.t.toFixed(1)} s`;
    }
  }
  return null;
}

interface RunOptions {
  seed: number;
  seconds: number;
  incidents?: boolean;
  hook?: (d: OpenDecision, rng: Rng) => string | boolean | undefined;
  mode?: 'local' | 'external';
}

function run(opts: RunOptions) {
  const orng = new Rng(opts.seed * 7919 + 13);
  const sim = new Sim({ seed: opts.seed, decisionMode: opts.mode ?? 'local', decisionHook: opts.hook ? (d) => opts.hook!(d, orng) : undefined });
  let nextIncident = 40;
  let overlap: string | null = null;
  let worstWindow = Infinity;
  let windowStart = 0;
  for (let k = 0; k < opts.seconds; k++) {
    sim.advance(1);
    if (k % 2 === 0 && !overlap) overlap = overlapping(sim);
    if (opts.incidents && sim.t >= nextIncident) {
      sim.triggerIncident(INCIDENTS[Math.floor(orng.next() * INCIDENTS.length)]);
      nextIncident = sim.t + 30 + orng.next() * 90;
    }
    if ((k + 1) % 300 === 0) {
      worstWindow = Math.min(worstWindow, sim.kpi.arrivals - windowStart);
      windowStart = sim.kpi.arrivals;
    }
  }
  return { sim, overlap, worstWindow };
}

describe('simulation : déterminisme', () => {
  const fingerprint = (seed: number) => {
    const sim = new Sim({ seed });
    sim.advance(600);
    return JSON.stringify([sim.kpi, sim.trains.map((t) => [t.phase, Math.round(t.s * 1000), Math.round(t.v * 1000)])]);
  };

  it('rejoue exactement la même histoire pour une même graine', () => {
    expect(fingerprint(7)).toBe(fingerprint(7));
    expect(fingerprint(7)).not.toBe(fingerprint(8));
  });
});

describe('simulation : sécurité sur de longues durées', () => {
  it.each([1, 2, 3])('graine %i : une heure sous incidents aléatoires, sans collision ni interblocage', (seed) => {
    const { sim, overlap, worstWindow } = run({ seed, seconds: 3600, incidents: true });
    expect(overlap).toBeNull();
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.nearMisses).toBe(0);
    expect(sim.kpi.deadlocks).toBe(0);
    expect(sim.kpi.arrivals).toBeGreaterThan(250);
    expect(worstWindow).toBeGreaterThanOrEqual(8);
    expect(sim.kpi.maxWait).toBeLessThan(300);
  });

  it('un décideur externe capricieux (réponses aléatoires, invalides ou absentes) ne fait rien franchir au garde-fou', () => {
    const hook = (d: OpenDecision, rng: Rng) => {
      const r = rng.next();
      if (r < 0.15) return undefined;
      if (r < 0.3) return `inconnu-${Math.floor(r * 1000)}`;
      return d.kind === 'priority' ? d.options[Math.floor(rng.next() * d.options.length)]?.id : rng.next() < 0.5;
    };
    const { sim, overlap } = run({ seed: 4, seconds: 3600, incidents: true, hook });
    expect(overlap).toBeNull();
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.deadlocks).toBe(0);
    expect(sim.kpi.rejections).toBeGreaterThan(0);
    const rejected = sim.decisionLog.filter((r) => r.rejected);
    expect(rejected.length).toBeGreaterThan(0);
    for (const r of rejected) {
      expect(tx('fr', r.reason).length).toBeGreaterThan(0);
      expect(tx('en', r.reason).length).toBeGreaterThan(0);
    }
  });

  it('un décideur qui favorise toujours le même train ne peut pas affamer les autres (équité)', () => {
    const hook = (d: OpenDecision) => (d.kind === 'priority' ? d.options[0]?.id : undefined);
    const { sim } = run({ seed: 5, seconds: 3600, hook });
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.maxWait).toBeLessThan(120);
  });
});

describe('simulation : incidents', () => {
  it.each(DELAY_MINUTES)('retient uniquement le train choisi pendant %i minutes simulées, sans réécrire son horaire', minutes => {
    const sim=new Sim(), tr=sim.trains[0], schedule=tr.schedArr;
    const inc=sim.triggerIncident('delay',{train:tr.idx,minutes})!;
    expect(inc.end-inc.start).toBe(minutes*60);
    const row=sim.panelSnapshot().trains[tr.idx];
    expect(row.predArr).toBeGreaterThan(inc.end);
    expect(row.departures[0].time).toBe(inc.end);
    expect(sim.triggerIncident('delay',{train:tr.idx,minutes:5})).toBeNull();
    const req=buildRequest(sim,{includePressure:true})!;
    expect(req.request.state).toMatchObject({incidents:[{kind:'delay',target:tr.spec.id,remainingSec:minutes*60}]});
    sim.advance(minutes*60-0.1);
    expect(tr.phase).toBe('stalled');
    expect(tr.stats.arrivals).toBe(0);
    expect(sim.kpi.arrivals).toBeGreaterThan(0);
    expect(tr.schedArr).toBe(schedule);
    sim.step();
    expect(tr.phase).not.toBe('stalled');
    for(let i=0;i<180 && !tr.stats.arrivals;i++) sim.advance(1);
    const arrived=sim.lineArrivals[tr.spec.lineId].find(a=>a.train===tr.spec.id)!;
    expect(arrived.delay).toBeCloseTo(arrived.t-schedule);
    expect(sim.kpi.violations).toBe(0);
  });

  it('freine en ligne, garde sa réservation et peut reprendre avant la fin de la retenue',()=>{
    const sim=new Sim();
    expect(sim.triggerIncident('delay',{minutes:5})).toBeNull();
    expect(sim.triggerIncident('delay',{train:7,minutes:5})).toBeNull();
    sim.advance(25);
    const tr=sim.trains.find(t=>t.phase==='running' && t.v>10)!;
    const inc=sim.triggerIncident('delay',{train:tr.idx,minutes:30})!;
    expect(planChunk(sim,tr).ok).toBe(false);
    sim.advance(6);
    expect(tr.v).toBe(0);
    expect(tr.wait.kind).toBe('delay');
    const pos=tr.s;
    sim.advance(5);
    expect(tr.s).toBe(pos);
    sim.clearIncidents();
    expect(tr.phase).toBe('running');
    expect(tr.eta).toBeLessThan(inc.end);
    sim.advance(20);
    expect(tr.s).toBeGreaterThan(pos);
    expect(sim.kpi.violations).toBe(0);
  });

  it('annule toutes les retenues imposées sans dépanner un autre train ni effacer les arrivées', () => {
    const sim = new Sim();
    sim.advance(120);
    const failure = sim.triggerIncident('stall')!;
    const snow = sim.triggerIncident('snow')!;
    const held = sim.trains.filter(tr => tr.phase !== 'stalled' && tr.phase !== 'parked').slice(0, 2);
    const phases = held.map(tr => tr.phase);
    for (const tr of held) expect(sim.triggerIncident('delay', { train: tr.idx, minutes: 30 })).not.toBeNull();
    const history = structuredClone(sim.lineArrivals);
    const failureEnd = sim.trains[failure.train!].stallUntil;
    sim.allStopped = true;
    expect(sim.cancelImposedDelays()).toBe(0);
    expect(held.every(tr => tr.wait.kind === 'delay')).toBe(true);
    sim.allStopped = false;
    expect(sim.cancelImposedDelays()).toBe(2);
    expect(held.map(tr => tr.phase)).toEqual(phases);
    for (const tr of held) {
      expect(tr.stallUntil).toBe(0);
      expect(tr.eta).toBeLessThan(sim.t + 30 * 60);
    }
    expect(sim.incidents).toEqual([failure, snow]);
    expect(sim.snowUntil).toBe(snow.end);
    expect(sim.trains[failure.train!]).toMatchObject({ phase: 'stalled', stallUntil: failureEnd });
    expect(sim.lineArrivals).toEqual(history);
    expect(sim.cancelImposedDelays()).toBe(0);
  });

  it('une voie fermée n’accepte plus de nouvelle réservation : les trains concernés attendent la réouverture', () => {
    const sim = new Sim({ seed: 3 });
    const top = sim.net.edges.find((e) => e.id === 't:top')!;
    sim.closeEdge(top.idx, 200);
    const owner0 = sim.edgeOwner[top.idx];
    let sawClosedWait = false;
    for (let k = 0; k < 190; k++) {
      sim.advance(1);
      const o = sim.edgeOwner[top.idx];
      expect(o === owner0 || o === -1).toBe(true);
      if (sim.trains.some((t) => t.wait.kind === 'closed')) sawClosedWait = true;
    }
    expect(sawClosedWait).toBe(true);
    expect(sim.kpi.violations).toBe(0);
    expect(sim.incidents.some((i) => i.kind === 'block')).toBe(true);
    sim.advance(200);
    expect(sim.kpi.arrivals).toBeGreaterThan(30);
    expect(sim.kpi.violations).toBe(0);
  });

  it('un train est dérouté par la boucle quand le raccourci du hub est fermé', () => {
    const sim = new Sim({ seed: 3 });
    const e1 = sim.trains.find((t) => t.spec.id === 'E1')!;
    e1.stops = ['N', 'HOUX'];
    e1.stopIdx = 0;
    e1.goal = 'HOUX';
    const chord = sim.net.edges.find((e) => e.id === 'k:CST>C')!;
    const top = sim.net.edges.find((e) => e.id === 't:top')!;
    sim.closeEdge(chord.idx, 600);
    let viaRing = false;
    for (let k = 0; k < 400; k++) {
      sim.advance(1);
      if (sim.edgeOwner[top.idx] === e1.idx) viaRing = true;
    }
    expect(sim.kpi.deviations).toBeGreaterThan(0);
    expect(viaRing).toBe(true);
    expect(sim.kpi.violations).toBe(0);
    expect(sim.events.some((e) => e.kind === 'deviation')).toBe(true);
  });

  it('une panne de barrières ralentit les trains à 25 u/s sans jamais lever la barrière devant eux', () => {
    const sim = new Sim({ seed: 2 });
    sim.triggerIncident('crossing', { crossing: 0 });
    sim.triggerIncident('crossing', { crossing: 1 });
    let sawFailed = false;
    for (let k = 0; k < 400; k++) {
      sim.advance(1);
      if (sim.crossings.some((c) => c.state === 'failed')) sawFailed = true;
    }
    expect(sawFailed).toBe(true);
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.arrivals).toBeGreaterThan(30);
  });

  it('un train en panne immobilise sa ligne puis repart sans accident', () => {
    const sim = new Sim({ seed: 6 });
    let incident = null;
    for (let k = 0; k < 300 && !incident; k++) {
      sim.advance(1);
      incident = sim.triggerIncident('stall');
    }
    expect(incident).not.toBeNull();
    const stalled = sim.trains[incident!.train!];
    expect(stalled.phase).toBe('stalled');
    sim.advance(5);
    expect(stalled.v).toBeLessThan(1);
    sim.advance(120);
    expect(stalled.phase).not.toBe('stalled');
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.nearMisses).toBe(0);
  });
});

describe('garde-fou indépendant du modèle', () => {
  it('arrête un train qui occupe une voie réservée par un autre', () => {
    const sim = new Sim({ seed: 1 });
    sim.advance(40);
    const tr = sim.trains.find((t) => t.phase === 'running' && t.tape.length > 0)!;
    const el = tr.tape.find((e) => e.a0 < tr.s && e.a0 + e.len > tr.s - tr.len)!;
    const before = sim.kpi.violations;
    sim.edgeOwner[el.edge] = (tr.idx + 1) % sim.trains.length;
    validate(sim);
    expect(sim.kpi.violations).toBeGreaterThan(before);
    expect(tr.estopUntil).toBeGreaterThan(sim.t);
  });

  it('détecte deux trains superposés et les arrête tous les deux', () => {
    const sim = new Sim({ seed: 1 });
    sim.advance(60);
    const [a, b] = sim.trains.filter((t) => t.phase === 'running' && t.tape.length > 0);
    b.tape = a.tape.map((e) => ({ ...e }));
    b.s = a.s;
    b.len = a.len;
    b.poseTick = -1;
    validate(sim);
    expect(sim.events.some((e) => e.kind === 'safety' && tx('fr', e.text).includes('collision'))).toBe(true);
    expect(sim.events.some((e) => e.kind === 'safety' && tx('en', e.text).includes('collision with'))).toBe(true);
    expect(a.estopUntil).toBeGreaterThan(sim.t);
    expect(b.estopUntil).toBeGreaterThan(sim.t);
  });
});

describe('décisions externes', () => {
  it('sans réponse, chaque décision est tranchée à l’échéance par le contrôleur local, sans bloquer le réseau', () => {
    const { sim } = run({ seed: 9, seconds: 900, mode: 'external' });
    expect(sim.kpi.bySource.timeout).toBeGreaterThan(0);
    expect(sim.kpi.violations).toBe(0);
    expect(sim.kpi.arrivals).toBeGreaterThan(80);
    expect(sim.openDecisions.length).toBeLessThan(10);
  });

  it('les questions typées passent la validation du contrat et leurs réponses sont appliquées avec garde-fous', () => {
    const sim = new Sim({ seed: 9, decisionMode: 'external' });
    let built = null as ReturnType<typeof buildRequest>;
    for (let k = 0; k < 900 && !built; k++) {
      sim.advance(1);
      if (sim.openDecisions.some((d) => !d.sent)) built = buildRequest(sim, { includePressure: true });
    }
    expect(built).not.toBeNull();
    expect(built!.decisionIds.length).toBeGreaterThan(0);
    const checked = validateRequest(JSON.parse(JSON.stringify(built!.request)));
    expect(checked.ok).toBe(true);

    const answers: Record<string, unknown> = {};
    for (const [name, q] of Object.entries(built!.request.questions)) {
      if (q.type === 'choice') {
        const ids = Object.keys(q.criteria);
        answers[name] = { type: 'choice', choice: ids[ids.length - 1], confidence: 0.6, probabilities: Object.fromEntries(ids.map((id, i) => [id, i === ids.length - 1 ? 0.7 : 0.3 / Math.max(1, ids.length - 1)])) };
      } else if (q.type === 'score') {
        answers[name] = { type: 'score', score: 1.4, legend: q.criteria, probabilities: {}, confidence: 0.5 };
      } else {
        answers[name] = { type: 'noul', noul: 0.8 };
      }
    }
    const normalized = normalizeResponse({ model: 'Microsoft-Decision-1.1', answers }, built!.request);
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) return;
    const applied = interpret(sim, built!, normalized.answers as Record<string, Answer>);
    expect(applied.length).toBe(Object.keys(built!.request.questions).length);
    const decisions = applied.filter((a) => a.record);
    expect(decisions.length).toBeGreaterThan(0);
    for (const a of decisions) expect(a.record!.source).toBe('azure');
    expect(sim.pressureSource).toBe('azure');
    sim.advance(120);
    expect(sim.kpi.violations).toBe(0);
  });

  it('une réponse tardive (décision déjà tranchée) est ignorée sans effet', () => {
    const sim = new Sim({ seed: 9, decisionMode: 'external' });
    let built = null as ReturnType<typeof buildRequest>;
    for (let k = 0; k < 900 && !built; k++) {
      sim.advance(1);
      built = buildRequest(sim);
    }
    expect(built).not.toBeNull();
    sim.advance(60);
    const late = Object.fromEntries(built!.decisionIds.map((id) => [id, { type: 'noul', noul: 0.9 } as Answer]));
    const applied = interpret(sim, built!, late);
    for (const a of applied) expect(a.record).toBeNull();
  });
});
