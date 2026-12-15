import { m } from '../i18n';
import type { Txt } from '../i18n';
import { findRoute } from '../network/routing';
import { dirEdge, dirSign } from '../network/types';
import type { Network } from '../network/types';
import type { Sim } from './engine';
import { MARGIN, stopOffset } from './kinematics';
import { lastDe, tapeEnd } from './tape';
import type { Train } from './types';

/** Les aiguillages partagent l’espace des clés de ressources avec les arêtes (clé = NODE_KEY + nœud). */
export const NODE_KEY = 100000;

export interface Transit {
  node: number;
  inEdge: number;
  outEdge: number;
}

/** Tronçon de réservation : de la voie actuelle jusqu’à la première voie d’installation de l’itinéraire. */
export interface Candidate {
  tr: Train;
  chunk: number[];
  rest: number[];
  endsAtGoal: boolean;
  keys: number[];
  transits: Transit[];
  deviating: boolean;
}

export type Plan =
  | { ok: true; cand: Candidate }
  | { ok: false; reason: 'closed' | 'noroute' | 'resource' | 'stall'; text: Txt; blockers: number[] };

const endNode = (net: Network, de: number): number => {
  const e = net.edges[dirEdge(de)];
  return dirSign(de) > 0 ? e.b : e.a;
};

/** Nom lisible d’une ressource (arête ou aiguillage). */
export function keyLabel(sim: Sim, key: number): Txt {
  if (key >= NODE_KEY) {
    const n = sim.net.nodes[key - NODE_KEY];
    return n.facility ? m('place.switchAt', { place: sim.facName(n.facility) }) : m('place.switch', { id: n.id });
  }
  return sim.net.edges[key].label;
}

export function planChunk(sim: Sim, tr: Train, avoid?: ReadonlySet<number>): Plan {
  if (tr.phase === 'stalled') return { ok:false, reason:'stall', text: m('plan.stalled'), blockers:[] };
  const net = sim.net;
  const goal = tr.goal;
  if (!goal) return { ok: false, reason: 'noroute', text: m('plan.noDestination'), blockers: [] };
  const start = lastDe(tr);
  const penalty = (e: number): number => {
    const track = net.edges[e].kind === 'track';
    let c = 0;
    const o = sim.edgeOwner[e];
    if (o >= 0 && o !== tr.idx) c += track ? 1000 : 120;
    if (avoid && avoid.has(e)) c += track ? 1000 : 120;
    return c;
  };
  const nominal = findRoute(net, { start, goal, penalty });
  if (!nominal) return { ok: false, reason: 'noroute', text: m('plan.noRoute', { goal: sim.facName(goal) }), blockers: [] };

  let route = nominal;
  let deviating = false;
  let effWait = 0;
  let dist = 0;
  for (const de of nominal.path) {
    const ei = dirEdge(de);
    const rem = sim.closureRemaining(ei);
    if (rem > 0) effWait = Math.max(effWait, rem - dist / 85);
    dist += net.edges[ei].length;
  }
  if (effWait > 2) {
    const alt = findRoute(net, { start, goal, penalty, blocked: (e) => sim.closureRemaining(e) > 0 });
    if (alt && alt.cost <= nominal.cost + 90 * effWait) {
      route = alt;
      deviating = true;
    }
  }

  const chunk: number[] = [];
  let endsAtGoal = false;
  for (const de of route.path) {
    chunk.push(de);
    const e = net.edges[dirEdge(de)];
    if (e.kind === 'track') {
      endsAtGoal = e.facility === goal;
      break;
    }
  }
  const rest = route.path.slice(chunk.length);

  const keys: number[] = [];
  const transits: Transit[] = [];
  let prev = start;
  for (const de of chunk) {
    const node = endNode(net, prev);
    if (net.nodes[node].kind === 'switch') {
      keys.push(NODE_KEY + node);
      transits.push({ node, inEdge: dirEdge(prev), outEdge: dirEdge(de) });
    }
    keys.push(dirEdge(de));
    prev = de;
  }
  const cand: Candidate = { tr, chunk, rest, endsAtGoal, keys, transits, deviating };

  const blockers = new Set<number>();
  let closedKey = -1;
  let busyKey = -1;
  for (const key of keys) {
    if (key >= NODE_KEY) {
      const o = sim.nodeOwner[key - NODE_KEY];
      if (o >= 0 && o !== tr.idx) {
        blockers.add(o);
        if (busyKey < 0) busyKey = key;
      }
    } else {
      if (closedKey < 0 && sim.isClosed(key)) closedKey = key;
      const o = sim.edgeOwner[key];
      if (o >= 0 && o !== tr.idx) {
        blockers.add(o);
        if (busyKey < 0) busyKey = key;
      }
    }
  }
  if (closedKey >= 0) {
    const secs = Math.ceil(sim.closureRemaining(closedKey));
    return { ok: false, reason: 'closed', text: m('plan.closed', { res: keyLabel(sim, closedKey), secs }), blockers: [] };
  }
  if (blockers.size > 0) {
    const names = [...blockers].map((i) => sim.trains[i].spec.name).join(', ');
    return { ok: false, reason: 'resource', text: m('plan.busy', { res: keyLabel(sim, busyKey), names }), blockers: [...blockers] };
  }
  return { ok: true, cand };
}

/** Réserve atomiquement le tronçon (le plan doit avoir été validé dans le même instant). */
export function commitChunk(sim: Sim, tr: Train, c: Candidate): void {
  const net = sim.net;
  let a0 = tapeEnd(tr);
  let prev = lastDe(tr);
  for (const de of c.chunk) {
    const ei = dirEdge(de);
    const e = net.edges[ei];
    const node = endNode(net, prev);
    const nd = net.nodes[node];
    if (nd.kind === 'switch') {
      const inEdge = dirEdge(prev);
      sim.nodeOwner[node] = tr.idx;
      sim.setTo[node] = nd.stem === inEdge ? ei : inEdge;
      tr.nodeHolds.push({ node, off: a0, at: a0 + Math.min(nd.zone, e.length) + MARGIN, inEdge, outEdge: ei });
    }
    sim.edgeOwner[ei] = tr.idx;
    tr.tape.push({ de, edge: ei, dir: dirSign(de), a0, len: e.length, vmax: e.vmax });
    tr.edgeHolds.push({ edge: ei, at: a0 + e.length + MARGIN });
    a0 += e.length;
    prev = de;
  }
  const last = tr.tape[tr.tape.length - 1];
  tr.auth = last.a0 + stopOffset(net.edges[last.edge], last.dir);
  tr.endsAtGoal = c.endsAtGoal;
  tr.route = c.rest;
  tr.reqSince = -1;
  if (c.deviating && !tr.deviation) {
    tr.deviation = true;
    sim.kpi.deviations++;
    sim.log('deviation', m('log.deviation', { train: sim.trainLabel(tr), goal: sim.facName(tr.goal) }), tr.idx);
  }
  if (tr.phase === 'ready' || tr.phase === 'waiting') {
    tr.phase = 'running';
    tr.here = null;
    tr.holdFeeder = -1;
    sim.clearWait(tr);
  }
}
