import { obbCorners, obbOverlap } from '../geometry';
import type { Vec } from '../geometry';
import { m } from '../i18n';
import type { Txt } from '../i18n';
import type { Sim } from './engine';
import { CLASS_PARAMS } from './fleet';
import { FAILED_CROSSING_SPEED } from './motion';
import { crossingSpan } from './tape';
import type { Train, WaitKind } from './types';

/**
 * Validateur de sécurité déterministe. Il ne consulte jamais le contrôleur de décision : il relit l’état
 * physique du simulateur (positions, réservations, aiguillages, barrières) et déclenche un arrêt d’urgence
 * dès qu’un invariant est violé. Les tests exigent qu’il ne se déclenche jamais en fonctionnement normal.
 */
export const CAR_WIDTH = 16;
const STOP_SLACK = 4;
const SPEED_SLACK = 4;
const ESTOP_SECONDS = 5;

function flag(sim: Sim, tr: Train, why: Txt): void {
  if (sim.t < tr.estopUntil) return;
  tr.estopUntil = sim.t + ESTOP_SECONDS;
  sim.kpi.violations++;
  sim.log('safety', m('log.safetyStop', { train: sim.trainLabel(tr), why }), tr.idx);
}

interface Box {
  idx: number;
  x: number;
  y: number;
  r: number;
  corners: Vec[];
}

function boxesOf(sim: Sim, tr: Train): Box[] {
  return sim.carPoses(tr).map((c) => ({
    idx: tr.idx,
    x: c.x,
    y: c.y,
    r: Math.hypot(c.len / 2, CAR_WIDTH / 2) + 0.5,
    corners: obbCorners(c.x, c.y, c.a, c.len, CAR_WIDTH),
  }));
}

function checkCollisions(sim: Sim): void {
  const all = sim.trains.map((tr) => boxesOf(sim, tr));
  const near = new Set<number>();
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      let hit = false;
      let close = false;
      for (const a of all[i]) {
        for (const b of all[j]) {
          if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r + 2.5) continue;
          if (obbOverlap(a.corners, b.corners, -1)) hit = true;
          else if (obbOverlap(a.corners, b.corners, 2)) close = true;
        }
      }
      if (hit) {
        flag(sim, sim.trains[i], m('safety.collision', { train: sim.trainLabel(sim.trains[j]) }));
        flag(sim, sim.trains[j], m('safety.collision', { train: sim.trainLabel(sim.trains[i]) }));
      } else if (close) {
        const key = i * 64 + j;
        near.add(key);
        if (!sim.nearActive.has(key)) {
          sim.kpi.nearMisses++;
          sim.log('safety', m('log.nearMiss', { a: sim.trainLabel(sim.trains[i]), b: sim.trainLabel(sim.trains[j]) }));
        }
      }
    }
  }
  sim.nearActive = near;
}

/** Invariants propres à chaque train : réservations, aiguillages, barrières, autorité, vitesse. */
function checkTrain(sim: Sim, tr: Train): void {
  const net = sim.net;
  const tail = tr.s - tr.len;
  let vLimit = Infinity;
  for (const el of tr.tape) {
    if (el.a0 < tr.s && el.a0 + el.len > tail) {
      if (sim.edgeOwner[el.edge] !== tr.idx) flag(sim, tr, m('safety.noReservation', { res: net.edges[el.edge].label }));
      if (el.vmax < vLimit) vLimit = el.vmax;
    }
  }
  for (let k = 1; k < tr.tape.length; k++) {
    const prev = tr.tape[k - 1];
    const cur = tr.tape[k];
    const pe = net.edges[prev.edge];
    const node = prev.dir > 0 ? pe.b : pe.a;
    const nd = net.nodes[node];
    if (nd.kind !== 'switch') continue;
    const off = cur.a0;
    if (tail < off + Math.min(nd.zone, cur.len) && tr.s > off - Math.min(nd.zone, prev.len)) {
      if (sim.nodeOwner[node] !== tr.idx) flag(sim, tr, m('safety.switchNoReservation', { id: nd.id }));
      else if (sim.setTo[node] !== (nd.stem === prev.edge ? cur.edge : prev.edge)) flag(sim, tr, m('safety.switchMisset', { id: nd.id }));
    }
  }
  for (const cr of sim.crossings) {
    const sp = crossingSpan(tr.tape, cr);
    if (!sp || !(tr.s > sp[0] && tail < sp[1])) continue;
    if (cr.arm < 0.98) flag(sim, tr, m('safety.gateUp', { name: cr.def.name }));
    else if (cr.state === 'failed' && tr.v > FAILED_CROSSING_SPEED + SPEED_SLACK) flag(sim, tr, m('safety.crossingTooFast', { name: cr.def.name }));
  }
  if (tr.s > tr.auth + 0.02) flag(sim, tr, m('safety.pastAuthority'));
  const p = CLASS_PARAMS[tr.spec.cls];
  if (tr.v * tr.v > 2 * p.brake * Math.max(0, tr.auth - tr.s) + STOP_SLACK) flag(sim, tr, m('safety.cannotStop'));
  if (tr.v > vLimit + SPEED_SLACK) flag(sim, tr, m('safety.overspeed', { v: Math.round(tr.v), limit: vLimit }));
}

export function validate(sim: Sim): void {
  checkCollisions(sim);
  for (const tr of sim.trains) checkTrain(sim, tr);
}

const COUNTED: ReadonlySet<WaitKind> = new Set<WaitKind>(['resource', 'closed', 'noroute', 'decision', 'barrier']);
const cycleSeen = new WeakMap<Sim, Map<string, number>>();
const CYCLE_GRACE = 20;

function findCycles(adj: Map<number, number[]>): number[][] {
  const cycles: number[][] = [];
  const mark = new Map<number, 1 | 2>();
  const stack: number[] = [];
  const visit = (u: number): void => {
    mark.set(u, 1);
    stack.push(u);
    for (const w of adj.get(u) ?? []) {
      const state = mark.get(w);
      if (state === undefined) visit(w);
      else if (state === 1) cycles.push(stack.slice(stack.indexOf(w)));
    }
    stack.pop();
    mark.set(u, 2);
  };
  for (const u of adj.keys()) if (!mark.has(u)) visit(u);
  return cycles;
}

/** Chien de garde (toutes les 5 s) : plus longue attente subie et détection des interblocages persistants. */
export function watchdog(sim: Sim): void {
  const t = sim.t;
  for (const tr of sim.trains) if (COUNTED.has(tr.wait.kind)) sim.kpi.maxWait = Math.max(sim.kpi.maxWait, t - tr.wait.since);

  const adj = new Map<number, number[]>();
  for (const tr of sim.trains) {
    if ((tr.phase !== 'ready' && tr.phase !== 'waiting') || tr.wait.kind !== 'resource') continue;
    const out = tr.wait.blockedBy.filter((b) => sim.trains[b].phase === 'ready' || sim.trains[b].phase === 'waiting');
    if (out.length > 0) adj.set(tr.idx, out);
  }
  let seen = cycleSeen.get(sim);
  if (!seen) {
    seen = new Map();
    cycleSeen.set(sim, seen);
  }
  const live = new Set<string>();
  for (const cyc of findCycles(adj)) {
    const key = [...cyc].sort((a, b) => a - b).join(',');
    live.add(key);
    const first = seen.get(key);
    if (first === undefined) seen.set(key, t);
    else if (first >= 0 && t - first >= CYCLE_GRACE) {
      seen.set(key, -1);
      sim.kpi.deadlocks++;
      sim.log('safety', m('log.deadlock', { names: cyc.map((i) => sim.trains[i].spec.name).join(', ') }));
    }
  }
  for (const key of [...seen.keys()]) if (!live.has(key)) seen.delete(key);
}
