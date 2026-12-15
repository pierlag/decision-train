import { openRelease } from './decisions';
import { m } from '../i18n';
import type { Sim } from './engine';
import { legTime, sched } from './trains';

/** Facteur appliqué aux débits de base de `fleet.ts` pour obtenir des quais animés. */
export const PAX_SCALE = 2.5;
export const SURGE_FACTOR = 4;
export const STATION_CAP = 400;

/** Arrivée des voyageurs : processus de Poisson approché, mis à jour chaque seconde simulée. */
export function updateStations(sim: Sim): void {
  if (sim.tick % 10 !== 0) return;
  for (const st of sim.stations) {
    const mult = sim.t < st.surgeUntil ? SURGE_FACTOR : 1;
    st.acc += st.rate * PAX_SCALE * mult * (0.7 + 0.6 * sim.rng.next());
    const n = Math.floor(st.acc);
    if (n > 0) {
      st.acc -= n;
      st.waiting = Math.min(STATION_CAP, st.waiting + n);
    }
  }
}

/** Renforts : offre de mise en service quand les quais se remplissent, rappel au dépôt quand la demande retombe. */
export function staffing(sim: Sim): void {
  const t = sim.t;
  const total = sim.waitingTotal();
  let top = sim.stations[0];
  for (const st of sim.stations) if (st.waiting > top.waiting) top = st;

  const spare = sim.trains.find((tr) => tr.spec.spare && tr.phase === 'parked');
  const offered = sim.openDecisions.some((d) => d.kind === 'release');
  if (spare && !offered && t - sim.lastReleaseOffer >= 25 && (total >= 100 || top.waiting >= 45)) {
    sim.lastReleaseOffer = t;
    openRelease(sim, spare, total, top.waiting, top.id);
  }

  for (const tr of sim.trains) {
    if (!tr.spec.spare || tr.recall || tr.phase !== 'dwell' || tr.releasedAt < 0) continue;
    if (t - tr.releasedAt < 120 || total >= 90 || top.waiting >= 45) continue;
    tr.recall = true;
    tr.goal = tr.spec.home;
    tr.stopIdx = -1;
    sim.kpi.paxCarried += tr.load;
    tr.stats.paxCarried += tr.load;
    tr.load = 0;
    tr.boarded = true;
    tr.holdChecked = true;
    tr.dwellUntil = t + 3;
    tr.schedDep = t + 3;
    tr.departAt = t + 3;
    tr.schedArr = tr.schedDep + sched(legTime(sim, tr));
    sim.log('info', m('log.recall', { train: sim.trainLabel(tr), depot: sim.facName(tr.spec.home) }), tr.idx);
  }
}
