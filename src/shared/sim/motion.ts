import { arrive } from './dwell';
import { m } from '../i18n';
import type { Txt } from '../i18n';
import type { Sim } from './engine';
import { CLASS_PARAMS } from './fleet';
import { DT, targetSpeed } from './kinematics';
import type { AbsLimit } from './kinematics';
import { crossingSpan } from './tape';
import type { Train } from './types';

/** Distance d’arrêt en amont d’un passage à niveau dont la barrière n’est pas encore baissée. */
export const BARRIER_STOP = 6;
/** Vitesse maximale à travers un passage à niveau en panne : le garde-barrière fait la police de la circulation. */
export const FAILED_CROSSING_SPEED = 25;
/** Décélération d’un arrêt d’urgence, en multiple du freinage de service. */
const EMERGENCY = 1.8;

/** Libère les arêtes et aiguillages que la queue du train a dépassés, et élague la bande. */
function releaseHolds(sim: Sim, tr: Train): void {
  const tail = tr.s - tr.len;
  while (tr.edgeHolds.length > 0 && tail >= tr.edgeHolds[0].at) {
    const h = tr.edgeHolds.shift();
    if (h && sim.edgeOwner[h.edge] === tr.idx) sim.edgeOwner[h.edge] = -1;
  }
  while (tr.nodeHolds.length > 0 && tail >= tr.nodeHolds[0].at) {
    const h = tr.nodeHolds.shift();
    if (h && sim.nodeOwner[h.node] === tr.idx) sim.nodeOwner[h.node] = -1;
  }
  while (tr.tape.length > 1 && tr.tape[0].a0 + tr.tape[0].len < tail - 100) tr.tape.shift();
}

/** Un pas de marche (0,1 s) : vitesse cible, accélération bornée, position, arrivée ou attente. */
export function moveTrain(sim: Sim, tr: Train): void {
  const p = CLASS_PARAMS[tr.spec.cls];
  const stalled = tr.phase === 'stalled';
  const estop = sim.t < tr.estopUntil;
  const halted = stalled || estop;

  let effAuth = tr.auth;
  let gate: Txt | null = null;
  let extra: AbsLimit[] | undefined;
  for (const cr of sim.crossings) {
    const sp = crossingSpan(tr.tape, cr);
    if (!sp) continue;
    const line = sp[0] - BARRIER_STOP;
    if (cr.arm < 0.999 && tr.s <= line && line < effAuth) {
      effAuth = line;
      gate = cr.def.name;
    }
    if (cr.state === 'failed') (extra ??= []).push({ a0: sp[0] - 2, len: sp[1] - sp[0] + 4, lim: FAILED_CROSSING_SPEED });
  }

  let v = tr.v;
  if (halted) {
    v = Math.max(0, v - EMERGENCY * p.brake * DT);
  } else {
    // Courbe évaluée à la position atteinte à la fin du pas : le train reste sous la courbe de freinage, jamais au-dessus.
    const vT = targetSpeed(p, tr.tape, tr.s + tr.v * DT, tr.len, effAuth, sim.snowK, extra);
    v = v < vT ? Math.min(vT, v + p.accel * DT) : Math.max(vT, v - p.brake * DT);
  }
  let s = Math.min(effAuth, tr.s + v * DT);
  if (!halted && effAuth - s < 0.4 && v < 4) {
    s = effAuth;
    v = 0;
  }
  tr.s = s;
  tr.v = v;
  tr.stats.distance += v * DT;
  releaseHolds(sim, tr);

  if (halted) {
    if (v < 3) {
      if (tr.wait.kind !== 'delay') sim.setWait(tr, 'stall', stalled ? m('wait.tractionFailure') : m('wait.emergencyStop'), []);
    }
    return;
  }
  if (tr.wait.kind === 'stall') sim.clearWait(tr);

  if (gate !== null) {
    if (v < 3) sim.setWait(tr, 'barrier', m('wait.barrier', { gate }), []);
    return;
  }
  if (tr.wait.kind === 'barrier') sim.clearWait(tr);

  if (v === 0 && tr.auth - s < 0.05 && tr.phase === 'running') {
    if (tr.endsAtGoal) arrive(sim, tr);
    else tr.phase = 'waiting';
  }
}
