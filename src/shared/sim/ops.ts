import { dwellStep } from './dwell';
import type { Sim } from './engine';
import { moveTrain } from './motion';
import { refreshEta } from './trains';
import type { Train } from './types';

export { makeTrains } from './trains';
export { staffing, updateStations } from './stations';

/** Mise à jour d’un train pour un pas de 0,1 s, selon sa phase. */
export function updateTrain(sim: Sim, tr: Train): void {
  switch (tr.phase) {
    case 'parked':
    case 'ready':
    case 'waiting':
      tr.v = 0;
      break;
    case 'dwell':
      tr.v = 0;
      dwellStep(sim, tr);
      break;
    case 'running':
    case 'stalled':
      moveTrain(sim, tr);
      break;
  }
  if ((sim.tick + tr.idx) % 15 === 0) refreshEta(sim, tr);
}
