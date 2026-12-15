import { describe, expect, it } from 'vitest';
import { Runner } from '../../src/client/runner';
import { StepReview, stepPresetLabel, translateStepPrompt } from '../../src/client/stepReview';
import { normalizeResponse } from '../../src/shared/decision/contract';
import type { DecisionOutcome, DecisionRequest } from '../../src/shared/decision/contract';
import type { Lang } from '../../src/shared/i18n';
import { VERDICT_QUESTION } from '../../src/shared/sim/comparison';
import { POLICIES, policyText } from '../../src/shared/sim/policy';
import { openRelease } from '../../src/shared/sim/decisions';

const failed: DecisionOutcome={ok:false,error:{kind:'network',message:'Réseau injoignable',retryable:true},durationMs:10};

function setup(evaluate:(request:DecisionRequest)=>Promise<DecisionOutcome>) {
  const runner=new Runner();
  runner.sim.decisionMode='external';
  runner.setStepMode(true);
  const review=new StepReview(runner,()=>POLICIES.balanced.text.fr,()=>true,evaluate);
  runner.store.subscribe(()=>review.sync());
  runner.sim.advance(25);
  runner.publish();
  return {runner,review,ticket:runner.stepTicket!};
}

function answersFor(request:DecisionRequest) {
  const out: Record<string,unknown>={};
  for (const [name,q] of Object.entries(request.questions)) {
    if (q.type==='choice') { const ids=Object.keys(q.criteria); const choice=ids[ids.length-1]; out[name]={type:'choice',choice,confidence:0.7,probabilities:Object.fromEntries(ids.map(id=>[id,id===choice?0.7:0.3/Math.max(1,ids.length-1)]))}; }
    else if (q.type==='score') out[name]={type:'score',score:1.2,legend:q.criteria,confidence:0.6,probabilities:Object.fromEntries(q.criteria.map((_,i)=>[String(i),i===1?0.6:0.4/(q.criteria.length-1)]))};
    else out[name]={type:'noul',noul:0.8};
  }
  return out;
}

describe('Confirmation en pas à pas',()=>{
  it('ignore une comparaison périmée après remise à zéro, même si le même identifiant réapparaît',async()=>{
    const pendingCalls: ((out:DecisionOutcome)=>void)[]=[];
    const finish=(out:DecisionOutcome)=>pendingCalls.forEach(r=>r(out));
    const {runner,review,ticket}=setup(()=>new Promise(r=>{pendingCalls.push(r);}));
    const pending=review.compare();
    expect(review.store.get().busy).toBe(true);
    runner.reset();
    runner.sim.advance(25);
    runner.publish();
    expect(runner.stepTicket?.id).toBe(ticket.id);
    finish(failed);
    await pending;
    review.apply(ticket,'local');
    expect(runner.sim.decisionLog).toHaveLength(0);
    expect(review.store.get()).toMatchObject({busy:false,error:'',trials:[]});
  });

  it('conserve le ticket après une erreur et ne valide que le premier des deux billets ouverts',async()=>{
    const {runner,review,ticket}=setup(async()=>failed);
    const sim=runner.sim;
    const next=openRelease(sim,sim.trains.find(tr=>tr.spec.spare)!,120,30,'Lac-Gelé');
    await review.compare();
    expect(review.store.get()).toMatchObject({busy:false,error:failed.error.message,trials:[]});
    expect(sim.decisionLog).toHaveLength(0);
    review.apply(ticket,'local');
    review.apply(ticket,'local');
    expect(sim.decisionLog).toHaveLength(1);
    expect(sim.decisionLog[0]).toMatchObject({id:ticket.id,source:'local',stepApproval:'local'});
    expect(runner.stepTicket).toBe(next);
  });

  it('demande à Decision de départager A et B et affiche l’impact de chaque consigne',async()=>{
    const seen: DecisionRequest[]=[];
    const {runner,review,ticket}=setup(async(request)=>{
      seen.push(request);
      const n=normalizeResponse({answers:answersFor(request)},request);
      if (!n.ok) throw new Error(n.issues.join(' '));
      return {ok:true,requestId:'r',model:'m',deployment:'d',durationMs:5,evaluationTimeMs:1,usage:null,answers:n.answers,raw:{}} as DecisionOutcome;
    });
    await review.compare();
    const s=review.store.get();
    expect(s.error).toBe('');
    expect(seen).toHaveLength(3);
    expect(Object.keys(seen[0].questions)).toContain(ticket.id);
    expect(Object.keys(seen[2].questions)).toEqual([VERDICT_QUESTION,'impact_A','impact_B']);
    expect(s.verdict).toMatchObject({choice:'B'});
    expect(s.trials.map(t=>t.impact?.type)).toEqual(['score','score']);
    expect(runner.sim.decisionLog).toHaveLength(0);
    review.apply(ticket,s.verdict!.choice==='A'?0:1);
    expect(runner.sim.decisionLog[0]).toMatchObject({id:ticket.id,stepApproval:'B'});
  });
});

describe('Langue de la confirmation en pas à pas',()=>{
  function setupLang(first:Lang,evaluate:(request:DecisionRequest)=>Promise<DecisionOutcome>) {
    const ref={lang:first};
    const runner=new Runner();
    runner.sim.decisionMode='external';
    runner.setStepMode(true);
    const review=new StepReview(runner,()=>policyText('balanced',ref.lang),()=>true,evaluate,false,()=>ref.lang);
    runner.store.subscribe(()=>review.sync());
    runner.sim.advance(25);
    runner.publish();
    return {ref,runner,review,ticket:runner.stepTicket!};
  }

  it('traduit les exemples des deux champs quand la langue change, mais jamais un texte saisi à la main',()=>{
    const {ref,review,ticket}=setupLang('fr',async()=>failed);
    const [a,b]=review.store.get().prompts;
    expect(a).toBe(policyText('balanced','fr'));
    expect(stepPresetLabel(ticket,b,'fr')).not.toBeNull();
    ref.lang='en';
    review.relocalize();
    const en=review.store.get().prompts;
    expect(en[0]).toBe(policyText('balanced','en'));
    expect(en[1]).toBe(translateStepPrompt(ticket,b,'en'));
    expect(en[1]).not.toBe(b);
    expect(stepPresetLabel(ticket,en[1],'fr')).toBe(stepPresetLabel(ticket,b,'fr'));
    review.edit(1,'Ma consigne à moi.');
    ref.lang='fr';
    review.relocalize();
    expect(review.store.get().prompts).toEqual([policyText('balanced','fr'),'Ma consigne à moi.']);
    expect(stepPresetLabel(ticket,'Ma consigne à moi.','en')).toBeNull();
  });

  it.each(['fr','en'] as const)('envoie les trois appels dans la langue %s ; les essais déjà reçus gardent leur texte après un changement de langue',async(lang)=>{
    const seen: DecisionRequest[]=[];
    const {ref,review,ticket}=setupLang(lang,async(request)=>{
      seen.push(request);
      const n=normalizeResponse({answers:answersFor(request)},request);
      if (!n.ok) throw new Error(n.issues.join(' '));
      return {ok:true,requestId:'r',model:'m',deployment:'d',durationMs:5,evaluationTimeMs:1,usage:null,answers:n.answers,raw:{}} as DecisionOutcome;
    });
    const [a,b]=review.store.get().prompts;
    await review.compare();
    expect(seen).toHaveLength(3);
    const scenario=lang==='fr'?'Simulation de régulation':'Christmas toy-railway dispatching simulation';
    const foreign=lang==='fr'?'Christmas toy-railway':'Simulation de régulation';
    for (const request of seen) {
      expect(JSON.stringify(request)).toContain(scenario);
      expect(JSON.stringify(request)).not.toContain(foreign);
    }
    expect(seen[0].questions[ticket.id].instructions).toContain(policyText('balanced',lang));
    expect(seen[0].questions[ticket.id].instructions).toContain(a);
    expect(seen[1].questions[ticket.id].instructions).toContain(b);
    const sent=review.store.get().trials.map(tr=>tr.prompt);
    expect(sent).toEqual([a,b]);
    ref.lang=lang==='fr'?'en':'fr';
    review.relocalize();
    expect(review.store.get().trials.map(tr=>tr.prompt)).toEqual(sent);
  });
});