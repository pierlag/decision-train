import { findRoute } from '../network/routing';
import { dirEdge, dirSign } from '../network/types';
import type { Network } from '../network/types';
import { stopOffset } from './kinematics';
import type { Train } from './types';

/** Une seule tournée, à partir de la prochaine destination ; le dépôt n’est pas un arrêt commercial. */
export function trainJourney(net: Network, tr: Train) {
  const first = tr.tape.findIndex(el => tr.s < el.a0 + el.len);
  const i = first < 0 ? tr.tape.length - 1 : first;
  const head = tr.tape[i];
  const travelled = Math.max(0, Math.min(head.len, tr.s - head.a0));
  const offset = head.dir > 0 ? travelled : head.len - travelled;
  const position = net.edges[head.edge].poly.at(offset);
  const index = Math.max(0, tr.stops.indexOf(tr.goal ?? ''));
  const stops = tr.recall && tr.goal ? [tr.goal] : [...tr.stops.slice(index), ...tr.stops.slice(0, index)];
  return {
    x:position.x, y:position.y, heading:position.a + (head.dir < 0 ? Math.PI : 0), offset,
    path: [...tr.tape.slice(i).map(el=>el.de), ...tr.route],
    hasPlan:tr.endsAtGoal || tr.route.length > 0, goal:tr.goal, stops, recall:tr.recall,
  };
}

export type Journey = ReturnType<typeof trainJourney>;

/** Complète seulement la partie non planifiée avec le routage nominal, jamais par un trait entre deux gares. */
export function servicePaths(net: Network, journey: Journey) {
  const current = journey.goal ? [...journey.path] : [];
  const later: number[][] = [];
  let end = journey.path[journey.path.length-1];
  if (journey.goal && !journey.hasPlan) {
    const r = findRoute(net,{start:end,goal:journey.goal});
    if (!r) return { current, later, reachesGoal:false, complete:false };
    current.push(...r.path);
    end = current[current.length-1];
  }
  // La gare de destination est déjà la première de la liste quand le train est en service.
  const rest = journey.goal ? journey.stops.slice(1) : journey.stops;
  for (const goal of rest) {
    const r = findRoute(net,{start:end,goal});
    if (!r) return {current,later,reachesGoal:!!journey.goal,complete:false};
    later.push([end,...r.path]);
    end = r.path[r.path.length-1];
  }
  return {current,later,reachesGoal:!!journey.goal,complete:true};
}

/** Position réelle d’arrêt sur la voie à quai, dans le repère de la polyligne. */
export function arrivalOffset(net: Network, de: number): number {
  const edge=net.edges[dirEdge(de)], sign=dirSign(de);
  const stop=stopOffset(edge,sign);
  return sign>0 ? stop : edge.length-stop;
}
