import { m } from '../i18n';
import type { Txt } from '../i18n';
import type { Sim } from './engine';
import type { Incident, IncidentKind, Train } from './types';
import { refreshEta } from './trains';

export const DELAY_MINUTES = [5, 10, 30] as const;

export interface IncidentTarget {
  edge?: number;
  crossing?: number;
  train?: number;
  facility?: string;
  minutes?: typeof DELAY_MINUTES[number];
}

export const SNOW_DURATION = 90;
export const BLOCK_DURATION = 70;
export const SURGE_DURATION = 90;

function push(sim: Sim, inc: Omit<Incident, 'id'>): Incident {
  const full: Incident = { id: ++sim.seq.incident, ...inc };
  sim.incidents.push(full);
  sim.log('incident', full.label, full.train);
  return full;
}

function resume(sim: Sim, tr: Train, cancelled = false): void {
  const delayed = tr.wait.kind === 'delay';
  tr.phase = tr.prevPhase === 'stalled' ? 'running' : tr.prevPhase;
  tr.stallUntil = 0;
  sim.clearWait(tr);
  refreshEta(sim, tr);
  if (cancelled) sim.log('incident', m('log.delayCancelled', { train: sim.trainLabel(tr) }), tr.idx);
  else sim.log('info', delayed ? m('log.delayOver', { train: sim.trainLabel(tr) }) : m('log.repaired', { train: sim.trainLabel(tr) }), tr.idx);
}

/** Ferme une arête aux nouvelles réservations jusqu’à l’instant `until` ; les trains déjà engagés la franchissent. */
export function closeEdge(sim: Sim, edge: number, until: number): void {
  sim.closedUntil[edge] = Math.max(sim.closedUntil[edge], until);
  const live = sim.incidents.find((i) => i.kind === 'block' && i.edge === edge);
  if (live) {
    live.end = Math.max(live.end, until);
    return;
  }
  push(sim, { kind: 'block', start: sim.t, end: until, label: m('inc.block', { res: sim.net.edges[edge].label }), edge });
}

export function triggerIncident(sim: Sim, kind: IncidentKind, target: IncidentTarget = {}): Incident | null {
  const t = sim.t;
  const net = sim.net;
  switch (kind) {
    case 'snow': {
      sim.snowUntil = Math.min(Math.max(sim.snowUntil, t) + SNOW_DURATION, t + 240);
      const live = sim.incidents.find((i) => i.kind === 'snow');
      if (live) {
        live.end = sim.snowUntil;
        return live;
      }
      return push(sim, { kind, start: t, end: sim.snowUntil, label: m('inc.snow') });
    }
    case 'block': {
      let edge = target.edge;
      if (edge === undefined) {
        const pool = net.edges.filter((e) => e.stretch && sim.closedUntil[e.idx] <= t);
        const quiet = pool.filter((e) => sim.edgeOwner[e.idx] < 0);
        const pick = quiet.length > 0 ? quiet : pool;
        if (pick.length === 0) return null;
        edge = sim.rng.pick(pick).idx;
      }
      closeEdge(sim, edge, t + BLOCK_DURATION);
      return sim.incidents.find((i) => i.kind === 'block' && i.edge === edge) ?? null;
    }
    case 'crossing': {
      const pool = sim.crossings.filter((c) => !c.failPending && c.state !== 'failed');
      const cr = target.crossing !== undefined ? sim.crossings[target.crossing] : pool.length > 0 ? sim.rng.pick(pool) : undefined;
      if (!cr || cr.failPending || cr.state === 'failed') return null;
      cr.failPending = true;
      cr.failDur = sim.rng.range(45, 50);
      return push(sim, { kind, start: t, end: t + cr.failDur + 15, label: m('inc.crossing', { name: cr.def.name }), crossing: cr.idx });
    }
    case 'stall': {
      const ok = (tr: Train): boolean => tr.phase === 'running' && tr.v > 10 && t >= tr.estopUntil;
      let pick: Train | undefined;
      if (target.train !== undefined) {
        const tr = sim.trains[target.train];
        if (tr && ok(tr)) pick = tr;
      } else {
        const pool = sim.trains.filter(ok);
        if (pool.length > 0) pick = sim.rng.pick(pool);
      }
      if (!pick) return null;
      pick.prevPhase = pick.phase;
      pick.phase = 'stalled';
      pick.stallUntil = t + sim.rng.range(45, 70);
      sim.setWait(pick, 'stall', m('wait.tractionFailure'), []);
      return push(sim, { kind, start: t, end: pick.stallUntil, label: m('inc.stall', { train: sim.trainLabel(pick) }), train: pick.idx });
    }
    case 'delay': {
      const tr = target.train === undefined ? undefined : sim.trains[target.train];
      const minutes = target.minutes;
      if (!tr || !tr.goal || tr.phase === 'parked' || tr.phase === 'stalled' || sim.manualId || sim.allStopped ||
          minutes === undefined || !DELAY_MINUTES.includes(minutes)) return null;
      tr.prevPhase = tr.phase;
      tr.phase = 'stalled';
      tr.reqSince = -1;
      tr.stallUntil = t + minutes * 60;
      sim.setWait(tr, 'delay', m('wait.imposedDelay', { minutes }), []);
      refreshEta(sim, tr);
      return push(sim, { kind, start:t, end:tr.stallUntil, train:tr.idx, label: m('inc.delay', { train: sim.trainLabel(tr), minutes }) });
    }
    case 'surge': {
      const pool = sim.stations.filter((s) => s.surgeUntil <= t);
      const st = target.facility ? sim.stationById.get(target.facility) : pool.length > 0 ? sim.rng.pick(pool) : undefined;
      if (!st) return null;
      st.surgeUntil = t + SURGE_DURATION;
      st.waiting = Math.min(400, st.waiting + sim.rng.int(30, 60));
      const live = sim.incidents.find((i) => i.kind === 'surge' && i.facility === st.id);
      if (live) {
        live.end = st.surgeUntil;
        return live;
      }
      return push(sim, { kind, start: t, end: st.surgeUntil, label: m('inc.surge', { place: st.name }), facility: st.id });
    }
  }
}

export function cancelImposedDelays(sim: Sim): number {
  if (sim.manualId || sim.allStopped) return 0;
  const held = sim.trains.filter(tr => tr.phase === 'stalled' && tr.wait.kind === 'delay');
  for (const tr of held) resume(sim, tr, true);
  sim.incidents = sim.incidents.filter(inc => inc.kind !== 'delay');
  return held.length;
}

/** « Tout rétablir » : neige, fermetures, barrières, pannes et affluences prennent fin immédiatement. */
export function clearIncidents(sim: Sim): void {
  const had = sim.incidents.length > 0;
  sim.snowUntil = 0;
  sim.closedUntil.fill(0);
  for (const cr of sim.crossings) {
    cr.failPending = false;
    if (cr.state === 'failed') cr.failedUntil = sim.t;
  }
  for (const tr of sim.trains) if (tr.phase === 'stalled') resume(sim, tr);
  for (const st of sim.stations) st.surgeUntil = 0;
  sim.incidents = [];
  if (had) sim.log('incident', m('log.allClear'));
}

function describeEnd(sim: Sim, inc: Incident): Txt {
  switch (inc.kind) {
    case 'snow':
      return m('log.snowEnd');
    case 'block':
      return m('log.blockEnd', { res: inc.edge === undefined ? '' : sim.net.edges[inc.edge].label });
    case 'crossing':
      return m('log.crossingEnd');
    case 'stall':
      return m('log.stallEnd');
    case 'delay':
      return m('log.delayEnd', { label: inc.label });
    case 'surge':
      return m('log.surgeEnd');
  }
}

/** Fait vivre les incidents : reprise des trains en panne, mise à jour des fins estimées, retrait des incidents terminés. */
export function updateIncidents(sim: Sim): void {
  const t = sim.t;
  for (const tr of sim.trains) if (tr.phase === 'stalled' && t >= tr.stallUntil) resume(sim, tr);
  if (sim.incidents.length === 0 || sim.tick % 5 !== 0) return;
  const keep: Incident[] = [];
  for (const inc of sim.incidents) {
    let alive = false;
    if (inc.kind === 'snow') {
      alive = t < sim.snowUntil;
      inc.end = sim.snowUntil;
    } else if (inc.kind === 'block' && inc.edge !== undefined) {
      alive = sim.closedUntil[inc.edge] > t;
      inc.end = sim.closedUntil[inc.edge];
    } else if (inc.kind === 'crossing' && inc.crossing !== undefined) {
      const cr = sim.crossings[inc.crossing];
      alive = cr.failPending || cr.state === 'failed';
      inc.end = cr.state === 'failed' ? cr.failedUntil : Math.max(inc.end, t + cr.failDur);
    } else if ((inc.kind === 'stall' || inc.kind === 'delay') && inc.train !== undefined) {
      alive = t < inc.end && sim.trains[inc.train].phase === 'stalled';
    } else if (inc.kind === 'surge' && inc.facility) {
      const st = sim.stationById.get(inc.facility);
      alive = !!st && st.surgeUntil > t;
    }
    if (alive) keep.push(inc);
    else sim.log('info', describeEnd(sim, inc));
  }
  sim.incidents = keep;
}
