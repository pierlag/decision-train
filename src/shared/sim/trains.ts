import { dirEdge, dirIndex, dirSign } from '../network/types';
import type { Sim } from './engine';
import { CAR_GAP, CLASS_PARAMS, FLEET, carLengths } from './fleet';
import { MARGIN, nominalLeg, runTime, stopOffset } from './kinematics';
import { lastDe, tapeEnd } from './tape';
import type { Train, TrainSpec } from './types';

const legMemo = new Map<string, { time: number; arrivalEdge: number }>();

/** Marge de régularité du livret horaire : 8 % + 7 s par parcours. */
export const sched = (leg: number): number => leg * 1.08 + 7;

/** Durée nominale (marche libre, sans neige ni conflit) de la dernière arête de la bande jusqu’à la voie de destination. */
export function legTime(sim: Sim, tr: Train, goal: string | null = tr.goal): number {
  if (!goal) return 60;
  return timetableLeg(sim, tr, lastDe(tr), goal)?.time ?? 90;
}

export function timetableLeg(sim: Sim, tr: Train, start: number, goal: string) {
  const key = `${start}|${goal}|${tr.spec.cls}|${tr.len}`;
  let v = legMemo.get(key);
  if (v === undefined) {
    const r = nominalLeg(sim.net, CLASS_PARAMS[tr.spec.cls], tr.len, start, goal);
    if (!r) return null;
    v = { time:r.time, arrivalEdge:r.path[r.path.length-1] };
    legMemo.set(key, v);
  }
  return v;
}

function makeTrain(sim: Sim, spec: TrainSpec, idx: number): Train {
  const net = sim.net;
  const fac = net.facilityById.get(spec.home);
  if (!fac) throw new Error(`Gare d’attache inconnue : ${spec.home}`);
  const edge = fac.tracks[spec.homeTrack];
  const e = net.edges[edge];
  const carLens = carLengths(spec);
  const len = carLens.reduce((a, b) => a + b, 0) + CAR_GAP * (carLens.length - 1);
  const so = stopOffset(e, spec.homeDir);
  const stopIdx = spec.stops.indexOf(spec.home);
  const start = spec.spare ? 0 : spec.startAfter;
  const tr: Train = {
    idx,
    spec,
    stops: spec.stops,
    len,
    carLens,
    phase: spec.spare ? 'parked' : 'dwell',
    prevPhase: 'dwell',
    s: so,
    v: 0,
    auth: so,
    tape: [{ de: dirIndex(edge, spec.homeDir), edge, dir: spec.homeDir, a0: 0, len: e.length, vmax: e.vmax }],
    edgeHolds: [{ edge, at: e.length + MARGIN }],
    nodeHolds: [],
    stopIdx,
    goal: spec.spare ? null : spec.stops[(stopIdx + 1) % spec.stops.length],
    here: spec.home,
    hereTrack: spec.homeTrack,
    dwellUntil: start,
    departAt: start,
    holdUntil: -1,
    holdFeeder: -1,
    holdTransfer: 0,
    holdChecked: false,
    stallUntil: 0,
    estopUntil: 0,
    load: spec.spare ? 0 : Math.round(spec.capacity * 0.4),
    gifts: spec.cls === 'cargo' ? 30 : 0,
    wait: { kind: 'none', since: 0, text: '', blockedBy: [] },
    schedArr: 0,
    schedDep: start,
    delay: 0,
    predDelay: 0,
    eta: 0,
    etaAt: -1,
    stats: { arrivals: 0, onTime: 0, delaySum: 0, maxDelay: 0, distance: 0, paxCarried: 0 },
    deviation: false,
    recall: false,
    endsAtGoal: false,
    route: [],
    reqSince: -1,
    arrivedAt: 0,
    legStart: 0,
    boarded: true,
    releasedAt: -1,
    poseTick: -1,
    poses: [],
  };
  tr.prevPhase = tr.phase;
  sim.edgeOwner[edge] = idx;
  tr.schedArr = spec.spare ? 0 : start + sched(legTime(sim, tr));
  tr.eta = tr.schedArr;
  return tr;
}

export function makeTrains(sim: Sim): Train[] {
  return FLEET.map((spec, i) => makeTrain(sim, spec, i));
}

/** Estimation de l’arrivée à la destination : marche libre sur la bande réservée puis sur l’itinéraire restant. */
export function refreshEta(sim: Sim, tr: Train): void {
  const t = sim.t;
  tr.etaAt = t;
  if (!tr.goal || tr.phase === 'parked') {
    tr.eta = t;
    tr.predDelay = 0;
    return;
  }
  const net = sim.net;
  let eta: number;
  const phase = tr.phase === 'stalled' ? tr.prevPhase : tr.phase;
  const earliest = tr.phase === 'stalled' ? Math.max(t, tr.stallUntil) : t;
  if (phase === 'dwell') {
    eta = Math.max(earliest, tr.departAt) + legTime(sim, tr);
  } else if (phase === 'ready' || phase === 'waiting') {
    eta = earliest + 2 + legTime(sim, tr);
  } else {
    const elems = tr.tape.map((el) => ({ a0: el.a0, len: el.len, vmax: el.vmax }));
    let a0 = tapeEnd(tr);
    let last = tr.tape[tr.tape.length - 1];
    let sEnd = tr.auth;
    for (const de of tr.route) {
      const ed = net.edges[dirEdge(de)];
      elems.push({ a0, len: ed.length, vmax: ed.vmax });
      last = { de, edge: dirEdge(de), dir: dirSign(de), a0, len: ed.length, vmax: ed.vmax };
      a0 += ed.length;
    }
    if (tr.route.length > 0) sEnd = last.a0 + stopOffset(net.edges[last.edge], last.dir);
    const dt = runTime(CLASS_PARAMS[tr.spec.cls], elems, tr.s, tr.v, sEnd, tr.len, sim.snowK);
    eta = earliest + dt;
  }
  tr.eta = eta;
  tr.predDelay = eta - tr.schedArr;
}
