import { describe, expect, it } from 'vitest';
import { comparisonInput, projectArrival, referenceCase } from '../src/shared/sim/comparison';
import { openRelease } from '../src/shared/sim/decisions';
import { PUNCTUAL } from '../src/shared/sim/dwell';
import { COMPARISON_POLICIES, MAX_POLICY, POLICIES } from '../src/shared/sim/policy';
import { buildRequest, interpret } from '../src/shared/sim/questions';
import { validateRequest } from '../src/shared/decision/contract';
import { Sim } from '../src/shared/sim/engine';
import { delayBalance, LINE_ARRIVAL_LIMIT, lineHistory } from '../src/shared/sim/lines';
import { catchUpContext } from '../src/shared/sim/policy';

describe('consignes d’exploitation', () => {
  it('conserve les arrivées de chaque ligne et leur moyenne à cet instant, même après un changement d’écran', () => {
    const sim = new Sim();
    sim.advance(120);
    const first = sim.panelSnapshot();
    for (const l of first.lines.filter(l => l.arrivals)) {
      const points = first.lineArrivals[l.id];
      expect(points).toHaveLength(l.arrivals);
      let sum = 0;
      points.forEach((p,i) => {
        expect(l.trains).toContain(p.train);
        expect(p.station).not.toBe('');
        expect(p.t).toBeLessThanOrEqual(first.t);
        sum += p.delay;
        expect(p.mean).toBeCloseTo(sum / (i+1));
      });
    }
    const length = first.lineArrivals.O.length;
    sim.advance(1800);
    const history = sim.panelSnapshot().lineArrivals.O;
    expect(history).toHaveLength(LINE_ARRIVAL_LIMIT);
    expect(history[0].t).toBeGreaterThan(first.lineArrivals.O.at(-1)!.t);
    expect(history.at(-1)!.mean).toBeCloseTo(sim.panelSnapshot().lines.find(l=>l.id==='O')!.mean!);
    expect(first.lineArrivals.O).toHaveLength(length);
    sim.reset();
    expect(sim.panelSnapshot().lineArrivals).toEqual({});
  });

  it('pondère les moyennes par arrivée, distingue zéro de l’absence de mesure et conserve les ex æquo', () => {
    const sim = new Sim();
    const [o1,o2,,e1,e2] = sim.trains;
    const read = () => delayBalance(lineHistory(sim.trains));
    expect(read()).toMatchObject({mean:null,targets:[]});
    Object.assign(o1.stats,{arrivals:1,delaySum:90});
    Object.assign(o2.stats,{arrivals:9,delaySum:10});
    expect(read()).toMatchObject({mean:10,targets:[]});
    Object.assign(e1.stats,{arrivals:2,delaySum:20});
    expect(read().targets).toEqual([]);
    e2.stats.arrivals=5;
    expect(read().targets.map(l=>l.id)).toEqual(['O','E1']);
    expect(read().mean).toBeCloseTo(120/17);
    expect(lineHistory(sim.trains).find(l=>l.id==='R')?.mean).toBeNull();
    sim.reset();
    expect(read().measured).toBe(0);
  });

  it('fige la cible à l’envoi et recalcule la consigne de la décision suivante', () => {
    const {sim,ticket}=referenceCase();
    const [a,b]=ticket.contenders.map(i=>sim.trains[i]);
    Object.assign(a.stats,{arrivals:10,delaySum:9000});
    const built=buildRequest(sim,{policy:POLICIES.catchUp.text.fr,includePressure:true})!;
    expect(built.policy).toContain(`Cible : ${a.spec.lineId}.`);
    expect(validateRequest(built.request).ok).toBe(true);
    expect(built.request.questions[ticket.id].instructions).toContain(built.policy);
    expect(built.request.questions.pressure.instructions).not.toContain('Cible :');
    Object.assign(b.stats,{arrivals:10,delaySum:11000});
    const record=interpret(sim,built,{[ticket.id]:{type:'choice',choice:a.spec.id,probabilities:{},confidence:null}})[0].record!;
    const spare=sim.trains.find(tr=>tr.spec.spare)!;
    sim.decisionMode='external';
    const next=openRelease(sim,spare,300,150,'Houx-Vert');
    const after=buildRequest(sim,{policy:POLICIES.catchUp.text.fr})!;
    expect(after.request.questions[next.id].instructions).toContain(`Cible : ${b.spec.lineId}.`);
    expect(record.modelVote?.policy).toBe(built.policy);
    expect(after.policy).toContain(catchUpContext(sim.panelSnapshot().lines));
  });

  it('compare des états et options identiques, avec deux effets opposés sur les arrivées, sans modifier la maquette', () => {
    const {sim,ticket}=referenceCase();
    const t=sim.t;
    const [a,b]=[COMPARISON_POLICIES.first,COMPARISON_POLICIES.second].map(p=>comparisonInput(sim,ticket,p.text.fr).request);
    expect(a.state).toEqual(b.state);
    expect(a.questions[ticket.id].criteria).toEqual(b.questions[ticket.id].criteria);
    expect(a.questions[ticket.id].instructions).toContain(COMPARISON_POLICIES.first.text.fr);
    expect(b.questions[ticket.id].instructions).toContain(COMPARISON_POLICIES.second.text.fr);
    const aa=projectArrival(sim,ticket,'F1').arrivals;
    const bb=projectArrival(sim,ticket,'F2').arrivals;
    expect(aa[0].delay).toBeLessThanOrEqual(PUNCTUAL);
    expect(bb[0].delay).toBeGreaterThan(PUNCTUAL);
    expect(aa[1].delay).toBeGreaterThan(PUNCTUAL);
    expect(bb[1].delay).toBeLessThanOrEqual(PUNCTUAL);
    expect(sim.t).toBe(t);
    expect(ticket.sent).toBe(false);
    expect(sim.openDecisions).toContain(ticket);
  });

  it('envoie chaque consigne pas à pas, y compris la consigne équilibrée par défaut, dans les limites du contrat', () => {
    const {sim,ticket}=referenceCase();
    for (const p of Object.values(POLICIES)) {
      const req=comparisonInput(sim,ticket,p.text.fr).request;
      expect(req.questions[ticket.id].instructions).toContain(p.text.fr);
      expect(validateRequest(req).ok).toBe(true);
    }
    expect(buildRequest(sim.forkForReplay(),{policy:POLICIES.balanced.text.fr})!.request.questions[ticket.id].instructions).not.toContain(POLICIES.balanced.text.fr);
  });

  it('transmet la priorité fret et les chargements des deux convois sans imposer leur ordre', () => {
    const {sim,ticket}=referenceCase();
    const policy=POLICIES.freight.text.fr;
    const {request}=buildRequest(sim,{policy,includePressure:true})!;
    expect(validateRequest(request).ok).toBe(true);
    expect(request.questions[ticket.id].instructions).toContain(policy);
    expect(Object.keys(request.questions[ticket.id].criteria ?? {}).sort()).toEqual(['F1','F2']);
    const cargo=sim.trains.filter(tr=>tr.spec.cls==='cargo');
    expect(request.state).toMatchObject({trains:expect.arrayContaining(cargo.map(tr=>expect.objectContaining({id:tr.spec.id,giftCrates:tr.gifts})))});
    expect(request.questions.pressure.instructions).not.toContain(policy);
  });

  it('mémorise le choix du modèle même si l’équité en impose un autre ; une probabilité absente reste absente', () => {
    const {sim,ticket}=referenceCase();
    const policy='Consigne personnelle pour F2.';
    const built=buildRequest(sim,{policy})!;
    sim.trains[ticket.contenders[0]].reqSince=sim.t-100;
    const [result]=interpret(sim,built,{[ticket.id]:{type:'choice',choice:'F2',probabilities:{F2:0.94},confidence:0.98}});
    expect(result.record).toMatchObject({applied:'F1',source:'azure',rejected:true,
      modelVote:{choice:'F2',policy,options:[{id:'F1',probability:null},{id:'F2',probability:0.94}]}});
    expect(sim.decisionLog.at(-1)).toEqual(result.record);
  });

  it('affiche les deux issues binaires ; la politique ne change pas la mesure de pression', () => {
    const {sim}=referenceCase();
    sim.decisionMode='external';
    const spare=sim.trains.find(tr=>tr.spec.spare)!;
    const d=openRelease(sim,spare,300,150,'Houx-Vert');
    const policy='é'.repeat(MAX_POLICY);
    const built=buildRequest(sim,{policy,includePressure:true})!;
    expect(validateRequest(built.request).ok).toBe(true);
    expect(built.request.questions[d.id].instructions).toContain(policy);
    expect(built.request.questions.pressure.instructions).not.toContain(policy);
    const [result]=interpret(sim,built,{[d.id]:{type:'noul',noul:0.25}});
    expect(result.record?.modelVote?.options.map(o=>o.probability)).toEqual([0.25,0.75]);
  });
});
