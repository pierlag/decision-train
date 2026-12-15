import type { Network } from '../network/types';
import { CAR_GAP } from './fleet';
import type { CarPose, CrossingState, TapeElem, Train } from './types';

export interface Pose {
  x: number;
  y: number;
  a: number;
}

/** Position et cap du point d’abscisse `pos` de la bande (écrêté aux extrémités). */
export function poseAt(net: Network, tape: readonly TapeElem[], pos: number): Pose {
  let k = 0;
  for (let i = tape.length - 1; i >= 0; i--) {
    if (tape[i].a0 <= pos) {
      k = i;
      break;
    }
  }
  const el = tape[k];
  const u = Math.min(el.len, Math.max(0, pos - el.a0));
  const d = el.dir > 0 ? u : el.len - u;
  const p = net.edges[el.edge].poly.at(d);
  return { x: p.x, y: p.y, a: el.dir > 0 ? p.a : p.a + Math.PI };
}

/** Pose de chaque véhicule : centre = milieu avant/arrière, cap = direction avant→arrière. */
export function computePoses(net: Network, tr: Train): CarPose[] {
  const out: CarPose[] = [];
  let front = tr.s;
  for (let i = 0; i < tr.carLens.length; i++) {
    const L = tr.carLens[i];
    const rear = front - L;
    const pf = poseAt(net, tr.tape, front);
    const pr = poseAt(net, tr.tape, rear);
    out.push({ x: (pf.x + pr.x) / 2, y: (pf.y + pr.y) / 2, a: Math.atan2(pf.y - pr.y, pf.x - pr.x), len: L });
    front = rear - CAR_GAP;
  }
  return out;
}

/** Intervalle [début, fin] du passage à niveau sur la bande du train, ou null s’il n’y est pas engagé. */
export function crossingSpan(tape: readonly TapeElem[], cr: CrossingState): [number, number] | null {
  for (let i = 0; i < tape.length; i++) {
    const el = tape[i];
    if (el.edge !== cr.def.edge) continue;
    const u = el.dir > 0 ? cr.def.d : el.len - cr.def.d;
    return [el.a0 + u - cr.def.half, el.a0 + u + cr.def.half];
  }
  return null;
}

export const tapeEnd = (tr: Train): number => {
  const l = tr.tape[tr.tape.length - 1];
  return l.a0 + l.len;
};

export const lastDe = (tr: Train): number => tr.tape[tr.tape.length - 1].de;
