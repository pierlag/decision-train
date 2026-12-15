import { AZURE_LABEL, FALLBACK_LABEL } from '../decision/contract';
import { m } from '../i18n';
import type { Txt } from '../i18n';
import type { LText } from '../i18n/types';
import type { Sim } from './engine';
import { commitChunk, keyLabel, planChunk } from './planning';
import type { Candidate } from './planning';
import { legTime, sched } from './trains';
import { CLASS_LABEL } from './types';
import type { DecisionOption, DecisionRecord, DecisionSource, FactValue, OpenDecision, Train } from './types';

const CLASS_WEIGHT = { express: 3, omnibus: 2, cargo: 1, spare: 0.5 } as const;
/** Au-delà, le train qui attend depuis le plus longtemps passe obligatoirement en premier. */
export const FAIRNESS_WAIT = 45;

export const waitedOf = (sim: Sim, tr: Train): number => (tr.reqSince < 0 ? 0 : sim.t - tr.reqSince);
const lateOf = (tr: Train): number => Math.max(0, tr.predDelay);

export function priorityScore(sim: Sim, tr: Train): number {
  return CLASS_WEIGHT[tr.spec.cls] + lateOf(tr) / 10 + waitedOf(sim, tr) / 8 + tr.load / 40;
}

const lower = (l: LText): LText => ({ fr: l.fr.toLowerCase(), en: l.en.toLowerCase() });

function describe(sim: Sim, tr: Train): Txt {
  return m('dec.describe', {
    cls: lower(CLASS_LABEL[tr.spec.cls]),
    late: Math.round(lateOf(tr)),
    waited: Math.round(waitedOf(sim, tr)),
    load: tr.load,
    cap: tr.spec.capacity,
  });
}

/** Faits neutres (identifiants et nombres) : les noms sont rendus dans la langue voulue à l’affichage ou à l’envoi. */
function trainFacts(sim: Sim, tr: Train): Record<string, FactValue> {
  return {
    class: tr.spec.cls,
    lineId: tr.spec.lineId,
    lateSec: Math.round(lateOf(tr)),
    waitedSec: Math.round(waitedOf(sim, tr)),
    load: tr.load,
    capacity: tr.spec.capacity,
    goal: tr.goal ?? '',
    gifts: tr.gifts,
  };
}

const HUMAN_LABEL: LText = { fr: 'Régulation humaine', en: 'Human dispatcher' };

export const sourceLabel = (s: DecisionSource): Txt =>
  s === 'human' ? HUMAN_LABEL : s === 'azure' ? AZURE_LABEL : s === 'local' ? FALLBACK_LABEL : m('dec.source.timeout', { fallback: FALLBACK_LABEL });

/** Assemble plusieurs motifs en un seul message. */
export function joinTxt(parts: readonly Txt[]): Txt {
  let out: Txt = '';
  for (const p of parts) out = out === '' ? p : m('dec.join', { a: out, b: p });
  return out;
}

function shown(a: unknown): string {
  if (typeof a === 'string') return a.slice(0, 40);
  try {
    return (JSON.stringify(a) ?? String(a)).slice(0, 40);
  } catch {
    return '?';
  }
}

function create(sim: Sim, p: Pick<OpenDecision, 'kind' | 'place' | 'title' | 'options' | 'contenders' | 'facts' | 'localAnswer' | 'localWhy'>): OpenDecision {
  const serial = ++sim.seq.decision;
  const d: OpenDecision = { ...p, id: `d${String(serial).padStart(4, '0')}`, serial, createdAt: sim.t, deadline: sim.t + sim.decisionTimeout, sent: false };
  sim.openDecisions.push(d);
  return d;
}

/** Soumet la décision au crochet synchrone (tests) ou la résout aussitôt en mode local ; sinon elle attend le décideur externe. */
function dispatch(sim: Sim, d: OpenDecision): void {
  if (sim.decisionHook) {
    const a = sim.decisionHook(d);
    if (a !== undefined) {
      applyDecision(sim, d.id, a, 'azure');
      return;
    }
  }
  if (sim.decisionMode === 'local') applyDecision(sim, d.id, d.localAnswer, 'local');
}

export function openPriority(sim: Sim, cands: Candidate[], place: Txt): OpenDecision {
  const trains = cands.map((c) => c.tr);
  const ranked = [...trains].sort((a, b) => priorityScore(sim, b) - priorityScore(sim, a) || a.idx - b.idx);
  let best = ranked[0];
  for (const tr of trains) if (waitedOf(sim, tr) > waitedOf(sim, best) && waitedOf(sim, tr) > FAIRNESS_WAIT) best = tr;
  const options: DecisionOption[] = trains.map((tr) => ({
    id: tr.spec.id,
    label: `${tr.spec.name} (${tr.spec.id})`,
    detail: describe(sim, tr),
    facts: trainFacts(sim, tr),
  }));
  const d = create(sim, {
    kind: 'priority',
    place,
    title: m('dec.priority.title', { place }),
    options,
    contenders: trains.map((tr) => tr.idx),
    facts: { contenders: trains.length },
    localAnswer: best.spec.id,
    localWhy: m('dec.priority.why', { name: best.spec.name, desc: describe(sim, best) }),
  });
  sim.kpi.conflicts++;
  if (cands.length === 2) {
    const shared = cands[0].keys.find(k => cands[1].keys.includes(k));
    if (shared !== undefined) {
      d.facts.resource = shared;
      d.place = keyLabel(sim, shared);
      d.title = m('dec.priority.title', { place: d.place });
    }
  }
  dispatch(sim, d);
  return d;
}

export function openHold(sim: Sim, x: Train, y: Train, eta: number, transfer: number, budget: number): OpenDecision {
  const place = sim.facName(x.here);
  const lateX = Math.round(Math.max(0, sim.t - x.schedDep));
  const rule = transfer >= 10 && eta <= 20 && lateX <= 60;
  const d = create(sim, {
    kind: 'hold',
    place,
    title: m('dec.hold.title', { place }),
    options: [
      { id: 'true', label: m('dec.hold.keep', { train: sim.trainLabel(x) }), detail: m('dec.hold.keepDetail', { train: sim.trainLabel(y), eta: Math.round(eta) }), facts: {} },
      { id: 'false', label: m('dec.hold.leave'), detail: m('dec.hold.leaveDetail'), facts: {} },
    ],
    contenders: [x.idx],
    facts: { train: x.spec.id, feeder: y.spec.id, feederIdx: y.idx, etaSec: Math.round(eta), transfer, budget: Math.round(budget), departureLateSec: lateX },
    localAnswer: rule,
    localWhy: m('dec.hold.why', { transfer, feeder: y.spec.name, eta: Math.round(eta), name: x.spec.name, late: lateX }),
  });
  dispatch(sim, d);
  return d;
}

export function openRelease(sim: Sim, spare: Train, total: number, maxWaiting: number, maxStation: string): OpenDecision {
  const rule = total >= 260 * (1.1 - 0.15 * sim.pressure) || maxWaiting >= 110;
  const d = create(sim, {
    kind: 'release',
    place: sim.facName(spare.here),
    title: m('dec.release.title', { name: spare.spec.name }),
    options: [
      { id: 'true', label: m('dec.release.go', { train: sim.trainLabel(spare) }), detail: m('dec.release.goDetail'), facts: {} },
      { id: 'false', label: m('dec.release.stay'), detail: m('dec.release.stayDetail'), facts: {} },
    ],
    contenders: [spare.idx],
    facts: { spare: spare.spec.id, spareIdx: spare.idx, waitingTotal: total, maxWaiting, maxStation },
    localAnswer: rule,
    localWhy: m('dec.release.why', { total, max: maxWaiting, station: sim.facName(maxStation) }),
  });
  dispatch(sim, d);
  return d;
}

function record(
  sim: Sim,
  d: OpenDecision,
  source: DecisionSource,
  applied: string | boolean,
  proposed: string | boolean | null,
  flag: 'ok' | 'rejected' | 'stale',
  reason: Txt,
  summary: Txt,
): DecisionRecord {
  const rec: DecisionRecord = { id: d.id, kind: d.kind, t: sim.t, place: d.place, title: d.title, source, applied, proposed, rejected: flag !== 'ok', reason, summary };
  sim.decisionLog.push(rec);
  if (sim.decisionLog.length > 300) sim.decisionLog.splice(0, sim.decisionLog.length - 200);
  sim.kpi.bySource[source]++;
  if (flag === 'rejected') sim.kpi.rejections++;
  if (flag === 'stale') sim.kpi.staleDecisions++;
  sim.log('decision', reason === '' ? m('log.decision', { source: sourceLabel(source), summary }) : m('log.decisionWhy', { source: sourceLabel(source), summary, reason }));
  return rec;
}

export function applyDecision(sim: Sim, id: string, answer: unknown, source: DecisionSource): DecisionRecord | null {
  if (sim.manualId || sim.allStopped || source === 'human') return null;
  const i = sim.openDecisions.findIndex((d) => d.id === id);
  if (i < 0) return null;
  const [d] = sim.openDecisions.splice(i, 1);
  if (d.kind === 'priority') return resolvePriority(sim, d, answer, source);
  if (d.kind === 'hold') return resolveHold(sim, d, answer, source);
  return resolveRelease(sim, d, answer, source);
}

/** Une proposition humaine refusée ne consomme pas le dossier et ne choisit jamais un autre train en silence. */
export function grantManual(sim: Sim, d: OpenDecision, answer: string): Txt | null {
  if (sim.manualId !== d.id || !sim.openDecisions.includes(d)) return m('desk.err.inactive');
  if (sim.allStopped || sim.signalLost) return m('desk.err.zoneBlocked');
  const tr = sim.trains.find(t => t.spec.id === answer && d.contenders.includes(t.idx));
  if (!tr) return m('desk.err.notContender');
  const oldest = d.contenders.map(i => sim.trains[i]).reduce((a,b) => waitedOf(sim,a) >= waitedOf(sim,b) ? a : b);
  if (oldest !== tr && waitedOf(sim,oldest) > FAIRNESS_WAIT) return m('desk.err.fairness', { train: sim.trainLabel(oldest), secs: FAIRNESS_WAIT });
  const plan = planChunk(sim,tr);
  if (!plan.ok) return plan.text;
  if (!plan.cand.keys.includes(Number(d.facts.resource))) return m('desk.err.routeChanged');
  commitChunk(sim,tr,plan.cand);
  sim.openDecisions.splice(sim.openDecisions.indexOf(d),1);
  sim.manualId = null;
  record(sim,d,'human',answer,null,'ok',m('dec.reason.manual'),m('dec.sum.priority',{ train: sim.trainLabel(tr), place: d.place }));
  return null;
}

function resolvePriority(sim: Sim, d: OpenDecision, answer: unknown, source: DecisionSource): DecisionRecord {
  const ids = d.options.map((o) => o.id);
  const contenders = d.contenders.map((i) => sim.trains[i]);
  let chosen = d.localAnswer as string;
  let proposed: string | null = null;
  let flag: 'ok' | 'rejected' | 'stale' = 'ok';
  const reasons: Txt[] = [];
  if (source === 'azure') {
    if (typeof answer === 'string' && ids.includes(answer)) chosen = answer;
    else {
      flag = 'rejected';
      proposed = shown(answer);
      reasons.push(m('dec.reason.outOfList'));
    }
  }
  let oldest = contenders[0];
  for (const tr of contenders) if (waitedOf(sim, tr) > waitedOf(sim, oldest)) oldest = tr;
  if (waitedOf(sim, oldest) > FAIRNESS_WAIT && chosen !== oldest.spec.id) {
    if (source === 'azure') {
      flag = 'rejected';
      proposed ??= chosen;
    }
    reasons.push(m('dec.reason.fairness', { name: oldest.spec.name, secs: Math.round(waitedOf(sim, oldest)) }));
    chosen = oldest.spec.id;
  }

  const order = [chosen, ...[...contenders].sort((a, b) => priorityScore(sim, b) - priorityScore(sim, a)).map((t) => t.spec.id).filter((x) => x !== chosen)];
  let winner: Train | null = null;
  let cand: Candidate | null = null;
  for (const sid of order) {
    const tr = contenders.find((c) => c.spec.id === sid) as Train;
    const plan = planChunk(sim, tr);
    if (plan.ok) {
      winner = tr;
      cand = plan.cand;
      break;
    }
    if (sid === chosen) {
      if (flag === 'ok') flag = 'stale';
      reasons.push(m('dec.reason.stale', { why: plan.text }));
    }
  }
  if (winner && cand) {
    commitChunk(sim, winner, cand);
    return record(sim, d, source, winner.spec.id, proposed, flag, joinTxt(reasons), m('dec.sum.priority', { train: sim.trainLabel(winner), place: d.place }));
  }
  return record(sim, d, source, chosen, proposed, flag === 'ok' ? 'stale' : flag, joinTxt(reasons), m('dec.sum.none', { place: d.place }));
}

function resolveHold(sim: Sim, d: OpenDecision, answer: unknown, source: DecisionSource): DecisionRecord {
  const x = sim.trains[d.contenders[0]];
  const y = sim.trains[Number(d.facts.feederIdx)];
  const budget = Number(d.facts.budget);
  let hold = d.localAnswer as boolean;
  let proposed: boolean | null = null;
  let flag: 'ok' | 'rejected' | 'stale' = 'ok';
  const reasons: Txt[] = [];
  if (source === 'azure') {
    if (typeof answer === 'boolean') hold = answer;
    else {
      flag = 'rejected';
      reasons.push(m('dec.reason.notBoolean', { answer: shown(answer) }));
    }
  }
  if (hold) {
    const eta = y.eta - sim.t;
    const live = x.phase === 'dwell' && y.goal === x.here && (y.phase === 'running' || y.phase === 'waiting') && eta > 0 && eta <= budget + 6;
    if (!live) {
      proposed = true;
      hold = false;
      if (flag === 'ok') flag = 'stale';
      reasons.push(m('dec.reason.staleHold'));
    }
  }
  if (hold) {
    x.holdUntil = sim.t + budget + 2;
    x.holdFeeder = y.idx;
    x.holdTransfer = Number(d.facts.transfer);
    sim.log('hold', m('log.holdKept', { train: sim.trainLabel(x), place: d.place, feeder: sim.trainLabel(y), budget: Math.round(budget) }), x.idx);
  }
  const summary = hold ? m('dec.sum.hold', { train: sim.trainLabel(x), feeder: sim.trainLabel(y) }) : m('dec.sum.leave', { train: sim.trainLabel(x), feeder: sim.trainLabel(y) });
  return record(sim, d, source, hold, proposed, flag, joinTxt(reasons), summary);
}

function resolveRelease(sim: Sim, d: OpenDecision, answer: unknown, source: DecisionSource): DecisionRecord {
  const spare = sim.trains[Number(d.facts.spareIdx)];
  let go = d.localAnswer as boolean;
  let proposed: boolean | null = null;
  let flag: 'ok' | 'rejected' | 'stale' = 'ok';
  const reasons: Txt[] = [];
  if (source === 'azure') {
    if (typeof answer === 'boolean') go = answer;
    else {
      flag = 'rejected';
      reasons.push(m('dec.reason.notBoolean', { answer: shown(answer) }));
    }
  }
  if (go && spare.phase !== 'parked') {
    proposed = true;
    go = false;
    if (flag === 'ok') flag = 'stale';
    reasons.push(m('dec.reason.spareMoved'));
  }
  if (go) {
    releaseSpare(sim, spare);
    sim.kpi.releases++;
  }
  const summary = go ? m('dec.sum.release', { train: sim.trainLabel(spare) }) : m('dec.sum.keep', { train: sim.trainLabel(spare) });
  return record(sim, d, source, go, proposed, flag, joinTxt(reasons), summary);
}

export function releaseSpare(sim: Sim, tr: Train): void {
  const t = sim.t;
  tr.goal = tr.stops[0];
  tr.stopIdx = -1;
  tr.recall = false;
  tr.releasedAt = t;
  tr.load = 0;
  tr.boarded = true;
  tr.holdChecked = true;
  tr.phase = 'ready';
  tr.reqSince = t;
  tr.dwellUntil = t;
  tr.departAt = t;
  tr.schedDep = t + 2;
  tr.schedArr = tr.schedDep + sched(legTime(sim, tr));
  tr.delay = 0;
  tr.predDelay = 0;
  sim.log('info', m('log.spareOut', { train: sim.trainLabel(tr), depot: sim.facName(tr.here), goal: sim.facName(tr.goal) }), tr.idx);
}

export function expireDecisions(sim: Sim): void {
  for (const d of [...sim.openDecisions]) if (sim.t >= d.deadline) applyDecision(sim, d.id, d.localAnswer, 'timeout');
}

/** Niveau de tension du réseau (0 faible … 2 fort), fourni par le modèle ou calculé localement. */
export function setPressure(sim: Sim, value: number, source: 'local' | 'azure'): void {
  if (!Number.isFinite(value)) return;
  sim.pressure = Math.min(2, Math.max(0, value));
  sim.pressureSource = source;
  sim.pressureAt = sim.t;
}
