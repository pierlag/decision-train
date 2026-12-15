import { PathBuilder, Polyline, dist } from '../geometry';
import type { Vec } from '../geometry';
import type { LText } from '../i18n/types';
import { dirIndex } from './types';
import type {
  Crossing,
  EdgeKind,
  Facility,
  FacilityKind,
  NetEdge,
  NetNode,
  Network,
  NodeKind,
  PlatformRect,
} from './types';

/** Écartement entre voies, longueur d’une courbe en S, décalage du premier aiguillage, pas entre aiguillages. */
const W = 44;
const LS = 110;
const A0 = 50;
const PITCH = 64;
/** Distance minimale (axe à axe) entre deux voies sans ressource commune. */
export const CLEARANCE = 22;

/** Texte bilingue (français, anglais). */
const lt = (fr: string, en: string): LText => ({ fr, en });

export const WORLD = { w: 2500, h: 1780 };
const RING = { x0: 300, x1: 2200, y0: 300, y1: 1480, r: 150 };
const Q = (Math.PI * RING.r) / 2;
const SH = RING.x1 - RING.x0 - 2 * RING.r;
const SV = RING.y1 - RING.y0 - 2 * RING.r;
const RING_LEN = 2 * SH + 2 * SV + 4 * Q;

function ringPolyline(): Polyline {
  const { x0, x1, y0, y1, r } = RING;
  const pb = new PathBuilder({ x: x0 + r, y: y0 }, 4);
  for (let lap = 0; lap < 2; lap++) {
    pb.lineTo({ x: x1 - r, y: y0 });
    pb.arc({ x: x1 - r, y: y0 + r }, r, -Math.PI / 2, 0);
    pb.lineTo({ x: x1, y: y1 - r });
    pb.arc({ x: x1 - r, y: y1 - r }, r, 0, Math.PI / 2);
    pb.lineTo({ x: x0 + r, y: y1 });
    pb.arc({ x: x0 + r, y: y1 - r }, r, Math.PI / 2, Math.PI);
    pb.lineTo({ x: x0, y: y0 + r });
    pb.arc({ x: x0 + r, y: y0 + r }, r, Math.PI, 1.5 * Math.PI);
  }
  return new Polyline(pb.pts);
}

/** Abscisse curviligne sur l’anneau d’un point situé sur une portion droite. */
function ringS(x: number, y: number): number {
  const { x0, x1, y0, y1, r } = RING;
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  if (eq(y, y0) && x >= x0 + r - 1e-6 && x <= x1 - r + 1e-6) return x - (x0 + r);
  if (eq(x, x1) && y >= y0 + r - 1e-6 && y <= y1 - r + 1e-6) return SH + Q + (y - (y0 + r));
  if (eq(y, y1) && x >= x0 + r - 1e-6 && x <= x1 - r + 1e-6) return SH + 2 * Q + SV + (x1 - r - x);
  if (eq(x, x0) && y >= y0 + r - 1e-6 && y <= y1 - r + 1e-6) return 2 * SH + 3 * Q + SV + (y1 - r - y);
  throw new Error(`Point hors portion droite de l’anneau : ${x},${y}`);
}

interface EdgeDef {
  id: string;
  a: number;
  b: number;
  poly: Polyline;
  kind: EdgeKind;
  facility?: string | null;
  track?: number;
  fwd?: boolean;
  bwd?: boolean;
  vmax?: number;
  label?: LText;
  stretch?: boolean;
  stopFwd?: number;
  stopBwd?: number;
  ring?: [number, number];
}

class Builder {
  nodes: NetNode[] = [];
  edges: NetEdge[] = [];
  problems: string[] = [];
  ringRange = new Map<number, [number, number]>();
  private ids = new Map<string, number>();

  addNode(id: string, kind: NodeKind, x: number, y: number, facility: string | null): number {
    if (this.ids.has(id)) throw new Error(`Nœud en double : ${id}`);
    const idx = this.nodes.length;
    this.nodes.push({ idx, id, kind, x, y, edges: [], stem: -1, branches: [], zone: 0, facility });
    this.ids.set(id, idx);
    return idx;
  }

  node(id: string): number {
    const v = this.ids.get(id);
    if (v === undefined) throw new Error(`Nœud inconnu : ${id}`);
    return v;
  }

  addEdge(d: EdgeDef): number {
    const na = this.nodes[d.a];
    const nb = this.nodes[d.b];
    let poly = d.poly;
    const first = poly.pts[0];
    const last = poly.pts[poly.pts.length - 1];
    if (dist(first, na) > 1.5 || dist(last, nb) > 1.5) {
      this.problems.push(`Arête ${d.id} : extrémités ≠ nœuds (${dist(first, na).toFixed(2)} / ${dist(last, nb).toFixed(2)})`);
    }
    const pts = poly.pts.slice();
    pts[0] = { x: na.x, y: na.y };
    pts[pts.length - 1] = { x: nb.x, y: nb.y };
    poly = new Polyline(pts);
    const idx = this.edges.length;
    const defaultV = d.kind === 'arc' ? 80 : d.kind === 'stem' ? 80 : 120;
    this.edges.push({
      idx,
      id: d.id,
      a: d.a,
      b: d.b,
      poly,
      length: poly.length,
      kind: d.kind,
      facility: d.facility ?? null,
      track: d.track ?? -1,
      fwd: d.fwd ?? true,
      bwd: d.bwd ?? false,
      vmax: d.vmax ?? defaultV,
      label: d.label ?? lt(d.id, d.id),
      stretch: d.stretch ?? false,
      stopFwd: d.stopFwd ?? -1,
      stopBwd: d.stopBwd ?? -1,
    });
    na.edges.push(idx);
    nb.edges.push(idx);
    if (d.ring) this.ringRange.set(idx, d.ring);
    return idx;
  }

  setSwitch(node: number, stem: number, branches: [number, number]): void {
    const n = this.nodes[node];
    n.stem = stem;
    n.branches = branches;
  }
}

interface FacSpec {
  id: string;
  name: LText;
  short: LText;
  kind: FacilityKind;
  k: 2 | 3;
  L: number;
  A: Vec;
  eu: Vec;
  ev: Vec;
  twoWay: boolean;
}

/** Abscisse d’arc (depuis le début) où la coordonnée locale u atteint la cible, pour une polyligne locale croissante en u. */
function arcAtU(pts: Vec[], target: number): number {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1];
    const q = pts[i];
    const seg = dist(p, q);
    if (target >= p.x - 1e-9 && target <= q.x + 1e-9) {
      const du = q.x - p.x;
      const t = du > 1e-9 ? (target - p.x) / du : 0;
      return acc + t * seg;
    }
    acc += seg;
  }
  return acc;
}

function buildFacility(b: Builder, spec: FacSpec): Facility {
  const { id, k, L, A, eu, ev, twoWay } = spec;
  const map = (p: Vec): Vec => ({ x: A.x + eu.x * p.x + ev.x * p.y, y: A.y + eu.y * p.x + ev.y * p.y });
  const mapPoly = (pts: Vec[]) => new Polyline(pts.map(map));
  const nodes: number[] = [];
  const edges: number[] = [];
  const addNode = (suffix: string, u: number, kind: NodeKind): number => {
    const p = map({ x: u, y: 0 });
    const i = b.addNode(`${id}.${suffix}`, kind, p.x, p.y, id);
    nodes.push(i);
    return i;
  };
  const line = (u0: number, u1: number): Vec[] => new PathBuilder({ x: u0, y: 0 }, 4).lineTo({ x: u1, y: 0 }).pts;
  const hump = (u0: number, v: number): Vec[] => {
    const u1 = u0 + LS;
    const u2 = L - u0 - LS;
    const u3 = L - u0;
    const pb = new PathBuilder({ x: u0, y: 0 }, 4);
    pb.cubicTo({ x: u0 + LS / 2, y: 0 }, { x: u1 - LS / 2, y: v }, { x: u1, y: v });
    pb.lineTo({ x: u2, y: v });
    pb.cubicTo({ x: u2 + LS / 2, y: v }, { x: u3 - LS / 2, y: 0 }, { x: u3, y: 0 });
    return pb.pts;
  };

  const Fa = A0 + PITCH * (k - 2) + LS;
  const Fb = L - Fa;
  const HEAD_MARGIN = 4;
  const S = spec.short;
  const edge = (
    suffix: string,
    a: number,
    bb: number,
    pts: Vec[],
    kind: EdgeKind,
    track: number,
    vmax: number,
    label: LText,
  ): number => {
    const isTrack = kind === 'track';
    const e = b.addEdge({
      id: `${id}.${suffix}`,
      a,
      b: bb,
      poly: mapPoly(pts),
      kind,
      facility: id,
      track,
      fwd: true,
      bwd: twoWay,
      vmax,
      label,
      stopFwd: isTrack ? arcAtU(pts, Fb - HEAD_MARGIN) : -1,
      stopBwd: isTrack ? arcAtU(pts, Fa + HEAD_MARGIN) : -1,
    });
    edges.push(e);
    return e;
  };

  const tracks: number[] = [];
  const nodeA = addNode('A', 0, 'plain');
  let nodeB = -1;
  if (k === 2) {
    const s1a = addNode('S1A', A0, 'switch');
    const s1b = addNode('S1B', L - A0, 'switch');
    nodeB = addNode('B', L, 'plain');
    const stemA = edge('stemA', nodeA, s1a, line(0, A0), 'stem', -1, 80, lt(`Entrée ${S.fr}`, `${S.en} entrance`));
    const t0 = edge('T0', s1a, s1b, line(A0, L - A0), 'track', 0, 80, lt(`${S.fr} · voie directe`, `${S.en} · through track`));
    const t1 = edge('T1', s1a, s1b, hump(A0, W), 'track', 1, 50, lt(`${S.fr} · voie 1`, `${S.en} · track 1`));
    const stemB = edge('stemB', s1b, nodeB, line(L - A0, L), 'stem', -1, 80, lt(`Sortie ${S.fr}`, `${S.en} exit`));
    b.setSwitch(s1a, stemA, [t0, t1]);
    b.setSwitch(s1b, stemB, [t0, t1]);
    tracks.push(t0, t1);
  } else {
    const s2a = addNode('S2A', A0, 'switch');
    const s1a = addNode('S1A', A0 + PITCH, 'switch');
    const s1b = addNode('S1B', L - A0 - PITCH, 'switch');
    const s2b = addNode('S2B', L - A0, 'switch');
    nodeB = addNode('B', L, 'plain');
    const eA = edge('stemA', nodeA, s2a, line(0, A0), 'stem', -1, 80, lt(`Entrée ${S.fr}`, `${S.en} entrance`));
    const e21 = edge('mid.A', s2a, s1a, line(A0, A0 + PITCH), 'stem', -1, 80, lt(`${S.fr} · raccord`, `${S.en} · link`));
    const t0 = edge('T0', s1a, s1b, line(A0 + PITCH, L - A0 - PITCH), 'track', 0, 80, lt(`${S.fr} · voie directe`, `${S.en} · through track`));
    const t1 = edge('T1', s1a, s1b, hump(A0 + PITCH, W), 'track', 1, 50, lt(`${S.fr} · voie 1`, `${S.en} · track 1`));
    const e1b2b = edge('mid.B', s1b, s2b, line(L - A0 - PITCH, L - A0), 'stem', -1, 80, lt(`${S.fr} · raccord`, `${S.en} · link`));
    const t2 = edge('T2', s2a, s2b, hump(A0, 2 * W), 'track', 2, 50, lt(`${S.fr} · voie 2`, `${S.en} · track 2`));
    const eB = edge('stemB', s2b, nodeB, line(L - A0, L), 'stem', -1, 80, lt(`Sortie ${S.fr}`, `${S.en} exit`));
    b.setSwitch(s2a, eA, [e21, t2]);
    b.setSwitch(s1a, e21, [t0, t1]);
    b.setSwitch(s1b, e1b2b, [t0, t1]);
    b.setSwitch(s2b, eB, [e1b2b, t2]);
    tracks.push(t0, t1, t2);
  }

  const platforms: PlatformRect[] = [{ u0: Fa, u1: Fb, v0: 12, v1: W - 12 }];
  if (k === 3) platforms.push({ u0: Fa, u1: Fb, v0: W + 12, v1: 2 * W - 12 });
  const mid = map({ x: L / 2, y: -62 });
  return {
    id,
    name: spec.name,
    short: spec.short,
    kind: spec.kind,
    k,
    L,
    A: map({ x: 0, y: 0 }),
    B: map({ x: L, y: 0 }),
    eu,
    ev,
    twoWay,
    nodeA,
    nodeB,
    tracks,
    edges,
    nodes,
    Fa,
    Fb,
    platforms,
    label: mid,
    angle: Math.atan2(eu.y, eu.x),
  };
}

interface CrossingSpec {
  id: string;
  name: LText;
  x: number;
  y: number;
}

const CROSSINGS: CrossingSpec[] = [
  { id: 'XR1', name: lt('Passage des Lutins', 'Elves’ Crossing'), x: 2200, y: 520 },
  { id: 'XR2', name: lt('Chemin du Bonhomme de neige', 'Snowman Path'), x: 2200, y: 1285 },
  { id: 'XB', name: lt('Route des Cadeaux', 'Gift Road'), x: 530, y: 1480 },
  { id: 'XL', name: lt('Allée des Sapins', 'Fir Tree Avenue'), x: 300, y: 520 },
];

export function buildNetwork(): Network {
  const b = new Builder();
  const ring = ringPolyline();
  const ringSlice = (s0: number, s1: number): Polyline => ring.slice(s0, s1 < s0 ? s1 + RING_LEN : s1);

  const N = buildFacility(b, {
    id: 'N', name: lt('Étoile-du-Nord', 'North Star'), short: lt('Étoile-du-Nord', 'North Star'), kind: 'station', k: 3, L: 640,
    A: { x: 470, y: 300 }, eu: { x: 1, y: 0 }, ev: { x: 0, y: 1 }, twoWay: false,
  });
  const SAP = buildFacility(b, {
    id: 'SAP', name: lt('Sapinière', 'Fir Grove'), short: lt('Sapinière', 'Fir Grove'), kind: 'station', k: 2, L: 500,
    A: { x: 1510, y: 300 }, eu: { x: 1, y: 0 }, ev: { x: 0, y: 1 }, twoWay: false,
  });
  const ATE = buildFacility(b, {
    id: 'ATE', name: lt('Atelier du Père Noël', 'Santa’s Workshop'), short: lt('Atelier', 'Workshop'), kind: 'depot', k: 3, L: 640,
    A: { x: 2200, y: 590 }, eu: { x: 0, y: 1 }, ev: { x: -1, y: 0 }, twoWay: false,
  });
  const LAC = buildFacility(b, {
    id: 'LAC', name: lt('Lac-Gelé', 'Frozen Lake'), short: lt('Lac-Gelé', 'Frozen Lake'), kind: 'station', k: 2, L: 500,
    A: { x: 2010, y: 1480 }, eu: { x: -1, y: 0 }, ev: { x: 0, y: -1 }, twoWay: false,
  });
  const HOUX = buildFacility(b, {
    id: 'HOUX', name: lt('Houx-Vert', 'Holly Green'), short: lt('Houx-Vert', 'Holly Green'), kind: 'station', k: 2, L: 500,
    A: { x: 1110, y: 1480 }, eu: { x: -1, y: 0 }, ev: { x: 0, y: -1 }, twoWay: false,
  });
  const DEP = buildFacility(b, {
    id: 'DEP', name: lt('Dépôt des Rennes', 'Reindeer Depot'), short: lt('Dépôt', 'Depot'), kind: 'depot', k: 3, L: 640,
    A: { x: 300, y: 1230 }, eu: { x: 0, y: -1 }, ev: { x: 1, y: 0 }, twoWay: false,
  });
  const HUB = buildFacility(b, {
    id: 'C', name: lt('Pain-d’Épices', 'Gingerbread'), short: lt('Pain-d’Épices', 'Gingerbread'), kind: 'hub', k: 3, L: 640,
    A: { x: 1310, y: 570 }, eu: { x: 0, y: 1 }, ev: { x: 1, y: 0 }, twoWay: true,
  });

  // Aiguillages de jonction anneau ↔ accord.
  const rwT = b.addNode('RWT', 'switch', 1160, 300, null);
  const reT = b.addNode('RET', 'switch', 1460, 300, null);
  const csT = b.addNode('CST', 'switch', 1310, 450, null);
  const csB = b.addNode('CSB', 'switch', 1310, 1330, null);
  const reB = b.addNode('REB', 'switch', 1460, 1480, null);
  const rwB = b.addNode('RWB', 'switch', 1160, 1480, null);

  const section = (a: Facility, z: Facility): LText => lt(`Tronçon ${a.short.fr} → ${z.short.fr}`, `Section ${a.short.en} → ${z.short.en}`);
  const corridor = (
    id: string,
    a: number,
    bb: number,
    from: Vec,
    to: Vec,
    kind: EdgeKind,
    label: LText,
    stretch: boolean,
    vmax = 120,
  ): number => {
    const s0 = ringS(from.x, from.y);
    const s1 = ringS(to.x, to.y);
    return b.addEdge({ id, a, b: bb, poly: ringSlice(s0, s1), kind, label, stretch, vmax, ring: [s0, s1 < s0 ? s1 + RING_LEN : s1] });
  };
  const nodePt = (i: number): Vec => ({ x: b.nodes[i].x, y: b.nodes[i].y });

  const cDepN = corridor('c:DEP>N', HOUXorDEPB(DEP), N.nodeA, nodePt(DEP.nodeB), nodePt(N.nodeA), 'corridor', section(DEP, N), true);
  const cNRw = corridor('c:N>RWT', N.nodeB, rwT, nodePt(N.nodeB), nodePt(rwT), 'corridor', lt('Aiguillage nord-ouest', 'North-west switch'), false);
  const tTop = corridor('t:top', rwT, reT, nodePt(rwT), nodePt(reT), 'through', lt('Voie directe du carrefour nord', 'North junction through track'), true);
  const cReSap = corridor('c:RET>SAP', reT, SAP.nodeA, nodePt(reT), nodePt(SAP.nodeA), 'corridor', lt('Aiguillage nord-est', 'North-east switch'), false);
  const cSapAte = corridor('c:SAP>ATE', SAP.nodeB, ATE.nodeA, nodePt(SAP.nodeB), nodePt(ATE.nodeA), 'corridor', section(SAP, ATE), true);
  const cAteLac = corridor('c:ATE>LAC', ATE.nodeB, LAC.nodeA, nodePt(ATE.nodeB), nodePt(LAC.nodeA), 'corridor', section(ATE, LAC), true);
  const cLacRe = corridor('c:LAC>REB', LAC.nodeB, reB, nodePt(LAC.nodeB), nodePt(reB), 'corridor', lt('Aiguillage sud-est', 'South-east switch'), false);
  const tBot = corridor('t:bot', reB, rwB, nodePt(reB), nodePt(rwB), 'through', lt('Voie directe du carrefour sud', 'South junction through track'), true);
  const cRwHoux = corridor('c:RWB>HOUX', rwB, HOUX.nodeA, nodePt(rwB), nodePt(HOUX.nodeA), 'corridor', lt('Aiguillage sud-ouest', 'South-west switch'), false);
  const cHouxDep = corridor('c:HOUX>DEP', HOUX.nodeB, DEP.nodeA, nodePt(HOUX.nodeB), nodePt(DEP.nodeA), 'corridor', section(HOUX, DEP), true);

  // Arcs de raccordement et accord central.
  const arc = (id: string, a: number, bb: number, c: Vec, a0: number, a1: number, label: LText): number => {
    const start = { x: c.x + 150 * Math.cos(a0), y: c.y + 150 * Math.sin(a0) };
    const pb = new PathBuilder(start, 4).arc(c, 150, a0, a1);
    return b.addEdge({ id, a, b: bb, poly: new Polyline(pb.pts), kind: 'arc', vmax: 70, label, stretch: false });
  };
  const arcWT = arc('a:RWT>CST', rwT, csT, { x: 1160, y: 450 }, -Math.PI / 2, 0, lt('Raccord nord-ouest vers l’accord', 'North-west link to the central connector'));
  const arcET = arc('a:CST>RET', csT, reT, { x: 1460, y: 450 }, Math.PI, 1.5 * Math.PI, lt('Raccord de l’accord vers le nord-est', 'Central connector link to the north-east'));
  const arcEB = arc('a:REB>CSB', reB, csB, { x: 1460, y: 1330 }, Math.PI / 2, Math.PI, lt('Raccord sud-est vers l’accord', 'South-east link to the central connector'));
  const arcWB = arc('a:CSB>RWB', csB, rwB, { x: 1160, y: 1330 }, 0, Math.PI / 2, lt('Raccord de l’accord vers le sud-ouest', 'Central connector link to the south-west'));
  const chordLine = (a: Vec, bb: Vec): Polyline => new Polyline(new PathBuilder(a, 4).lineTo(bb).pts);
  const chTop = b.addEdge({
    id: 'k:CST>C', a: csT, b: HUB.nodeA, poly: chordLine({ x: 1310, y: 450 }, { x: 1310, y: 570 }),
    kind: 'chord', fwd: true, bwd: true, vmax: 90, label: lt('Accord central nord', 'North central connector'), stretch: false,
  });
  const chBot = b.addEdge({
    id: 'k:C>CSB', a: HUB.nodeB, b: csB, poly: chordLine({ x: 1310, y: 1210 }, { x: 1310, y: 1330 }),
    kind: 'chord', fwd: true, bwd: true, vmax: 90, label: lt('Accord central sud', 'South central connector'), stretch: false,
  });

  b.setSwitch(rwT, cNRw, [tTop, arcWT]);
  b.setSwitch(reT, cReSap, [tTop, arcET]);
  b.setSwitch(csT, chTop, [arcWT, arcET]);
  b.setSwitch(csB, chBot, [arcEB, arcWB]);
  b.setSwitch(reB, cLacRe, [tBot, arcEB]);
  b.setSwitch(rwB, cRwHoux, [tBot, arcWB]);

  // Passages à niveau sur les tronçons de l’anneau.
  const crossings: Crossing[] = [];
  for (const spec of CROSSINGS) {
    const s = ringS(spec.x, spec.y);
    let found = false;
    for (const [idx, [s0, s1]] of b.ringRange) {
      for (const sc of [s, s + RING_LEN]) {
        if (sc > s0 + 1 && sc < s1 - 1) {
          const e = b.edges[idx];
          const d = sc - s0;
          const p = e.poly.at(d);
          crossings.push({ id: spec.id, name: spec.name, edge: idx, d, half: 28, x: p.x, y: p.y, angle: p.a });
          found = true;
        }
      }
    }
    if (!found) b.problems.push(`Passage à niveau ${spec.id} : aucune arête trouvée`);
  }

  const facilities = [N, SAP, ATE, LAC, HOUX, DEP, HUB];
  const net: Network = {
    nodes: b.nodes,
    edges: b.edges,
    facilities,
    crossings,
    world: { ...WORLD },
    next: [],
    problems: b.problems,
    facilityById: new Map(facilities.map((f) => [f.id, f])),
  };
  void cDepN;
  void cNRw;
  void cReSap;
  void cSapAte;
  void cAteLac;
  void cLacRe;
  void cRwHoux;
  void cHouxDep;
  finalize(net);
  return net;
}

function HOUXorDEPB(dep: Facility): number {
  return dep.nodeB;
}

/** Peut-on passer de l’arête e1 à l’arête e2 au nœud n ? */
export function canPass(net: Network, n: number, e1: number, e2: number): boolean {
  const node = net.nodes[n];
  if (e1 === e2) return false;
  if (node.kind === 'plain') return true;
  return (e1 === node.stem && node.branches.includes(e2)) || (e2 === node.stem && node.branches.includes(e1));
}

function headingAtNode(net: Network, e: number, node: number, leaving: boolean): number {
  const edge = net.edges[e];
  const pts = edge.poly.pts;
  const n = pts.length;
  // Cap de parcours dans le sens « entrant dans / sortant du » nœud.
  if (edge.a === node) {
    const p = pts[0];
    const q = pts[Math.min(2, n - 1)];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    return leaving ? ang : ang + Math.PI;
  }
  const p = pts[n - 1];
  const q = pts[Math.max(n - 3, 0)];
  const ang = Math.atan2(q.y - p.y, q.x - p.x);
  return leaving ? ang : ang + Math.PI;
}

const angDiff = (a: number, b: number): number => {
  let d = Math.abs(a - b) % (2 * Math.PI);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
};

function finalize(net: Network): void {
  // Successeurs des arêtes orientées + continuité tangentielle.
  const nd = net.edges.length * 2;
  net.next = Array.from({ length: nd }, () => []);
  for (const e of net.edges) {
    for (const dir of [1, -1] as const) {
      if (dir > 0 ? !e.fwd : !e.bwd) continue;
      const end = dir > 0 ? e.b : e.a;
      for (const e2i of net.nodes[end].edges) {
        if (!canPass(net, end, e.idx, e2i)) continue;
        const e2 = net.edges[e2i];
        const dir2: 1 | -1 = e2.a === end ? 1 : -1;
        if (dir2 > 0 ? !e2.fwd : !e2.bwd) continue;
        net.next[dirIndex(e.idx, dir)].push(dirIndex(e2i, dir2));
        const h1 = headingAtNode(net, e.idx, end, false);
        const h2 = headingAtNode(net, e2i, end, true);
        if (angDiff(h1, h2) > 0.09) {
          net.problems.push(`Tangente discontinue en ${net.nodes[end].id} : ${e.id} → ${e2.id} (${((angDiff(h1, h2) * 180) / Math.PI).toFixed(1)}°)`);
        }
      }
    }
  }
  computeZones(net);
  for (const n of net.nodes) {
    if (n.kind === 'plain' && n.edges.length !== 2) net.problems.push(`Nœud simple ${n.id} avec ${n.edges.length} arêtes`);
    if (n.kind === 'switch' && (n.stem < 0 || n.branches.length !== 2 || n.edges.length !== 3)) {
      net.problems.push(`Aiguille ${n.id} mal définie (${n.edges.length} arêtes)`);
    }
  }
}

const STEP = 3;

/** Calcule le rayon de protection de chaque aiguille et signale les voies trop proches sans ressource commune. */
function computeZones(net: Network): void {
  interface Sample {
    e: number;
    x: number;
    y: number;
    s: number;
  }
  const samples: Sample[] = [];
  const cell = CLEARANCE;
  const grid = new Map<number, number[]>();
  const key = (cx: number, cy: number) => cx * 4096 + cy;
  for (const e of net.edges) {
    const n = Math.max(2, Math.ceil(e.length / STEP));
    for (let i = 0; i <= n; i++) {
      const s = (e.length * i) / n;
      const p = e.poly.at(s);
      const idx = samples.length;
      samples.push({ e: e.idx, x: p.x, y: p.y, s });
      const k = key(Math.floor(p.x / cell) + 8, Math.floor(p.y / cell) + 8);
      const arr = grid.get(k);
      if (arr) arr.push(idx);
      else grid.set(k, [idx]);
    }
  }
  const zone = new Array<number>(net.nodes.length).fill(0);
  const bad = new Map<string, number>();
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const cx = Math.floor(p.x / cell) + 8;
    const cy = Math.floor(p.y / cell) + 8;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = grid.get(key(cx + dx, cy + dy));
        if (!arr) continue;
        for (const j of arr) {
          const q = samples[j];
          if (q.e <= p.e) continue;
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d >= CLEARANCE) continue;
          const e1 = net.edges[p.e];
          const e2 = net.edges[q.e];
          let bestNode = -1;
          let bestCost = Infinity;
          for (const n of [e1.a, e1.b]) {
            if (n !== e2.a && n !== e2.b) continue;
            const a1 = n === e1.a ? p.s : e1.length - p.s;
            const a2 = n === e2.a ? q.s : e2.length - q.s;
            const cost = Math.max(a1, a2);
            if (cost < bestCost) {
              bestCost = cost;
              bestNode = n;
            }
          }
          if (bestNode < 0) {
            const k = `${e1.id} ~ ${e2.id}`;
            bad.set(k, Math.min(bad.get(k) ?? Infinity, d));
            continue;
          }
          if (net.nodes[bestNode].kind === 'plain') {
            if (bestCost > CLEARANCE + STEP * 2) {
              const k = `${e1.id} ~ ${e2.id} (nœud simple ${net.nodes[bestNode].id})`;
              bad.set(k, Math.min(bad.get(k) ?? Infinity, d));
            }
            continue;
          }
          if (bestCost > zone[bestNode]) zone[bestNode] = bestCost;
        }
      }
    }
  }
  for (const [k, d] of bad) net.problems.push(`Voies trop proches (${d.toFixed(1)} < ${CLEARANCE}) sans aiguille commune : ${k}`);
  for (const n of net.nodes) n.zone = n.kind === 'switch' ? Math.max(30, zone[n.idx] + STEP + 4) : 0;
}
