import { clockString } from './clock';
import { trainJourney } from './itinerary';
import { upcomingDepartures } from './departures';
import { lineHistory } from './lines';
import { lt, m } from '../i18n';
import type { Sim } from './engine';
import { CLASS_LABEL, PHASE_LABEL } from './types';
import type { CrossingRow, PanelSnapshot, StationRow, Train, TrainRow } from './types';

const EVENT_WINDOW = 80;
const DECISION_WINDOW = 80;

const PHASE_ALL_STOPPED = lt('Arrêt général', 'General stop');
const PHASE_RESUME_PENDING = lt('Reprise en attente', 'Restart pending');
const PHASE_IMPOSED_DELAY = lt('Retard imposé', 'Imposed delay');

function trainRow(sim: Sim, tr: Train): TrainRow {
  const waiting = tr.wait.kind !== 'none' && tr.wait.text !== '';
  return {
    idx: tr.idx,
    journey: trainJourney(sim.net,tr),
    departures: upcomingDepartures(sim,tr),
    lineId: tr.spec.lineId,
    id: tr.spec.id,
    name: tr.spec.name,
    cls: tr.spec.cls,
    clsLabel: CLASS_LABEL[tr.spec.cls],
    line: tr.spec.lineLabel,
    phase: tr.phase,
    phaseLabel: sim.allStopped ? PHASE_ALL_STOPPED : sim.manualId ? PHASE_RESUME_PENDING : tr.wait.kind === 'delay' ? PHASE_IMPOSED_DELAY : PHASE_LABEL[tr.phase],
    here: tr.here ? sim.facName(tr.here) : '',
    goal: sim.facName(tr.goal),
    speed: tr.v,
    load: tr.load,
    capacity: tr.spec.capacity,
    delay: tr.delay,
    predDelay: tr.predDelay,
    schedArr: tr.schedArr,
    predArr: tr.eta,
    schedDep: tr.schedDep,
    wait: waiting ? m('wait.elapsed', { text: tr.wait.text, secs: Math.max(0, Math.round(sim.t - tr.wait.since)) }) : '',
    waitKind: tr.wait.kind,
    track: tr.here ? lt(`Voie ${tr.hereTrack + 1}`, `Track ${tr.hereTrack + 1}`) : '',
    deviation: tr.deviation,
    punctuality: tr.stats.arrivals > 0 ? (100 * tr.stats.onTime) / tr.stats.arrivals : 100,
    arrivals: tr.stats.arrivals,
    spare: tr.spec.spare,
    colors: tr.spec.colors,
  };
}

/** Vue immuable destinée aux panneaux : toutes les valeurs sont dérivées de l’état réel du simulateur. */
export function panelSnapshot(sim: Sim): PanelSnapshot {
  const stations: StationRow[] = sim.stations.map((s) => ({
    id: s.id,
    name: s.name,
    waiting: s.waiting,
    surge: sim.t < s.surgeUntil,
    served: s.served,
    rate: s.rate,
  }));
  const crossings: CrossingRow[] = sim.crossings.map((c) => ({ id: c.def.id, name: c.def.name, state: c.state, arm: c.arm }));
  let active = 0;
  for (const tr of sim.trains) if (tr.phase !== 'parked') active++;
  return {
    t: sim.t,
    lines: lineHistory(sim.trains),
    lineArrivals: sim.lineArrivals,
    manualId: sim.manualId,
    allStopped: sim.allStopped,
    clock: clockString(sim.t),
    trains: sim.trains.map((tr) => trainRow(sim, tr)),
    stations,
    crossings,
    kpi: { ...sim.kpi, bySource: { ...sim.kpi.bySource } },
    punctuality: sim.punctuality(),
    meanDelay: sim.meanDelay(),
    waitingTotal: sim.waitingTotal(),
    activeTrains: sim.manualId || sim.allStopped ? 0 : active,
    series: sim.series.slice(),
    events: sim.events.slice(-EVENT_WINDOW),
    incidents: sim.incidents.map((i) => ({ ...i })),
    openDecisions: sim.openDecisions.map((d) => ({ ...d })),
    decisions: sim.decisionLog.slice(-DECISION_WINDOW),
    pressure: sim.pressure,
    pressureSource: sim.pressureSource,
    snow: sim.snow,
  };
}
