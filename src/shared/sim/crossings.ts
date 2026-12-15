import { CLASS_PARAMS } from './fleet';
import { m } from '../i18n';
import { BRAKE_FACTOR, DT } from './kinematics';
import { crossingSpan } from './tape';
import type { Sim } from './engine';
import type { CrossingState } from './types';

export const CLOSE_TIME = 2.5;
export const OPEN_TIME = 2;
const FAIL_CLOSE_TIME = 1.5;

/** Un train engagé sur la bande réclame la fermeture s’il arrive (distance de freinage + délai de fermeture incluse). */
function wantsClosed(sim: Sim, cr: CrossingState): boolean {
  for (const tr of sim.trains) {
    const sp = crossingSpan(tr.tape, cr);
    if (!sp) continue;
    const p = CLASS_PARAMS[tr.spec.cls];
    const dist = Math.max(0, sp[0] - tr.s);
    const vEff = Math.max(tr.v, Math.min(p.vmax, Math.sqrt(2 * p.accel * dist)));
    const approach = 2.7 * vEff + (vEff * vEff) / (2 * BRAKE_FACTOR * p.brake) + 30;
    if (tr.s + approach >= sp[0] && tr.s - tr.len - 8 <= sp[1]) return true;
  }
  return false;
}

function occupiedBy(sim: Sim, cr: CrossingState): boolean {
  for (const tr of sim.trains) {
    const sp = crossingSpan(tr.tape, cr);
    if (sp && tr.s >= sp[0] - 4 && tr.s - tr.len <= sp[1] + 4) return true;
  }
  return false;
}

export function updateCrossings(sim: Sim): void {
  const t = sim.t;
  for (const cr of sim.crossings) {
    cr.occupied = occupiedBy(sim, cr);
    const want = wantsClosed(sim, cr);
    if (want) cr.lastWant = t;
    if (cr.failPending && !want && !cr.occupied && cr.state !== 'failed') {
      cr.state = 'failed';
      cr.since = t;
      cr.failedUntil = t + cr.failDur;
      sim.log('incident', m('log.crossingJammed', { name: cr.def.name }));
    }
    switch (cr.state) {
      case 'open':
        if (want) {
          cr.state = 'closing';
          cr.since = t;
        }
        break;
      case 'closing':
        cr.arm = Math.min(1, cr.arm + DT / CLOSE_TIME);
        if (cr.arm >= 1) {
          cr.state = 'closed';
          cr.since = t;
        }
        break;
      case 'closed':
        if (!want && !cr.occupied && t - cr.lastWant >= 1) {
          cr.state = 'opening';
          cr.since = t;
        }
        break;
      case 'opening':
        if (want) {
          cr.state = 'closing';
          cr.since = t;
        } else {
          cr.arm = Math.max(0, cr.arm - DT / OPEN_TIME);
          if (cr.arm <= 0) {
            cr.state = 'open';
            cr.since = t;
          }
        }
        break;
      case 'failed':
        cr.arm = Math.min(1, cr.arm + DT / FAIL_CLOSE_TIME);
        if (t >= cr.failedUntil && !cr.occupied) {
          cr.failPending = false;
          cr.state = 'opening';
          cr.since = t;
          sim.log('info', m('log.crossingRestored', { name: cr.def.name }));
        }
        break;
    }
  }
}
