import { m } from '../i18n';
import type { Sim } from './engine';
import { DT } from './kinematics';
import { resolveOpenLocally } from './questions';
import type { OpenDecision } from './types';

/** Avance de démonstration explicite. En exploitation ordinaire aucun conflit n'emprunte ce chemin. */
export function nextSharedTrack(sim: Sim): OpenDecision | null {
  if (sim.manualId || sim.allStopped) return null;
  const mode = sim.decisionMode;
  sim.decisionMode = 'external';
  try {
    for (let n = 0; n <= 600 / DT; n++) {
      const d = sim.openDecisions.find(x => x.kind === 'priority' && typeof x.facts.resource === 'number' && x.options.length === 2);
      if (d) return d;
      resolveOpenLocally(sim);
      if (n < 600 / DT) sim.step();
    }
    return null;
  } finally { sim.decisionMode = mode; }
}

export function simulateCentralOutage(sim: Sim): OpenDecision | null {
  const d = nextSharedTrack(sim);
  if (!d) return null;
  sim.signalLost = sim.allStopped = true;
  for (const tr of sim.trains) tr.v = 0;
  sim.manualId = d.id;
  sim.arbitrationEpoch++;
  for (const pending of sim.openDecisions) pending.sent = false;
  sim.log('incident', m('log.centralOutage', { n: sim.trains.length, place: d.place }));
  return d;
}
