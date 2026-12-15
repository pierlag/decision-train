import { describe, expect, it } from 'vitest';
import { buildScenery } from '../src/client/map/scenery';
import { makeRoadTraffic } from '../src/client/map/traffic';
import { Sim } from '../src/shared/sim/engine';

function network() {
  const sim=new Sim();
  return {sim,routes:makeRoadTraffic(buildScenery(sim.net).roads,sim.net.crossings)};
}

describe('Circulation routière du plateau',()=>{
  it('place une file en amont de chaque barrière dans les deux sens, puis la libère à pleine ouverture',()=>{
    const {sim,routes}=network();
    for (const gate of sim.crossings) gate.state='closing';
    for (let i=0;i<1100;i++) for (const r of routes) r.step(sim.crossings);
    for (const gate of sim.crossings) {
      const entries=routes.flatMap(r=>r.stops.filter(s=>s.crossing===gate.idx).map(s=>({r,s})));
      expect(entries).toHaveLength(2);
      for (const {r,s} of entries) {
        expect(r.cars.some(c=>Math.abs(c.s%r.path.length-s.s)<1e-5)).toBe(true);
        const at=r.path.at(s.s);
        expect(Math.hypot(at.x-gate.def.x,at.y-gate.def.y)).toBeGreaterThan(50);
      }
    }
    for (const r of routes) {
      const ordered=r.cars.map(c=>c.s%r.path.length).sort((a,b)=>a-b);
      for (let i=0;i<ordered.length;i++) expect((ordered[(i+1)%ordered.length]-ordered[i]+r.path.length)%r.path.length).toBeGreaterThan(36.99);
    }
    const before=routes.flatMap(r=>r.cars.map(c=>c.s));
    for (const state of ['closed','failed','opening'] as const) {
      for (const gate of sim.crossings) gate.state=state;
      for (let i=0;i<25;i++) for (const r of routes) r.step(sim.crossings);
      expect(routes.flatMap(r=>r.cars.map(c=>c.s))).toEqual(before);
    }
    for (const gate of sim.crossings) gate.state='open';
    for (let i=0;i<25;i++) for (const r of routes) r.step(sim.crossings);
    expect(routes.flatMap(r=>r.cars).every((c,i)=>c.s>before[i])).toBe(true);
    for (const r of routes) { r.reset(); expect(r.cars.every(c=>c.s===c.start && c.previous===c.start)).toBe(true); }
  });

  it('laisse dégager une voiture engagée et ne franchit pas les lignes d’arrêt quand un vrai train ferme la route',()=>{
    const {sim,routes}=network();
    const seen=new Set<string>();
    let occupation=false;
    for (let k=0;k<6000;k++) {
      sim.step();
      for (const route of routes) {
        route.step(sim.crossings);
        for (const stop of route.stops) {
          const gate=sim.crossings[stop.crossing];
          if (gate.state==='open') continue;
          seen.add(gate.def.id);
          for (const [i,c] of route.cars.entries()) {
            const line=stop.s+Math.ceil((c.previous-stop.s)/route.path.length)*route.path.length;
            if (c.previous<line-1e-6 && c.s>line+1e-6) throw new Error(`Ligne franchie à ${gate.def.id}`);
            if (gate.occupied) {
              occupation=true;
              const p=route.pose(i,1);
              if (Math.hypot(p.x-gate.def.x,p.y-gate.def.y)<31) throw new Error(`Voiture sur ${gate.def.id} pendant le passage du train`);
            }
          }
        }
      }
    }
    expect(seen.size).toBe(4);
    expect(occupation).toBe(true);
  });
});
