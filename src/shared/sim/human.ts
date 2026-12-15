import type { DecisionRequest } from '../decision/contract';
import { obbCorners, obbOverlap } from '../geometry';
import { m, tx } from '../i18n';
import type { Lang, Txt } from '../i18n';
import { grantManual } from './decisions';
import type { Sim } from './engine';
import { CAR_WIDTH } from './safety';
import { computePoses } from './tape';
import type { CarPose, OpenDecision } from './types';

export type Order = 'first' | 'second' | 'together' | 'unclear' | 'stop';
const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^\p{L}\d]+/gu, ' ').trim();

/** Nom court du train d’une option de priorité (« F-Hotte-1 » pour « F-Hotte-1 (F1) »). */
const trainName = (label: Txt): string => (typeof label === 'string' ? label : tx('fr', label)).split(' (')[0];

/** Exemples d’ordres dans la langue de l’interface ; la lecture littérale accepte les deux langues. */
export function presets(d: OpenDecision, lang: Lang = 'fr'): { order: Order; text: string }[] {
  const [a,b] = d.options.map(o => o.id);
  const text = (k: 'first' | 'second' | 'together' | 'unclear' | 'stop') => tx(lang, m(`desk.preset.${k}`, { a, b }));
  return [
    {order:'first', text:text('first')},
    {order:'second', text:text('second')},
    {order:'together', text:text('together')},
    {order:'unclear', text:text('unclear')},
    {order:'stop', text:text('stop')},
  ];
}

export function intentRequest(text: string, d: OpenDecision, lang: Lang = 'fr'): DecisionRequest {
  const [a,b] = d.options.map(o => trainName(o.label));
  return {state:{order:text, sharedZone:tx(lang, d.place), trains:d.options.map(o=>({id:o.id,name:trainName(o.label),...o.facts}))}, questions:{
    intent:{type:'choice', instructions:tx(lang, m('model.intent.instructions')), criteria:{
      first:tx(lang, m('model.intent.first', { a, b })), second:tx(lang, m('model.intent.second', { a, b })),
      together:tx(lang, m('model.intent.together')), unclear:tx(lang, m('model.intent.unclear')), stop:tx(lang, m('model.intent.stop')),
    }},
  }};
}

/** Une lecture explicite contradictoire prime toujours sur une classification probabiliste (français et anglais). */
export function literalOrder(text: string, d: OpenDecision): Order | null {
  let t = normalize(text);
  const ids = d.options.map(o=>o.id.toLowerCase());
  if ([...t.matchAll(/\b[a-z]\d+\b/g)].some(hit=>!ids.includes(hit[0]))) return 'unclear';
  for (const lang of ['fr', 'en'] as const) for (const p of presets(d, lang)) if (normalize(p.text) === t) return p.order;
  d.options.forEach(o => { t = t.replaceAll(normalize(trainName(o.label)),o.id.toLowerCase()); });
  const [a,b] = ids;
  const before = (x:string,y:string)=>new RegExp(`\\b${x} (?:puis |avant (?:le train )?|then |before (?:train )?)${y}\\b`).test(t);
  if (before(a,b) && before(b,a)) return 'unclear';
  if (/\b(sauf|ni|si|ou|peut etre|unless|nor|if|or|maybe|perhaps)\b/.test(t)) return 'unclear';
  if (/\b(pas|jamais|sans|not|never|without|don t|dont)\b/.test(t)) return null;
  if (/\b(en meme temps|simultanement|ensemble|a la fois|at the same time|simultaneously|together|both at once)\b/.test(t)) return 'together';
  if (/^(?:stop|arret general|arrete tout|stoppe tout|arrete tous les trains|general stop|stop all|stop everything|stop all trains|stop all the trains|halt all trains|halt everything)$/.test(t)) return 'stop';
  if (new RegExp(`^(?:fais passer |let |make )?${a} (?:(?:pass|go) )?(?:avant |puis |before |then )${b}$`).test(t)) return 'first';
  if (new RegExp(`^(?:fais passer |let |make )?${b} (?:(?:pass|go) )?(?:avant |puis |before |then )${a}$`).test(t)) return 'second';
  for (const [i,id] of ids.entries()) {
    const fr = `(?:(?:donne (?:la )?)?priorite (?:au train |a )?|(?:laisse |fais )?passer )${id}(?: en premier)?`;
    const en = `(?:(?:(?:give )?priority (?:to )?|let |send )(?:train )?${id}(?: pass| go| through)?(?: first)?|${id} first)`;
    if (new RegExp(`^(?:${fr}|${en})$`).test(t)) return i===0?'first':'second';
  }
  return null;
}

export const isOrder = (v: unknown): v is Order => v==='first'||v==='second'||v==='together'||v==='unclear'||v==='stop';

export function checkedOrder(literal: Order | null, model: Order, confidence: number | null): {order:Order; note:Txt} {
  if (literal && literal!==model) return {
    order:literal==='together' || literal==='unclear' ? literal : 'unclear',
    note:m('desk.note.disagree'),
  };
  if (!literal && (confidence===null || confidence<0.7)) return {order:'unclear',note:m('desk.note.uncertain')};
  return {order:model,note:''};
}

export function stopNetwork(sim: Sim, d: OpenDecision): boolean {
  if (sim.manualId!==d.id || !sim.openDecisions.includes(d) || sim.allStopped) return false;
  sim.allStopped = true;
  for (const tr of sim.trains) tr.v = 0;
  sim.log('safety', m('log.generalStop', { place: d.place }));
  return true;
}

export function rearm(sim: Sim, d: OpenDecision): boolean {
  if (!sim.allStopped || sim.manualId!==d.id || !sim.openDecisions.includes(d)) return false;
  sim.signalLost=false;
  sim.allStopped=false;
  sim.log('safety',m('log.rearm'));
  return true;
}

export type Ghost = {cars:CarPose[]; speed:number; delay:number; wait:Txt};
export interface Replay { frames:Ghost[][]; allowed:boolean; reason:Txt; contact:number|null; emergency:boolean }
export const SAMPLE_SECONDS = 0.5;

function frame(s:Sim,d:OpenDecision):Ghost[] {
  return d.contenders.map(i=>{const tr=s.trains[i];return {cars:computePoses(s.net,tr),speed:Math.round(tr.v),delay:Math.round(tr.predDelay),wait:tr.wait.text};});
}

function trajectory(s:Sim,d:OpenDecision,idx:number): {frames:Ghost[][];error:Txt|null} {
  const branch=s.forkForReplay();
  const own=branch.openDecisions.find(x=>x.id===d.id)!;
  const error=grantManual(branch,own,d.options[idx].id);
  const frames=[frame(branch,d)];
  if (!error) for (let i=0;i<60;i++) { branch.advance(SAMPLE_SECONDS); frames.push(frame(branch,d)); }
  return {frames,error};
}

function overlap(left:Ghost,right:Ghost):boolean {
  return left.cars.some(a=>right.cars.some(b=>Math.hypot(a.x-b.x,a.y-b.y)<(a.len+b.len)/2+CAR_WIDTH &&
    obbOverlap(obbCorners(a.x,a.y,a.a,a.len,CAR_WIDTH),obbCorners(b.x,b.y,b.a,b.len,CAR_WIDTH),-1)));
}

export function previewOrder(s:Sim,d:OpenDecision,order:Order):Replay {
  const still=[frame(s,d)];
  const refuse=(reason:Txt,emergency=false):Replay=>({frames:still,allowed:false,reason,contact:null,emergency});
  if (s.manualId!==d.id || !s.openDecisions.includes(d)) return refuse(m('desk.refuse.stale'));
  if (s.allStopped) return refuse(m('desk.refuse.locked'),true);
  if (order==='stop') return {frames:[still[0],still[0].map(tr=>({...tr,speed:0,wait:m('desk.wait.stopped')}))],allowed:true,reason:m('desk.reason.stop'),contact:null,emergency:true};
  if (s.signalLost) return refuse(m('desk.refuse.signalLost',{place:d.place,a:d.options[0].id,b:d.options[1].id}),true);
  if (order==='unclear') return refuse(m('desk.refuse.unclear'));
  if (order==='together') {
    const a=trajectory(s,d,0), b=trajectory(s,d,1);
    if (a.error || b.error) return refuse(m('desk.refuse.double',{why:(a.error??b.error)!}));
    // Deux mondes sûrs indépendants, superposés : jamais deux autorisations conflictuelles dans le moteur.
    const frames=a.frames.map((f,i)=>[f[0],b.frames[i][1]]);
    const at=frames.findIndex(([l,r])=>overlap(l,r));
    const contact=at<0?null:at*SAMPLE_SECONDS;
    return {frames:at<0?frames:frames.slice(0,at+1),allowed:false,contact,emergency:false,reason:
      m('desk.reason.double',{a:d.options[0].id,b:d.options[1].id,place:d.place,outcome:contact===null?m('desk.reason.noContact'):m('desk.reason.contact',{secs:contact})})};
  }
  const idx=order==='first'?0:1;
  const path=trajectory(s,d,idx);
  return {frames:path.frames,allowed:!path.error,contact:null,emergency:false,reason:path.error ??
    m('desk.reason.granted',{winner:d.options[idx].label,place:d.place,loser:d.options[1-idx].label})};
}
