import type { Vec } from '../../shared/geometry';
import type { Txt } from '../../shared/i18n';
import type { Network } from '../../shared/network/types';
import { Rng } from '../../shared/rng';
import { Proximity, ellipseZone, inZone, rectZone, sampleSmooth, simplify, smoothPath, toWorld } from './geom';
import type { Zone } from './geom';

export type HouseKind = 'cot1' | 'cot2' | 'cot3' | 'cot4' | 'church' | 'stall' | 'hut';
export type PropKind = 'gift' | 'snowman' | 'deer' | 'sled' | 'skater' | 'barrel';
export type SpotKind = 'hall' | 'barn' | 'workshop';

export interface Tree { x: number; y: number; s: number; v: number }
export interface House { id: string; x: number; y: number; kind: HouseKind; s: number; flip: boolean }
export interface Prop { id: string; kind: PropKind; x: number; y: number; s: number; flip: boolean; v: number }
export interface Road { id: string; pts: Vec[]; d: string }
export interface Spot { id: string; name: Txt; bx: number; by: number; kind: SpotKind; variant: string; s: number; signX: number; signY: number }
export interface Lamp { x: number; y: number; r: number }
export interface Drift { x: number; y: number; rx: number; ry: number; rot: number; a: number }
export interface Sparkle { x: number; y: number; s: number; tw: boolean }
export interface Bulb { x: number; y: number; c: number }

export interface Scenery {
  roads: Road[];
  trees: Tree[];
  houses: House[];
  props: Prop[];
  spots: Spot[];
  lamps: Lamp[];
  drifts: Drift[];
  sparkles: Sparkle[];
  bulbs: Bulb[];
  strings: string[];
  lake: { cx: number; cy: number; rx: number; ry: number; path: string; shore: string };
  plaza: { cx: number; cy: number; rx: number; ry: number };
  tree: { x: number; y: number };
}

const LAKE = { cx: 1740, cy: 905, rx: 215, ry: 170 };
const PLAZA = { cx: 820, cy: 925, rx: 135, ry: 92 };

const ROADS: Record<string, [number, number][]> = {
  xl: [[100, 520], [300, 520], [470, 520], [560, 585], [620, 680], [690, 775], [765, 855]],
  xb: [[530, 1650], [530, 1480], [530, 1340], [590, 1230], [660, 1130], [735, 1040], [790, 975]],
  xr1w: [[2200, 520], [2060, 520], [1975, 556], [1925, 625], [1985, 690], [2025, 790]],
  xr2w: [[2200, 1285], [2060, 1285], [1975, 1245], [1925, 1180], [1985, 1120], [2025, 1020]],
  shore: [[2025, 790], [2040, 905], [2025, 1020]],
  xr1e: [[2200, 520], [2330, 520], [2372, 640], [2392, 760], [2395, 850]],
  xr2e: [[2200, 1285], [2330, 1285], [2372, 1170], [2392, 1070], [2385, 1000]],
};

const GROVES: [number, number, number, number][] = [
  [520, 580, 170, 0.7], [1010, 560, 130, 0.6], [500, 1270, 170, 0.7], [1040, 1250, 150, 0.6],
  [1560, 640, 120, 0.6], [1560, 1180, 130, 0.6], [1500, 905, 70, 0.5], [1330, 380, 60, 0.4],
];

function closedBlob(pts: Vec[]): string {
  const n = pts.length;
  let s = `M${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    s += `C${(p1.x + (p2.x - p0.x) / 6).toFixed(1)} ${(p1.y + (p2.y - p0.y) / 6).toFixed(1)} ${(p2.x - (p3.x - p1.x) / 6).toFixed(1)} ${(p2.y - (p3.y - p1.y) / 6).toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return s + 'Z';
}

export function buildScenery(net: Network): Scenery {
  const rng = new Rng(24121225);
  const tracks = new Proximity(40);
  for (const e of net.edges) tracks.addLine(simplify(e.poly.pts, 0.5), 12);

  const roads: Road[] = Object.entries(ROADS).map(([id, p]) => ({ id, pts: p.map(([x, y]) => ({ x, y })), d: '' }));
  const roadIdx = new Proximity(40);
  for (const r of roads) {
    r.d = smoothPath(r.pts);
    roadIdx.addLine(sampleSmooth(r.pts, 8), 10);
  }

  const zones: Zone[] = [];
  for (const f of net.facilities) {
    const c = [toWorld(f, -70, -150), toWorld(f, f.L + 70, (f.k - 1) * 44 + 70)];
    zones.push(rectZone(Math.min(c[0].x, c[1].x), Math.min(c[0].y, c[1].y), Math.max(c[0].x, c[1].x), Math.max(c[0].y, c[1].y)));
  }
  zones.push(ellipseZone(LAKE.cx, LAKE.cy, LAKE.rx + 30, LAKE.ry + 30), ellipseZone(PLAZA.cx, PLAZA.cy, PLAZA.rx + 25, PLAZA.ry + 25));

  const spotDefs: Record<string, Omit<Spot, 'id' | 'name' | 'signX' | 'signY'> & { sign: 'above' | 'below' }> = {
    N: { bx: 790, by: 262, kind: 'hall', variant: 'star', s: 1.25, sign: 'above' },
    SAP: { bx: 1760, by: 262, kind: 'hall', variant: 'pine', s: 1.05, sign: 'above' },
    LAC: { bx: 1760, by: 1612, kind: 'hall', variant: 'ice', s: 1.05, sign: 'below' },
    HOUX: { bx: 860, by: 1612, kind: 'hall', variant: 'holly', s: 1.05, sign: 'below' },
    C: { bx: 1206, by: 925, kind: 'hall', variant: 'ginger', s: 1.1, sign: 'above' },
    ATE: { bx: 2330, by: 1000, kind: 'workshop', variant: 'atelier', s: 1.0, sign: 'above' },
    DEP: { bx: 208, by: 985, kind: 'barn', variant: 'barn', s: 1.1, sign: 'above' },
  };
  const spots: Spot[] = [];
  for (const f of net.facilities) {
    const d = spotDefs[f.id];
    if (!d) continue;
    const h = 100 * d.s;
    const signY = d.sign === 'above' ? d.by - h - 18 : d.by + 26;
    spots.push({ id: f.id, name: f.name, bx: d.bx, by: d.by, kind: d.kind, variant: d.variant, s: d.s, signX: d.bx, signY });
    zones.push(rectZone(d.bx - 100 * d.s, Math.min(d.by - h - 40, signY - 20), d.bx + 100 * d.s, Math.max(d.by + 24, signY + 24)));
  }

  const houses: House[] = [];
  const clearOfHouses = (x: number, y: number, d: number): boolean => houses.every((h) => Math.hypot(h.x - x, h.y - y) >= d);
  const houseOk = (x: number, y: number): boolean =>
    x > 380 && x < 2420 && y > 330 && y < 1560 && tracks.dist(x, y, 80) >= 80 && tracks.dist(x, y - 38, 70) >= 70 && roadIdx.dist(x, y, 44) >= 44 &&
    !inZone(ellipseZone(LAKE.cx, LAKE.cy, LAKE.rx + 40, LAKE.ry + 55), x, y) && !inZone(ellipseZone(PLAZA.cx, PLAZA.cy, PLAZA.rx + 20, PLAZA.ry + 36), x, y) &&
    !zones.some((z) => inZone(z, x, y, 20)) && clearOfHouses(x, y, 86);
  const addHouse = (kind: HouseKind, x: number, y: number, s: number, flip: boolean, force = false): void => {
    if (force || houseOk(x, y)) houses.push({ id: `h${houses.length}`, kind, x, y, s, flip });
  };

  addHouse('church', 880, 768, 1.3, false, true);
  const cots: HouseKind[] = ['cot1', 'cot2', 'cot3', 'cot4'];
  for (const id of ['xl', 'xb', 'xr1w', 'xr2w', 'shore', 'xr1e', 'xr2e']) {
    const pts = sampleSmooth((roads.find((r) => r.id === id) as Road).pts, 12);
    let acc = 0;
    let side = rng.chance(0.5) ? 1 : -1;
    for (let i = 1; i < pts.length; i++) {
      acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (acc < 96) continue;
      acc = 0;
      const tx = pts[i].x - pts[i - 1].x;
      const ty = pts[i].y - pts[i - 1].y;
      const l = Math.hypot(tx, ty) || 1;
      side = -side;
      const off = 56 + rng.range(0, 16);
      addHouse(rng.pick(cots), pts[i].x - (ty / l) * off * side, pts[i].y + (tx / l) * off * side + 18, rng.range(0.95, 1.12), rng.chance(0.5));
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3;
    addHouse(rng.pick(cots), PLAZA.cx + Math.cos(a) * PLAZA.rx * 1.55, PLAZA.cy + Math.sin(a) * PLAZA.ry * 1.75, rng.range(0.95, 1.1), Math.cos(a) > 0);
  }
  for (const [x, y] of [[1480, 560], [1500, 1260], [1560, 760], [1560, 1050]] as const) addHouse(rng.pick(cots), x, y, 1, rng.chance(0.5));

  const props: Prop[] = [];
  const addProp = (kind: PropKind, x: number, y: number, s = 1, v = 0, flip = false): void => {
    props.push({ id: `p${props.length}`, kind, x, y, s, flip, v });
  };
  for (const [x, y, v] of [[582, 1560, 0], [610, 1572, 1], [480, 1566, 2], [2318, 1048, 0], [2350, 1062, 1], [2300, 884, 2]] as const) addProp('gift', x, y, 1.05, v);
  addProp('snowman', 2268, 1344, 1.15);
  addProp('snowman', 392, 560, 1, 0, true);
  addProp('deer', 160, 920, 1, 0, true);
  addProp('deer', 188, 1040, 1, 1);
  addProp('deer', 150, 1015, 0.9, 0, true);
  addProp('sled', 2438, 1098, 1.1);
  addProp('barrel', 244, 1050, 1);
  for (let i = 0; i < 5; i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = Math.sqrt(rng.range(0.05, 0.6));
    addProp('skater', LAKE.cx + Math.cos(a) * LAKE.rx * r * 0.9, LAKE.cy + Math.sin(a) * LAKE.ry * r * 0.9, 1, i, rng.chance(0.5));
  }
  const stalls: [number, number, number][] = [[PLAZA.cx - 92, PLAZA.cy - 44, 0], [PLAZA.cx + 92, PLAZA.cy - 44, 1], [PLAZA.cx - 98, PLAZA.cy + 50, 2], [PLAZA.cx + 98, PLAZA.cy + 52, 3]];
  for (const [x, y, v] of stalls) houses.push({ id: `s${v}`, kind: 'stall', x, y, s: 1, flip: v % 2 === 1 });
  houses.push({ id: 'hut', kind: 'hut', x: LAKE.cx - 60, y: LAKE.cy + LAKE.ry + 52, s: 1, flip: false });

  const trees: Tree[] = [];
  const treeIdx = new Proximity(40);
  const density = (x: number, y: number): number => {
    const inside = x > 336 && x < 2164 && y > 336 && y < 1444;
    let p = inside ? 0.12 : 0.88;
    for (const [gx, gy, gr, gw] of GROVES) p += gw * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / (gr * gr));
    return Math.min(1, p);
  };
  for (let n = 0; n < 16000; n++) {
    const x = rng.range(92, 2408);
    const y = rng.range(134, 1698);
    if (!rng.chance(density(x, y))) continue;
    const s = rng.range(0.72, 1.32);
    let ok = true;
    for (const k of [0, 0.35, 0.7, 1]) if (tracks.dist(x, y - 72 * s * k, 40) < 40) ok = false;
    if (!ok || roadIdx.dist(x, y, 40) < 40 || treeIdx.dist(x, y, 60) < 24 + 16 * s) continue;
    if (zones.some((z) => inZone(z, x, y, 12)) || houses.some((h) => Math.hypot(h.x - x, h.y - y) < 64)) continue;
    if (props.some((p) => Math.hypot(p.x - x, p.y - y) < 40)) continue;
    const v = rng.chance(0.18) ? 2 : rng.chance(0.4) ? 1 : 0;
    trees.push({ x, y, s, v });
    treeIdx.add(x, y);
  }
  trees.sort((a, b) => a.y - b.y);

  const drifts: Drift[] = [];
  for (let n = 0; n < 260 && drifts.length < 90; n++) {
    const x = rng.range(100, 2400);
    const y = rng.range(100, 1690);
    if (tracks.dist(x, y, 36) < 36 || roadIdx.dist(x, y, 40) < 40 || zones.some((z) => inZone(z, x, y, 0))) continue;
    drifts.push({ x, y, rx: rng.range(26, 96), ry: rng.range(10, 34), rot: rng.range(-14, 14), a: rng.range(0.35, 0.8) });
  }
  const sparkles: Sparkle[] = [];
  for (let n = 0; n < 700 && sparkles.length < 170; n++) {
    const x = rng.range(90, 2410);
    const y = rng.range(90, 1700);
    if (inZone(ellipseZone(LAKE.cx, LAKE.cy, LAKE.rx, LAKE.ry), x, y)) continue;
    sparkles.push({ x, y, s: rng.range(1.3, 2.8), tw: rng.chance(0.1) });
  }

  const lamps: Lamp[] = [];
  for (const f of net.facilities) {
    for (const p of f.platforms) {
      const v = (p.v0 + p.v1) / 2;
      for (const u of [p.u0 + 14, (p.u0 + p.u1) / 2, p.u1 - 14]) {
        const w = toWorld(f, u, v);
        lamps.push({ x: w.x, y: w.y, r: 44 });
      }
    }
  }
  for (const r of ['xl', 'xb', 'xr1w', 'xr2w']) {
    const pts = sampleSmooth((roads.find((q) => q.id === r) as Road).pts, 6);
    for (let i = 40; i < pts.length; i += 60) {
      const a = pts[i];
      const b = pts[i + 1] ?? pts[i - 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      lamps.push({ x: a.x - ((b.y - a.y) / l) * 30, y: a.y + ((b.x - a.x) / l) * 30, r: 52 });
    }
  }
  for (const [x, y] of [[PLAZA.cx - 128, PLAZA.cy], [PLAZA.cx + 128, PLAZA.cy], [PLAZA.cx, PLAZA.cy - 84], [PLAZA.cx, PLAZA.cy + 84]] as const) lamps.push({ x, y, r: 70 });
  for (const s of spots) lamps.push({ x: s.bx, y: s.by - 22, r: 96 * s.s });
  for (const h of houses) if (h.kind !== 'stall' && h.kind !== 'hut') lamps.push({ x: h.x, y: h.y - 14, r: 44 * h.s });

  const bulbs: Bulb[] = [];
  const strings: string[] = [];
  const garland = (cx: number, cy: number, rx: number, ry: number): void => {
    const n = 36;
    const pts: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry - 24 + 8 * Math.abs(Math.sin(a * 2)) });
    }
    strings.push(smoothPath(pts, 0.8));
    pts.forEach((p, i) => {
      if (i < n) bulbs.push({ x: p.x, y: p.y, c: i % 4 });
    });
  };
  garland(PLAZA.cx, PLAZA.cy, 128, 84);

  const pts: Vec[] = [];
  const nb = 14;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * Math.PI * 2;
    const w = 1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.cos(a * 5);
    pts.push({ x: LAKE.cx + Math.cos(a) * LAKE.rx * w, y: LAKE.cy + Math.sin(a) * LAKE.ry * w });
  }
  const shore: Vec[] = pts.map((p) => ({ x: LAKE.cx + (p.x - LAKE.cx) * 1.1, y: LAKE.cy + (p.y - LAKE.cy) * 1.12 }));

  return {
    roads, trees, houses, props, spots, lamps, drifts, sparkles, bulbs, strings,
    lake: { ...LAKE, path: closedBlob(pts), shore: closedBlob(shore) },
    plaza: PLAZA,
    tree: { x: PLAZA.cx, y: PLAZA.cy + 6 },
  };
}
