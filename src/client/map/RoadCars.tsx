import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Runner } from '../runner';
import type { Road } from './scenery';
import { makeRoadTraffic } from './traffic';
import { r1 } from './svg';

const paint=['#be4146','#f3b84e','#468c79','#719dd0','#e9d8ae'];

export function RoadCars({roads,runner}:{roads:Road[];runner:Runner}) {
  const traffic=useMemo(()=>makeRoadTraffic(roads,runner.sim.net.crossings),[roads,runner]);
  const root=useRef<SVGGElement>(null);
  useLayoutEffect(()=>{
    const nodes=Array.from(root.current!.children).map(lane=>Array.from(lane.children));
    let tick=-1, alpha=-1;
    const draw=()=>{
      if (tick===runner.sim.tick && alpha===runner.alpha) return;
      tick=runner.sim.tick; alpha=runner.alpha;
      traffic.forEach((route,r)=>route.cars.forEach((_,i)=>{
        const p=route.pose(i,alpha);
        nodes[r][i].setAttribute('transform',`translate(${r1(p.x)} ${r1(p.y)}) rotate(${r1(p.a*180/Math.PI)})`);
      }));
    };
    draw();
    const offStep=runner.onStep(()=>traffic.forEach(r=>r.step(runner.sim.crossings)));
    const offFrame=runner.onFrame(draw);
    const offReset=runner.onReset(()=>{traffic.forEach(r=>r.reset());draw();});
    return ()=>{offFrame();offStep();offReset();};
  },[traffic,runner]);
  return <g ref={root} className="road-traffic" pointerEvents="none" aria-hidden="true">
    {traffic.map((route,r)=><g key={r}>{route.cars.map((_,i)=><g key={i}>
      <rect x="-15" y="-7" width="31" height="16" rx="5" fill="#324354" opacity=".32"/>
      <rect x="-11" y="-8" width="7" height="16" rx="2" fill="#26313d"/>
      <rect x="5" y="-8" width="7" height="16" rx="2" fill="#26313d"/>
      <rect x="-15" y="-7" width="30" height="14" rx="5" fill={paint[(i+2*r)%paint.length]} stroke="#394a54" strokeWidth="1.3"/>
      <path d="M-9-5h13l3 2v6L4 5H-9z" fill="#234457"/>
      {i%3===0 ? <g><rect x="-9" y="-5" width="10" height="10" rx="1" fill="#a93849"/><path d="M-4-5V5M-9 0H1" stroke="#ffe29a" strokeWidth="2"/></g> :
        <rect x="-6" y="-5" width="7" height="10" rx="1.5" fill="#e9e9df"/>}
      <path d="M13-5v3m0 4v3" stroke="#fff1bc" strokeWidth="2.5"/><path d="M-14-4v2m0 4v2" stroke="#ff6a57" strokeWidth="2"/>
    </g>)}</g>)}
  </g>;
}
