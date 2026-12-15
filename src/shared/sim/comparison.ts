import { Sim } from './engine';
import { buildRequest } from './questions';
import { nextSharedTrack } from './scenario';
import { DT } from './kinematics';
import type { OpenDecision } from './types';
import { LIMITS } from '../decision/contract';
import type { DecisionRequest, Question } from '../decision/contract';
import { m, MsgError, t, tx } from '../i18n';
import type { Lang } from '../i18n';
import type { LText } from '../i18n/types';

/** Un seul instant de référence, indépendant des incidents et de la vitesse de la page. */
export function referenceCase() {
  const sim = new Sim({seed:1});
  const ticket = nextSharedTrack(sim);
  if (!ticket || !['F1','F2'].every(id=>ticket.options.some(o=>o.id===id))) throw new MsgError(m('step.err.reference'));
  return {sim,ticket};
}

export function comparisonInput(sim: Sim, d: OpenDecision, policy: string, lang: Lang = 'fr') {
  const copy = sim.forkForReplay();
  for (const ticket of copy.openDecisions) ticket.sent = ticket.id !== d.id;
  const built = buildRequest(copy,{maxDecisions:1,policy,alwaysPolicy:true,lang});
  if (!built || built.decisionIds[0] !== d.id) throw new MsgError(m('step.err.question'));
  return built;
}

export const VERDICT_QUESTION = 'verdict';
export const IMPACT_QUESTIONS = ['impact_A','impact_B'] as const;
/** Du plus défavorable au plus favorable (ordre imposé par les questions « score »), dans la langue de la requête. */
export const IMPACT_LEVELS: Record<Lang, readonly string[]> = {
  en: ['adds a lot of network delay','adds some network delay','no visible effect','reduces some network delay','reduces a lot of network delay'],
  fr: ['ajoute beaucoup de retard au réseau','ajoute un peu de retard au réseau','aucun effet visible','réduit un peu le retard du réseau','réduit beaucoup le retard du réseau'],
};
/** Libellés affichés dans l’interface pour ces mêmes niveaux (même ordre). */
export const IMPACT_LABEL: readonly LText[] = [
  {fr:'Ajoute beaucoup de retard', en:'Adds a lot of delay'},
  {fr:'Ajoute un peu de retard', en:'Adds a little delay'},
  {fr:'Sans effet visible', en:'No visible effect'},
  {fr:'Réduit un peu les retards', en:'Reduces delays a little'},
  {fr:'Réduit nettement les retards', en:'Clearly reduces delays'},
];
/** La légende renvoyée correspond-elle à l’une de nos échelles (dans l’une ou l’autre langue) ? Alors on l’affiche par indice. */
export const isImpactLegend = (legend: readonly string[]): boolean =>
  Object.values(IMPACT_LEVELS).some(levels => legend.length === levels.length && legend.every((l,i)=>l===levels[i]));

const cut = (s: string, n: number) => s.length <= n ? s : `${s.slice(0, n - 3)}...`;

/**
 * Troisième appel Decision : sur le même état gelé, le modèle départage les deux consignes et prédit l’effet de
 * l’action recommandée par chacune. Aucune projection locale n’est utilisée.
 */
export function verdictRequest(base: DecisionRequest, d: OpenDecision, tried: {prompt: string; action: string}[], lang: Lang = 'fr'): DecisionRequest {
  const name = ['A','B'];
  const place = tx(lang, d.place);
  const criteria: Record<string,string> = {};
  tried.forEach((p,i)=>{ criteria[name[i]] = cut(t(lang,'model.verdict.option',{id:name[i], prompt:cut(p.prompt.replace(/\s+/g,' '),230), action:p.action}), LIMITS.maxCriterion); });
  const questions: Record<string, Question> = {
    [VERDICT_QUESTION]: {
      type:'choice',
      instructions: cut(t(lang,'model.verdict.instructions',{id:d.id, title:tx(lang,d.title), place}), LIMITS.maxInstructions),
      criteria,
    },
  };
  tried.forEach((p,i)=>{
    questions[IMPACT_QUESTIONS[i]] = {
      type:'score',
      instructions: cut(t(lang,'model.impact.instructions',{id:d.id, place, action:p.action}), LIMITS.maxInstructions),
      criteria: [...IMPACT_LEVELS[lang]],
    };
  });
  return {state: base.state, questions};
}

export function projectArrival(sim: Sim, d: OpenDecision, choice: string) {
  const branch = sim.forkForReplay();
  const decision = branch.applyDecision(d.id,choice,'azure');
  if (!decision) throw new MsgError(m('step.err.replay'));
  const arrivals = d.contenders.map(i=>({id:sim.trains[i].spec.id, destination:sim.facName(sim.trains[i].goal),delay:null as number|null}));
  for (let k=0;k<300/DT && arrivals.some(a=>a.delay===null);k++) {
    branch.step();
    d.contenders.forEach((i,j)=>{
      if (arrivals[j].delay===null && branch.trains[i].stats.arrivals>sim.trains[i].stats.arrivals)
        arrivals[j].delay=branch.trains[i].delay;
    });
  }
  return {applied:decision.applied,reason:decision.rejected?decision.reason:'',arrivals};
}
