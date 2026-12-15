import { openPriority } from './decisions';
import { m } from '../i18n';
import type { Txt } from '../i18n';
import type { Sim } from './engine';
import { CLASS_PARAMS } from './fleet';
import { BRAKE_FACTOR } from './kinematics';
import { NODE_KEY, commitChunk, keyLabel, planChunk } from './planning';
import type { Candidate } from './planning';
import type { Train } from './types';

/** Un train demande sa prochaine bande de voie quand il est à l’arrêt, ou qu’il approche de la fin de son autorité. */
function wantsChunk(tr: Train): boolean {
  if (!tr.goal) return false;
  if (tr.phase === 'ready' || tr.phase === 'waiting') return true;
  if (tr.phase !== 'running' || tr.endsAtGoal) return false;
  const brake = (tr.v * tr.v) / (2 * BRAKE_FACTOR * CLASS_PARAMS[tr.spec.cls].brake);
  return tr.auth - tr.s <= brake + 200 + 0.6 * tr.v;
}

const stopped = (tr: Train): boolean => tr.phase === 'ready' || tr.phase === 'waiting';

/**
 * Arbitrage des réservations (toutes les 0,3 s). Les demandes sans conflit sont accordées dans l’ordre d’arrivée ;
 * lorsque plusieurs trains réclament les mêmes ressources, un choix de priorité est ouvert.
 */
export function arbitrate(sim: Sim): void {
  const t = sim.t;
  const reqs: Train[] = [];
  for (const tr of sim.trains) {
    if (!wantsChunk(tr)) continue;
    if (tr.reqSince < 0) tr.reqSince = t;
    reqs.push(tr);
  }
  if (reqs.length === 0) return;

  // Ressources déjà revendiquées par les décisions de priorité en cours.
  const decided = new Set<number>();
  const openKeys = new Map<number, number[]>();
  for (const d of sim.openDecisions) {
    if (d.kind !== 'priority') continue;
    for (const idx of d.contenders) {
      decided.add(idx);
      const plan = planChunk(sim, sim.trains[idx]);
      if (!plan.ok) continue;
      for (const key of plan.cand.keys) {
        const list = openKeys.get(key);
        if (list) list.push(idx);
        else openKeys.set(key, [idx]);
      }
    }
  }

  const rest = reqs.filter((tr) => !decided.has(tr.idx)).sort((a, b) => a.reqSince - b.reqSince || a.idx - b.idx);
  const items: Candidate[] = [];
  const parent: number[] = [];
  const owner = new Map<number, number>();
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const hit = (keys: readonly number[]): number => {
    for (const k of keys) if (owner.has(k) || openKeys.has(k)) return k;
    return -1;
  };

  for (const tr of rest) {
    let plan = planChunk(sim, tr);
    if (plan.ok && hit(plan.cand.keys) >= 0) {
      const avoid = new Set<number>();
      for (const k of owner.keys()) if (k < NODE_KEY) avoid.add(k);
      for (const k of openKeys.keys()) if (k < NODE_KEY) avoid.add(k);
      const alt = planChunk(sim, tr, avoid);
      if (alt.ok && hit(alt.cand.keys) < 0) plan = alt;
    }
    if (!plan.ok) {
      if (stopped(tr)) sim.setWait(tr, plan.reason, plan.text, plan.blockers);
      continue;
    }
    const open = plan.cand.keys.find((k) => openKeys.has(k));
    if (open !== undefined) {
      if (stopped(tr)) sim.setWait(tr, 'resource', m('wait.arbitrating', { res: keyLabel(sim, open) }), openKeys.get(open) ?? []);
      continue;
    }
    const i = items.length;
    items.push(plan.cand);
    parent.push(i);
    for (const k of plan.cand.keys) {
      const j = owner.get(k);
      if (j === undefined) owner.set(k, i);
      else parent[find(i)] = find(j);
    }
  }

  const groups = new Map<number, number[]>();
  for (let i = 0; i < items.length; i++) {
    const r = find(i);
    const list = groups.get(r);
    if (list) list.push(i);
    else groups.set(r, [i]);
  }
  for (const g of groups.values()) if (g.length === 1) commitChunk(sim, items[g[0]].tr, items[g[0]]);
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const cands = g.map((i) => items[i]);
    const place = sharedPlace(sim, cands);
    for (const c of cands) {
      if (stopped(c.tr)) {
        sim.setWait(c.tr, 'decision', m('wait.arbitration', { place }), cands.filter((o) => o !== c).map((o) => o.tr.idx));
      }
    }
    openPriority(sim, cands, place);
  }
}

function sharedPlace(sim: Sim, cands: Candidate[]): Txt {
  const seen = new Set<number>();
  for (const k of cands[0].keys) seen.add(k);
  for (let i = 1; i < cands.length; i++) {
    for (const k of cands[i].keys) if (seen.has(k) && k < NODE_KEY) return sim.net.edges[k].label;
  }
  for (let i = 1; i < cands.length; i++) {
    for (const k of cands[i].keys) if (seen.has(k)) return keyLabel(sim, k);
  }
  return m('place.shared');
}
