import { findRoute } from '../network/routing';
import { dirEdge, dirSign } from '../network/types';
import type { NetEdge, Network } from '../network/types';
import type { ClassParams } from './fleet';
import type { TapeElem } from './types';

export const DT = 0.1;
/** Marge (u) ajoutée avant de libérer une arête ou un aiguillage derrière la queue du train. */
export const MARGIN = 10;
/** Part de la décélération nominale réellement planifiée (marge de sécurité de freinage). */
export const BRAKE_FACTOR = 0.85;

/** Abscisse d’arrêt (tête du train) le long d’un élément parcouru dans le sens `dir`. */
export function stopOffset(edge: NetEdge, dir: 1 | -1): number {
  return dir > 0 ? edge.stopFwd : edge.length - edge.stopBwd;
}

type KinElem = Pick<TapeElem, 'a0' | 'len' | 'vmax'>;

/** Limite de vitesse absolue (non modulée par la neige) sur un intervalle de la bande. */
export interface AbsLimit {
  a0: number;
  len: number;
  lim: number;
}

/**
 * Vitesse cible : limite de classe, limites d’arêtes (corps du train et anticipation),
 * et courbe de freinage jusqu’à la limite d’autorité.
 */
export function targetSpeed(
  p: ClassParams,
  elems: readonly KinElem[],
  s: number,
  trainLen: number,
  effAuth: number,
  snowK: number,
  extra?: readonly AbsLimit[],
): number {
  const tail = s - trainLen;
  let vT = p.vmax * snowK;
  const b2 = 2 * BRAKE_FACTOR * p.brake;
  for (let i = 0; i < elems.length; i++) {
    const e = elems[i];
    const lim = e.vmax * snowK;
    if (e.a0 >= s) {
      const v = Math.sqrt(lim * lim + b2 * (e.a0 - s));
      if (v < vT) vT = v;
    } else if (lim < vT && e.a0 + e.len > tail) {
      vT = lim;
    }
  }
  if (extra) {
    for (const e of extra) {
      if (e.a0 + e.len <= tail) continue;
      const v = e.a0 >= s ? Math.sqrt(e.lim * e.lim + b2 * (e.a0 - s)) : e.lim;
      if (v < vT) vT = v;
    }
  }
  const vStop = Math.sqrt(b2 * Math.max(0, effAuth - s - 0.25));
  return vStop < vT ? vStop : vT;
}

/** Intègre la marche d’un train sans conflit de (s0, v0) jusqu’à l’arrêt en sEnd ; renvoie la durée en secondes. */
export function runTime(p: ClassParams, elems: readonly KinElem[], s0: number, v0: number, sEnd: number, trainLen: number, snowK = 1): number {
  let s = s0;
  let v = v0;
  let t = 0;
  const dt = 0.25;
  while (t < 1200) {
    const vT = targetSpeed(p, elems, s + v * dt, trainLen, sEnd, snowK);
    v = v < vT ? Math.min(vT, v + p.accel * dt) : Math.max(vT, v - p.brake * dt);
    s = Math.min(sEnd, s + Math.max(v, 0.5) * dt);
    t += dt;
    if (sEnd - s < 0.4 && v < 4) break;
  }
  return t;
}

/** Bande d’éléments pour une suite d’arêtes orientées ; `sEnd` = position d’arrêt sur la dernière. */
export function tapeFor(net: Network, des: readonly number[]): { elems: KinElem[]; sFirst: number; sEnd: number } {
  const elems: KinElem[] = [];
  let a0 = 0;
  for (const de of des) {
    const e = net.edges[dirEdge(de)];
    elems.push({ a0, len: e.length, vmax: e.vmax });
    a0 += e.length;
  }
  const first = net.edges[dirEdge(des[0])];
  const lastDe = des[des.length - 1];
  const last = net.edges[dirEdge(lastDe)];
  return {
    elems,
    sFirst: stopOffset(first, dirSign(des[0])),
    sEnd: elems[elems.length - 1].a0 + stopOffset(last, dirSign(lastDe)),
  };
}

/** Durée (s) d’un trajet sans conflit ni passage à niveau fermé, du repos jusqu’à l’arrêt à la voie d’arrivée. */
export function freeRunTime(net: Network, p: ClassParams, trainLen: number, start: number, path: readonly number[], snowK = 1): number {
  const { elems, sFirst, sEnd } = tapeFor(net, [start, ...path]);
  return runTime(p, elems, sFirst, 0, sEnd, trainLen, snowK);
}

/** Route nominale (sans fermetures) et durée en marche libre pour une arête orientée de départ. */
export function nominalLeg(net: Network, p: ClassParams, trainLen: number, start: number, goal: string): { path: number[]; time: number } | null {
  const r = findRoute(net, { start, goal });
  if (!r) return null;
  return { path: r.path, time: freeRunTime(net, p, trainLen, start, r.path) };
}
