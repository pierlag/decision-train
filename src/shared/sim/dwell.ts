import { openHold } from './decisions';
import { m } from '../i18n';
import type { Sim } from './engine';
import { CLASS_PARAMS } from './fleet';
import { LINE_ARRIVAL_LIMIT, lineHistory } from './lines';
import { legTime, sched } from './trains';
import type { Train } from './types';

/** Un train est « à l’heure » s’il arrive avec au plus 30 s de retard. */
export const PUNCTUAL = 30;

function parkSpare(sim: Sim, tr: Train): void {
  tr.phase = 'parked';
  tr.prevPhase = 'parked';
  tr.recall = false;
  tr.goal = null;
  tr.load = 0;
  tr.releasedAt = -1;
  tr.stopIdx = -1;
  tr.schedDep = sim.t;
  tr.schedArr = sim.t;
  tr.eta = sim.t;
  tr.predDelay = 0;
  sim.log('info', m('log.parked', { train: sim.trainLabel(tr), depot: sim.facName(tr.here) }), tr.idx);
}

/** Arrivée à la voie de destination : horaire, voyageurs, fret, correspondances, préparation du séjour. */
export function arrive(sim: Sim, tr: Train): void {
  const net = sim.net;
  const t = sim.t;
  const spec = tr.spec;
  const p = CLASS_PARAMS[spec.cls];
  const edge = net.edges[tr.tape[tr.tape.length - 1].edge];
  const fac = edge.facility as string;
  const st = sim.stationById.get(fac);

  tr.s = tr.auth;
  tr.v = 0;
  tr.here = fac;
  tr.hereTrack = edge.track;
  tr.endsAtGoal = false;
  tr.route = [];
  tr.arrivedAt = t;
  tr.reqSince = -1;
  tr.holdChecked = false;
  tr.holdUntil = -1;
  tr.holdFeeder = -1;
  tr.boarded = false;
  sim.clearWait(tr);

  const planned = tr.schedArr;
  if (tr.recall && fac === spec.home) {
    parkSpare(sim, tr);
    return;
  }

  const delay = t - planned;
  const onTime = delay <= PUNCTUAL;
  tr.delay = delay;
  tr.stats.arrivals++;
  if (onTime) tr.stats.onTime++;
  tr.stats.delaySum += Math.max(0, delay);
  tr.stats.maxDelay = Math.max(tr.stats.maxDelay, delay);
  const line = lineHistory(sim.trains).find(l => l.id === spec.lineId)!;
  const arrivals = sim.lineArrivals[line.id] ?? [];
  sim.lineArrivals = { ...sim.lineArrivals, [line.id]: [
    ...arrivals.slice(1 - LINE_ARRIVAL_LIMIT),
    { t, train: spec.id, station: sim.facName(fac), delay: Math.max(0, delay), mean: line.delaySum / line.arrivals },
  ] };
  const k = sim.kpi;
  k.arrivals++;
  if (onTime) k.onTime++;
  k.delaySum += Math.max(0, delay);
  k.maxDelay = Math.max(k.maxDelay, delay);
  sim.recent.push({ late: !onTime, delay });
  if (sim.recent.length > 40) sim.recent.shift();
  sim.log('arrival', onTime ? m('log.arrivalOnTime', { train: sim.trainLabel(tr), place: sim.facName(fac) }) : m('log.arrivalLate', { train: sim.trainLabel(tr), place: sim.facName(fac), secs: Math.round(delay) }), tr.idx);

  let alight = 0;
  let boardEst = 0;
  if (st && spec.capacity > 0) {
    alight = Math.round(tr.load * 0.5);
    tr.load -= alight;
    tr.stats.paxCarried += alight;
    k.paxCarried += alight;
    boardEst = Math.max(0, Math.min(spec.capacity - tr.load, st.waiting));
  } else if (st && spec.cls === 'cargo') {
    alight = Math.min(tr.gifts, sim.rng.int(18, 40));
    boardEst = sim.rng.int(18, 40);
    tr.gifts = Math.min(60, tr.gifts - alight + boardEst);
    k.gifts += alight;
  }

  // Correspondances : les trains qui attendaient celui-ci reçoivent leurs voyageurs.
  for (const x of sim.trains) {
    if (x.holdFeeder !== tr.idx || x.phase !== 'dwell' || x.here !== fac) continue;
    const n = Math.max(0, Math.min(x.holdTransfer, x.spec.capacity - x.load));
    x.load += n;
    x.holdFeeder = -1;
    x.holdUntil = t + 3;
    k.holdKept++;
    sim.log('hold', m('log.holdMade', { place: sim.facName(fac), n, feeder: sim.trainLabel(tr), train: sim.trainLabel(x) }), x.idx);
  }

  const idx = tr.stops.indexOf(fac);
  const next = idx >= 0 ? (idx + 1) % tr.stops.length : 0;
  tr.stopIdx = idx;
  tr.goal = tr.stops[next];
  // L’horaire est recalé au premier arrêt de la liste : le terminus absorbe le retard accumulé.
  const base = idx === 0 ? t : planned;
  tr.schedDep = base + p.minDwell + 4;
  tr.schedArr = tr.schedDep + sched(legTime(sim, tr));
  const dwell = Math.min(40, Math.max(p.minDwell, 4 + (alight + boardEst) / 3.5) * (sim.snow ? 1.15 : 1));
  tr.dwellUntil = t + dwell;
  tr.departAt = Math.max(tr.dwellUntil, tr.schedDep);
  tr.phase = 'dwell';
}

function board(sim: Sim, tr: Train): void {
  tr.boarded = true;
  const st = tr.here ? sim.stationById.get(tr.here) : undefined;
  if (!st || tr.spec.capacity === 0 || tr.recall) return;
  const n = Math.max(0, Math.min(tr.spec.capacity - tr.load, st.waiting));
  st.waiting -= n;
  st.served += n;
  tr.load += n;
}

/** Cherche un train d’apport dont les voyageurs justifient d’attendre ; la décision est tranchée par le contrôleur actif. */
function offerHold(sim: Sim, x: Train): void {
  if (x.spec.capacity === 0 || x.recall || !x.here) return;
  const st = sim.stationById.get(x.here);
  const fac = sim.net.facilityById.get(x.here);
  if (!st || !fac) return;
  let free = 0;
  for (const e of fac.tracks) if (sim.edgeOwner[e] < 0 && !sim.isClosed(e)) free++;
  if (free === 0) return;
  const budget = Math.min(30, 15 + 7.5 * sim.pressure);
  let best: Train | null = null;
  let bestTransfer = 0;
  let bestEta = 0;
  for (const y of sim.trains) {
    if (y === x || y.phase !== 'running' || y.goal !== x.here || y.spec.capacity === 0) continue;
    const eta = y.eta - sim.t;
    if (!(eta > 0 && eta <= budget)) continue;
    const transfer = Math.round(0.5 * Math.floor(0.5 * y.load));
    if (transfer < 6 || transfer <= bestTransfer) continue;
    best = y;
    bestTransfer = transfer;
    bestEta = eta;
  }
  if (best) openHold(sim, x, best, bestEta, bestTransfer, budget);
}

/** Séjour à quai : embarquement, éventuelle retenue pour correspondance, respect de l’horaire. */
export function dwellStep(sim: Sim, tr: Train): void {
  const t = sim.t;
  tr.v = 0;
  if (!tr.boarded) {
    if (t < tr.dwellUntil) return;
    board(sim, tr);
  }
  if (!tr.holdChecked && t >= tr.departAt - 3) {
    tr.holdChecked = true;
    offerHold(sim, tr);
  }
  if (sim.inDecision(tr)) {
    sim.setWait(tr, 'decision', m('wait.connectionDecision'), []);
    return;
  }
  if (tr.holdUntil > t) {
    const feeder = tr.holdFeeder >= 0 ? sim.trains[tr.holdFeeder] : null;
    sim.setWait(tr, 'hold', feeder ? m('wait.connection', { feeder: sim.trainLabel(feeder) }) : m('wait.boarding'), feeder ? [feeder.idx] : []);
    return;
  }
  if (tr.holdFeeder >= 0) {
    const feeder = sim.trains[tr.holdFeeder];
    const st = tr.here ? sim.stationById.get(tr.here) : undefined;
    if (st) st.waiting += tr.holdTransfer;
    sim.kpi.holdMissed++;
    sim.log('hold', m('log.holdMissed', { feeder: sim.trainLabel(feeder), train: sim.trainLabel(tr) }), tr.idx);
    tr.holdFeeder = -1;
  }
  if (t < tr.departAt) {
    sim.setWait(tr, 'timetable', m('wait.timetable'), []);
    return;
  }
  sim.clearWait(tr);
  tr.phase = 'ready';
  tr.reqSince = t;
}
