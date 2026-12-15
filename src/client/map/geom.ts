import type { Vec } from '../../shared/geometry';
import type { Facility } from '../../shared/network/types';

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();

/** Polyligne parallèle à distance d (positif : à gauche du sens de parcours en repère écran). */
export function offsetPts(pts: Vec[], d: number): Vec[] {
  const n = pts.length;
  const out: Vec[] = new Array<Vec>(n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[Math.min(n - 1, i + 1)];
    let tx = p2.x - p0.x;
    let ty = p2.y - p0.y;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    out[i] = { x: p1.x - ty * d, y: p1.y + tx * d };
  }
  return out;
}

/** Ramer–Douglas–Peucker itératif : conserve les extrémités, réduit fortement les segments droits. */
export function simplify(pts: Vec[], tol = 0.18): Vec[] {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop() as [number, number];
    const a = pts[lo];
    const b = pts[hi];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    let worst = -1;
    let wi = -1;
    for (let i = lo + 1; i < hi; i++) {
      const d = Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / l;
      if (d > worst) {
        worst = d;
        wi = i;
      }
    }
    if (worst > tol && wi > 0) {
      keep[wi] = 1;
      stack.push([lo, wi], [wi, hi]);
    }
  }
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

export function pathOf(pts: Vec[]): string {
  let s = '';
  for (let i = 0; i < pts.length; i++) s += (i === 0 ? 'M' : 'L') + f1(pts[i].x) + ' ' + f1(pts[i].y);
  return s;
}

/** Courbe lisse (Catmull-Rom → Bézier cubique) passant par tous les points. */
export function smoothPath(pts: Vec[], tension = 0.5): string {
  if (pts.length < 3) return pathOf(pts);
  let s = 'M' + f1(pts[0].x) + ' ' + f1(pts[0].y);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + ((p2.x - p0.x) * tension) / 3;
    const c1y = p1.y + ((p2.y - p0.y) * tension) / 3;
    const c2x = p2.x - ((p3.x - p1.x) * tension) / 3;
    const c2y = p2.y - ((p3.y - p1.y) * tension) / 3;
    s += `C${f1(c1x)} ${f1(c1y)} ${f1(c2x)} ${f1(c2y)} ${f1(p2.x)} ${f1(p2.y)}`;
  }
  return s;
}

/** Échantillonne une courbe lisse (même interpolation que smoothPath) pour tester les distances. */
export function sampleSmooth(pts: Vec[], per = 10, tension = 0.5): Vec[] {
  const out: Vec[] = [{ ...pts[0] }];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1.x + ((p2.x - p0.x) * tension) / 3;
    const c1y = p1.y + ((p2.y - p0.y) * tension) / 3;
    const c2x = p2.x - ((p3.x - p1.x) * tension) / 3;
    const c2y = p2.y - ((p3.y - p1.y) * tension) / 3;
    for (let k = 1; k <= per; k++) {
      const t = k / per;
      const u = 1 - t;
      out.push({
        x: u * u * u * p1.x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * p2.x,
        y: u * u * u * p1.y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * p2.y,
      });
    }
  }
  return out;
}

export function facilityMatrix(f: Facility): string {
  return `matrix(${f.eu.x} ${f.eu.y} ${f.ev.x} ${f.ev.y} ${f.A.x} ${f.A.y})`;
}

export function toWorld(f: Facility, u: number, v: number): Vec {
  return { x: f.A.x + f.eu.x * u + f.ev.x * v, y: f.A.y + f.eu.y * u + f.ev.y * v };
}

/** Index spatial de points d’obstacle (voies, routes) pour la distance minimale. */
export class Proximity {
  private readonly cells = new Map<number, Vec[]>();
  constructor(private readonly cell = 48) {}

  private key(cx: number, cy: number): number {
    return (cx + 512) * 4096 + (cy + 512);
  }

  add(x: number, y: number): void {
    const k = this.key(Math.floor(x / this.cell), Math.floor(y / this.cell));
    const arr = this.cells.get(k);
    if (arr) arr.push({ x, y });
    else this.cells.set(k, [{ x, y }]);
  }

  addLine(pts: Vec[], step = 10): void {
    for (let i = 0; i < pts.length; i++) {
      this.add(pts[i].x, pts[i].y);
      if (i === 0) continue;
      const a = pts[i - 1];
      const b = pts[i];
      const n = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / step);
      for (let j = 1; j < n; j++) this.add(a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n);
    }
  }

  /** Distance au plus proche point connu, plafonnée à `cap`. */
  dist(x: number, y: number, cap: number): number {
    const r = Math.ceil(cap / this.cell);
    const cx = Math.floor(x / this.cell);
    const cy = Math.floor(y / this.cell);
    let best = cap * cap;
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        const arr = this.cells.get(this.key(cx + i, cy + j));
        if (!arr) continue;
        for (const p of arr) {
          const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
          if (d < best) best = d;
        }
      }
    }
    return Math.sqrt(best);
  }
}

export interface Zone {
  /** Ellipse (cx, cy, rx, ry) ou rectangle (x0, y0, x1, y1). */
  kind: 'ellipse' | 'rect';
  a: number;
  b: number;
  c: number;
  d: number;
}

export const ellipseZone = (cx: number, cy: number, rx: number, ry: number): Zone => ({ kind: 'ellipse', a: cx, b: cy, c: rx, d: ry });
export const rectZone = (x0: number, y0: number, x1: number, y1: number): Zone => ({ kind: 'rect', a: x0, b: y0, c: x1, d: y1 });

export function inZone(z: Zone, x: number, y: number, margin = 0): boolean {
  if (z.kind === 'ellipse') {
    const dx = (x - z.a) / (z.c + margin);
    const dy = (y - z.b) / (z.d + margin);
    return dx * dx + dy * dy <= 1;
  }
  return x >= z.a - margin && x <= z.c + margin && y >= z.b - margin && y <= z.d + margin;
}
