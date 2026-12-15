export interface Vec {
  x: number;
  y: number;
}

export const vec = (x: number, y: number): Vec => ({ x, y });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
export const length = (a: Vec): number => Math.hypot(a.x, a.y);
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);

export function cubicPoint(p0: Vec, p1: Vec, p2: Vec, p3: Vec, t: number): Vec {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

/** Construit une polyligne échantillonnée (pas ≤ step) à partir de segments, arcs et courbes de Bézier. */
export class PathBuilder {
  readonly pts: Vec[] = [];
  constructor(start: Vec, private readonly step = 6) {
    this.pts.push({ ...start });
  }
  get last(): Vec {
    return this.pts[this.pts.length - 1];
  }
  lineTo(p: Vec): this {
    const a = this.last;
    const n = Math.max(1, Math.ceil(dist(a, p) / this.step));
    for (let i = 1; i <= n; i++) this.pts.push(lerpVec(a, p, i / n));
    return this;
  }
  /** Arc de cercle de centre c, rayon r, angle a0 → a1 (radians, repère écran y vers le bas). */
  arc(c: Vec, r: number, a0: number, a1: number): this {
    const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / this.step));
    for (let i = 1; i <= n; i++) {
      const a = lerp(a0, a1, i / n);
      this.pts.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
    }
    return this;
  }
  cubicTo(c1: Vec, c2: Vec, p3: Vec): this {
    const p0 = this.last;
    const approx = dist(p0, c1) + dist(c1, c2) + dist(c2, p3);
    const n = Math.max(4, Math.ceil(approx / this.step));
    for (let i = 1; i <= n; i++) this.pts.push(cubicPoint(p0, c1, c2, p3, i / n));
    return this;
  }
}

export interface PolyPose {
  x: number;
  y: number;
  /** Cap en radians (direction de parcours croissante de la polyligne). */
  a: number;
}

export class Polyline {
  readonly pts: Vec[];
  readonly cum: number[];
  readonly length: number;

  constructor(pts: Vec[]) {
    const clean: Vec[] = [];
    for (const p of pts) {
      const q = clean[clean.length - 1];
      if (!q || dist(p, q) > 1e-6) clean.push({ x: p.x, y: p.y });
    }
    this.pts = clean;
    this.cum = [0];
    for (let i = 1; i < clean.length; i++) this.cum.push(this.cum[i - 1] + dist(clean[i - 1], clean[i]));
    this.length = this.cum[this.cum.length - 1];
  }

  /** Pose à la distance d (bornée à [0, length]). */
  at(d: number): PolyPose {
    const n = this.pts.length;
    const dd = clamp(d, 0, this.length);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= dd) lo = mid;
      else hi = mid;
    }
    const a = this.pts[lo];
    const b = this.pts[hi];
    const seg = this.cum[hi] - this.cum[lo];
    const t = seg > 1e-9 ? (dd - this.cum[lo]) / seg : 0;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, a: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** Sous-polyligne entre les abscisses curvilignes a et b. */
  slice(a: number, b: number): Polyline {
    const lo = clamp(a, 0, this.length);
    const hi = clamp(b, 0, this.length);
    const p0 = this.at(lo);
    const p1 = this.at(hi);
    const out: Vec[] = [{ x: p0.x, y: p0.y }];
    for (let i = 0; i < this.pts.length; i++) if (this.cum[i] > lo + 1e-6 && this.cum[i] < hi - 1e-6) out.push(this.pts[i]);
    out.push({ x: p1.x, y: p1.y });
    return new Polyline(out);
  }

  toSvgPath(): string {
    let s = '';
    for (let i = 0; i < this.pts.length; i++) {
      const p = this.pts[i];
      s += (i === 0 ? 'M' : 'L') + p.x.toFixed(1) + ' ' + p.y.toFixed(1);
    }
    return s;
  }
}

/** Rectangle orienté (centre, cap, longueur, largeur) → 4 coins. */
export function obbCorners(cx: number, cy: number, angle: number, len: number, wid: number): Vec[] {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const hl = len / 2;
  const hw = wid / 2;
  return [
    { x: cx + ca * hl - sa * hw, y: cy + sa * hl + ca * hw },
    { x: cx + ca * hl + sa * hw, y: cy + sa * hl - ca * hw },
    { x: cx - ca * hl + sa * hw, y: cy - sa * hl - ca * hw },
    { x: cx - ca * hl - sa * hw, y: cy - sa * hl + ca * hw },
  ];
}

function project(poly: Vec[], ax: number, ay: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of poly) {
    const d = p.x * ax + p.y * ay;
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  return [lo, hi];
}

/** Test d'intersection de deux rectangles orientés (séparation par axes). `gap` > 0 impose une marge. */
export function obbOverlap(a: Vec[], b: Vec[], gap = 0): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < 2; i++) {
      const p = poly[i];
      const q = poly[i + 1];
      const ex = q.x - p.x;
      const ey = q.y - p.y;
      const l = Math.hypot(ex, ey) || 1;
      const ax = -ey / l;
      const ay = ex / l;
      const [aLo, aHi] = project(a, ax, ay);
      const [bLo, bHi] = project(b, ax, ay);
      if (aHi + gap < bLo || bHi + gap < aLo) return false;
    }
  }
  return true;
}

export const TAU = Math.PI * 2;
