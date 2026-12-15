import type { Sim } from './engine';
import { CLASS_PARAMS } from './fleet';
import { lastDe } from './tape';
import { sched, timetableLeg } from './trains';
import type { Train } from './types';

export interface Departure {
  train: string;
  from: string;
  to: string;
  time: number;
}

export function upcomingDepartures(sim: Sim, tr: Train): Departure[] {
  if (!tr.goal || tr.phase === 'parked' || tr.recall || sim.manualId || sim.allStopped) return [];
  const rows: Departure[] = [];
  const start = lastDe(tr);
  const atPlatform = !!tr.here;
  const departure = Math.max(sim.t, tr.schedDep, tr.departAt, tr.holdUntil, tr.phase==='stalled' ? tr.stallUntil : 0);
  if (tr.here) rows.push({ train: tr.spec.id, from: tr.here, to: tr.goal, time: departure });

  const nominal = tr.endsAtGoal || tr.route.length ? null : timetableLeg(sim, tr, start, tr.goal);
  let edge = tr.endsAtGoal ? start : tr.route.at(-1) ?? nominal?.arrivalEdge;
  if (edge === undefined) return rows;
  let arrival = Math.max(sim.t, tr.eta, atPlatform && nominal ? departure + nominal.time : 0);
  let scheduled = tr.schedArr;
  let i = tr.stops.indexOf(tr.goal);
  const dwell = CLASS_PARAMS[tr.spec.cls].minDwell;
  while (i >= 0 && rows.length < 5) {
    const from = tr.stops[i];
    const next = (i + 1) % tr.stops.length;
    const to = tr.stops[next];
    const leg = timetableLeg(sim, tr, edge, to);
    if (!leg) break;
    const planned = (i === 0 ? arrival : scheduled) + dwell + 4;
    const time = Math.max(arrival + dwell, planned);
    rows.push({ train: tr.spec.id, from, to, time });
    scheduled = planned + sched(leg.time);
    arrival = time + leg.time;
    edge = leg.arrivalEdge;
    i = next;
  }
  return rows;
}
