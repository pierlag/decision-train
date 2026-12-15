import { describe, expect, it } from 'vitest';
import { dirEdge } from '../src/shared/network/types';
import { Sim } from '../src/shared/sim/engine';
import { releaseSpare } from '../src/shared/sim/decisions';
import { servicePaths, trainJourney } from '../src/shared/sim/itinerary';
import { poseAt } from '../src/shared/sim/tape';
import { upcomingDepartures } from '../src/shared/sim/departures';

describe('carte des horaires',()=>{
  it('projette cinq départs dans le sens de la desserte sans répéter un départ déjà effectué',()=>{
    const sim=new Sim(), tr=sim.trains.find(t=>t.spec.id==='O1')!;
    const rows=()=>upcomingDepartures(sim,tr);
    expect(rows().map(d=>[d.from,d.to])).toEqual([['N','SAP'],['SAP','LAC'],['LAC','HOUX'],['HOUX','N'],['N','SAP']]);
    tr.holdUntil=tr.departAt+6;
    expect(rows()[0].time).toBe(tr.holdUntil);
    for(let i=0;i<120 && tr.here;i++) sim.advance(1);
    expect(tr.here).toBeNull();
    expect(rows()[0].from).toBe('SAP');
    expect(rows()).toHaveLength(5);
    expect(rows().every((d,i,all)=>d.time>=sim.t && (!i || d.time>all[i-1].time))).toBe(true);
    const spare=sim.trains.find(t=>t.spec.spare)!;
    expect(upcomingDepartures(sim,spare)).toEqual([]);
    releaseSpare(sim,spare);
    expect(upcomingDepartures(sim,spare)).toHaveLength(5);
    spare.recall=true;
    expect(upcomingDepartures(sim,spare)).toEqual([]);
    sim.allStopped=true;
    expect(rows()).toEqual([]);
  });
  it('suit les voies orientées du train et distingue les arrêts des installations traversées',()=>{
    const sim=new Sim();
    sim.advance(37);
    for (const tr of sim.trains) {
      const j=trainJourney(sim.net,tr), paths=servicePaths(sim.net,j);
      expect(paths.complete).toBe(true);
      expect(j.x).toBeCloseTo(poseAt(sim.net,tr.tape,tr.s).x);
      expect(j.y).toBeCloseTo(poseAt(sim.net,tr.tape,tr.s).y);
      expect(new Set(j.stops)).toEqual(new Set(tr.stops));
      if (!tr.goal) { expect(paths.current).toEqual([]); continue; }
      expect(j.stops[0]).toBe(tr.goal);
      expect(paths.current.slice(0,j.path.length)).toEqual(j.path);
      for (let i=1;i<paths.current.length;i++) expect(sim.net.next[paths.current[i-1]]).toContain(paths.current[i]);
      expect(sim.net.edges[dirEdge(paths.current.at(-1)!)].facility).toBe(tr.goal);
    }
    const f1=sim.trains.find(tr=>tr.spec.id==='F1')!;
    expect(trainJourney(sim.net,f1).stops.sort()).toEqual(['HOUX','SAP']);
  });

  it('ne promet pas de départ au dépôt, suit la sortie du renfort puis son rappel',()=>{
    const sim=new Sim(), tr=sim.trains.find(t=>t.spec.spare)!;
    const render=()=>{const j=trainJourney(sim.net,tr);return {j,...servicePaths(sim.net,j)};};
    expect(render().current).toEqual([]);
    expect(render().later.length).toBeGreaterThan(0);
    releaseSpare(sim,tr);
    expect(render().current.length).toBeGreaterThan(0);
    expect(render().j.stops[0]).toBe(tr.stops[0]);
    sim.advance(60);
    tr.recall=true;tr.goal=tr.spec.home;tr.route=[];tr.endsAtGoal=false;
    expect(render().j.stops).toEqual([tr.spec.home]);
    expect(render().later).toEqual([]);
  });

  it('fait tourner les arrêts à chaque arrivée sans ajouter les gares traversées',()=>{
    const sim=new Sim(), tr=sim.trains.find(t=>t.spec.id==='O1')!;
    const read=()=>trainJourney(sim.net,tr);
    expect(read().stops).toEqual(['SAP','LAC','HOUX','N']);
    for(let i=0;i<120 && tr.goal==='SAP';i++) sim.advance(1);
    expect(read().stops).toEqual(['LAC','HOUX','N','SAP']);
    const paths=servicePaths(sim.net,read());
    for(const [i,leg] of paths.later.entries()) {
      expect(leg[0]).toBe((i===0?paths.current:paths.later[i-1]).at(-1));
      expect(sim.net.edges[dirEdge(leg.at(-1)!)].facility).toBe(read().stops[i+1]);
    }
  });
});
