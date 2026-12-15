import { Polyline, type Vec } from '../../shared/geometry';
import type { Crossing } from '../../shared/network/types';
import { DT } from '../../shared/sim/kinematics';
import type { CrossingState } from '../../shared/sim/types';
import { offsetPts, sampleSmooth } from './geom';
import type { Road } from './scenery';

const LANE = 10;
const STOP = 52; // 33 jusqu’à la barrière, 15 pour le demi-véhicule et 4 de marge.
const GAP = 37;
const mod = (s: number, length: number) => ((s % length) + length) % length;

/** Un circuit aller-retour sur deux files, raccordées aux extrémités de la route. */
function circuit(centre: Vec[]) {
  const right = offsetPts(centre, LANE);
  const left = offsetPts([...centre].reverse(), LANE);
  function turn(p: Vec, from: Vec) {
    const a = Math.atan2(from.y-p.y, from.x-p.x);
    return Array.from({length:7}, (_,i) => ({
      x:p.x+LANE*Math.cos(a-(i+1)*Math.PI/8), y:p.y+LANE*Math.sin(a-(i+1)*Math.PI/8),
    }));
  }
  return new Polyline([...right, ...turn(centre.at(-1)!,right.at(-1)!), ...left,
    ...turn(centre[0],left.at(-1)!),right[0]]);
}

interface StopLine { s:number; crossing:number }
export class RoadTraffic {
  readonly stops: StopLine[] = [];
  readonly cars: {s:number; previous:number; start:number; speed:number}[];

  constructor(readonly path: Polyline, crossings: readonly Crossing[], count: number) {
    for (const [crossing,gate] of crossings.entries()) {
      // L’intersection avec l’axe du rail localise la barrière dans chaque sens.
      const tx = Math.cos(gate.angle), ty = Math.sin(gate.angle);
      for (let i=1;i<path.pts.length;i++) {
        const a=path.pts[i-1], b=path.pts[i];
        const u=(a.x-gate.x)*ty-(a.y-gate.y)*tx, v=(b.x-gate.x)*ty-(b.y-gate.y)*tx;
        if ((u<0)===(v<0)) continue;
        const k=u/(u-v);
        if (Math.hypot(a.x+(b.x-a.x)*k-gate.x,a.y+(b.y-a.y)*k-gate.y)>25) continue;
        this.stops.push({s:path.cum[i-1]+k*(path.cum[i]-path.cum[i-1])-STOP,crossing});
      }
    }
    this.cars=Array.from({length:count},(_,i)=>{
      const start=(i+0.25)*path.length/count;
      return {s:start,previous:start,start,speed:44+(i%3)*3};
    });
  }

  reset(): void {
    for (const car of this.cars) car.s=car.previous=car.start;
  }

  step(gates: readonly CrossingState[]): void {
    const length=this.path.length;
    for (const car of this.cars) car.previous=car.s;
    this.cars.forEach((car,i)=>{
      const ahead=this.cars[(i+1)%this.cars.length];
      let room=mod(ahead.previous-car.s,length)-GAP;
      for (const stop of this.stops) {
        const gate=gates[stop.crossing];
        if (gate.state!=='open' || gate.arm>0 || gate.occupied) {
          const gap=mod(stop.s-car.s,length);
          room=Math.min(room,gap<1e-7 || length-gap<1e-7 ? 0 : gap);
        }
      }
      const speed=Math.min(car.speed,Math.sqrt(2*24*Math.max(0,room)));
      car.s+=Math.max(0,Math.min(room,speed*DT));
    });
  }

  pose(index:number,alpha:number) {
    const car=this.cars[index];
    return this.path.at(mod(car.previous+(car.s-car.previous)*alpha,this.path.length));
  }
}

export function makeRoadTraffic(roads: Road[], crossings: Crossing[]): RoadTraffic[] {
  const routes=[['xl'],['xb'],['-xr1e','xr1w','shore','-xr2w','xr2e']];
  return routes.map(parts=>{
    const pts=parts.flatMap(id=>{
      const reverse=id.startsWith('-');
      const road=roads.find(r=>r.id===(reverse?id.slice(1):id));
      if (!road) throw new Error(`Route du décor introuvable : ${id}`);
      const segment=sampleSmooth(road.pts,14);
      return reverse?segment.reverse():segment;
    });
    const path=circuit(new Polyline(pts).pts);
    return new RoadTraffic(path,crossings,Math.max(3,Math.round(path.length/300)));
  });
}
