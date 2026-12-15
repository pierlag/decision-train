import { describe, expect, it } from 'vitest';
import { buildNetwork } from '../src/shared/network/layout';
import { findRoute, reachableFacilities } from '../src/shared/network/routing';
import { dirEdge, dirIndex } from '../src/shared/network/types';
import { FLEET } from '../src/shared/sim/fleet';

const net = buildNetwork();
const edgeByLabel = (id: string): number => {
  const e = net.edges.find((x) => x.id === id);
  if (!e) throw new Error(`arête inconnue ${id}`);
  return e.idx;
};

describe('réseau ferroviaire', () => {
  it('préfixe chaque nom de train par le code de sa ligne, tout en gardant des noms distincts', () => {
    const prefix = { omnibus: 'O', express: 'E', cargo: 'F', spare: 'R' } as const;
    expect(new Set(FLEET.map(train => train.name)).size).toBe(FLEET.length);
    for (const train of FLEET) expect(train.name).toMatch(new RegExp(`^${prefix[train.cls]}-`));
  });

  it('se construit sans anomalie géométrique', () => {
    expect(net.problems).toEqual([]);
    expect(net.facilities).toHaveLength(7);
    expect(net.crossings).toHaveLength(4);
  });

  it('place chaque position d’arrêt hors de toute zone d’aiguillage', () => {
    for (const f of net.facilities) {
      for (const ti of f.tracks) {
        const e = net.edges[ti];
        const maxZone = Math.max(net.nodes[e.a].zone, net.nodes[e.b].zone);
        expect(e.stopFwd).toBeGreaterThan(0);
        expect(e.stopFwd - 150).toBeGreaterThan(maxZone);
        expect(e.length - e.stopBwd - 150).toBeGreaterThan(maxZone);
        expect(e.stopBwd).toBeGreaterThan(maxZone + 40);
        expect(e.length - e.stopFwd).toBeGreaterThan(maxZone + 40);
      }
    }
  });

  it('respecte le sens unique du pourtour et le double sens de l’accord central', () => {
    for (const id of ['t:top', 't:bot', 'c:N>RWT', 'c:SAP>ATE']) {
      const e = net.edges[edgeByLabel(id)];
      expect(e.fwd).toBe(true);
      expect(e.bwd).toBe(false);
    }
    for (const id of ['k:CST>C', 'k:C>CSB']) {
      const e = net.edges[edgeByLabel(id)];
      expect(e.fwd && e.bwd).toBe(true);
    }
  });

  it('relie toutes les installations depuis chaque voie de départ', () => {
    for (const f of net.facilities) {
      const dirs: Array<1 | -1> = f.twoWay ? [1, -1] : [1];
      for (const dir of dirs) {
        for (const ti of f.tracks) {
          const reach = reachableFacilities(net, dirIndex(ti, dir));
          for (const g of net.facilities) {
            expect(reach.has(g.id), `${f.id}/${dir} → ${g.id}`).toBe(true);
          }
        }
      }
    }
  });

  it('trouve un itinéraire pour chaque étape de chaque ligne', () => {
    for (const spec of FLEET) {
      const home = net.facilityById.get(spec.home);
      expect(home).toBeTruthy();
      const track = net.edges[(home as NonNullable<typeof home>).tracks[spec.homeTrack]];
      let start = dirIndex(track.idx, spec.homeDir);
      let here = spec.home;
      for (let i = 0; i < spec.stops.length * 2; i++) {
        const goal = spec.stops[i % spec.stops.length];
        if (goal === here) continue;
        const r = findRoute(net, { start, goal });
        expect(r, `${spec.id}: ${here} → ${goal}`).not.toBeNull();
        const last = (r as NonNullable<typeof r>).path.at(-1) as number;
        expect(net.edges[dirEdge(last)].facility).toBe(goal);
        start = last;
        here = goal;
      }
    }
  });

  it('contourne un tronçon fermé quand une autre voie mène à la même installation', () => {
    const lac = net.facilityById.get('LAC');
    expect(lac).toBeTruthy();
    const start = dirIndex(net.edges[(lac as NonNullable<typeof lac>).tracks[0]].idx, 1);
    const lower = edgeByLabel('k:C>CSB');
    const direct = findRoute(net, { start, goal: 'C' });
    expect(direct).not.toBeNull();
    expect(direct?.path.some((de) => dirEdge(de) === lower)).toBe(true);
    const detour = findRoute(net, { start, goal: 'C', blocked: (e) => e === lower });
    expect(detour).not.toBeNull();
    expect(detour?.path.some((de) => dirEdge(de) === lower)).toBe(false);
    expect((detour?.length ?? 0)).toBeGreaterThan((direct?.length ?? 0) * 2);
  });

  it('signale l’absence d’itinéraire quand un tronçon sans alternative est fermé', () => {
    const north = net.facilityById.get('N');
    const start = dirIndex(net.edges[(north as NonNullable<typeof north>).tracks[0]].idx, 1);
    for (const id of ['c:SAP>ATE', 't:top']) {
      const closed = edgeByLabel(id);
      expect(findRoute(net, { start, goal: 'ATE', blocked: (e) => e === closed })).toBeNull();
    }
  });
});
