import { dirEdge } from './types';
import type { Network } from './types';

export interface RouteQuery {
  /** Arête orientée de départ (déjà occupée, exclue du résultat). */
  start: number;
  /** Installation visée (première voie atteinte). */
  goal: string;
  /** Arêtes (non orientées) interdites. */
  blocked?: (edge: number) => boolean;
  /** Surcoût éventuel d’une arête (voie occupée, etc.). */
  penalty?: (edge: number) => number;
}

export interface Route {
  /** Arêtes orientées après `start`, jusqu’à la voie d’arrivée incluse. */
  path: number[];
  cost: number;
  length: number;
}

class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, val: number): void {
    const k = this.keys;
    const v = this.vals;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.keys;
    const v = this.vals;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop() as number;
    const lv = v.pop() as number;
    if (k.length > 0) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Plus court chemin sur les arêtes orientées (aiguillages respectés), préférant T0 en transit et T1/T2 à l’arrêt. */
export function findRoute(net: Network, q: RouteQuery): Route | null {
  const nd = net.edges.length * 2;
  const dist = new Float64Array(nd).fill(Infinity);
  const prev = new Int32Array(nd).fill(-1);
  const heap = new MinHeap();
  dist[q.start] = 0;
  heap.push(0, q.start);
  let target = -1;
  while (heap.size > 0) {
    const [d, cur] = heap.pop();
    if (d > dist[cur]) continue;
    if (cur !== q.start) {
      const e = net.edges[dirEdge(cur)];
      if (e.kind === 'track' && e.facility === q.goal) {
        target = cur;
        break;
      }
    }
    for (const nx of net.next[cur]) {
      const ei = dirEdge(nx);
      if (q.blocked && q.blocked(ei)) continue;
      const e = net.edges[ei];
      let c = e.length;
      if (e.kind === 'track') {
        if (e.facility === q.goal) c += e.track === 0 ? 40 : 0;
        else c += e.track === 0 ? 0 : 25;
      }
      if (q.penalty) c += q.penalty(ei);
      const nd2 = d + c;
      if (nd2 < dist[nx]) {
        dist[nx] = nd2;
        prev[nx] = cur;
        heap.push(nd2, nx);
      }
    }
  }
  if (target < 0) return null;
  const path: number[] = [];
  let length = 0;
  for (let cur = target; cur !== q.start; cur = prev[cur]) {
    path.push(cur);
    length += net.edges[dirEdge(cur)].length;
  }
  path.reverse();
  return { path, cost: dist[target], length };
}

/** Durée de parcours estimée (s) d’une route à vitesse plafonnée par `vcap`. */
export function routeTime(net: Network, path: readonly number[], vcap: number): number {
  let t = 0;
  for (const de of path) {
    const e = net.edges[dirEdge(de)];
    t += e.length / Math.max(15, Math.min(vcap, e.vmax));
  }
  return t;
}

/** Ensemble des installations atteignables depuis une arête orientée (diagnostic / tests). */
export function reachableFacilities(net: Network, start: number): Set<string> {
  const seen = new Set<number>([start]);
  const out = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const cur = stack.pop() as number;
    const e = net.edges[dirEdge(cur)];
    if (e.kind === 'track' && e.facility) out.add(e.facility);
    for (const nx of net.next[cur]) {
      if (!seen.has(nx)) {
        seen.add(nx);
        stack.push(nx);
      }
    }
  }
  return out;
}
