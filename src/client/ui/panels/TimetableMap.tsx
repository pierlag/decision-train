import { dirEdge, dirSign } from '../../../shared/network/types';
import { clockString } from '../../../shared/sim/clock';
import { arrivalOffset, servicePaths } from '../../../shared/sim/itinerary';
import type { PanelSnapshot, TrainRow } from '../../../shared/sim/types';
import { runner, selectTimetableTrain } from '../../app';
import { useI18n } from '../../i18n';
import { pathOf, simplify } from '../../map/geom';
import { Chip, Section } from '../common';
import '../../styles/timetable-map.css';

const net = runner.sim.net;
const tracks = net.edges.map(e=>pathOf(simplify(e.poly.pts,1.2)));
const background = tracks.join('');
const station = (id: string) => net.facilityById.get(id)!;

function legPath(edges: number[], startOffset: number, endsAtStop: boolean): string {
  return edges.map((de,i)=>{
    const edge=net.edges[dirEdge(de)], forward=dirSign(de)>0;
    if (i!==0 && i!==edges.length-1) return tracks[edge.idx];
    const from = i===0 ? startOffset : forward?0:edge.length;
    const to = i===edges.length-1 && endsAtStop ? arrivalOffset(net,de) : forward?edge.length:0;
    return Math.abs(from-to)<0.001 ? '' : pathOf(simplify(edge.poly.slice(Math.min(from,to),Math.max(from,to)).pts,1.2));
  }).join('');
}

export function TimetableMap({snap,selected}:{snap:PanelSnapshot;selected:TrainRow}) {
  const { t, tx, f } = useI18n();
  const j=selected.journey;
  const paths=servicePaths(net,j);
  const parked=selected.phase==='parked';
  const trains=[...snap.trains.filter(tr=>tr.idx!==selected.idx),selected];
  const lineTrains=snap.trains.filter(tr=>tr.lineId===selected.lineId);
  const departures=lineTrains.flatMap(tr=>tr.departures).sort((a,b)=>a.time-b.time || a.train.localeCompare(b.train)).slice(0,5);
  return <Section id="timetable-map" title={t('tm.title')} aside={<span className="hint">{snap.clock}</span>}>
    <label className="tm-select">{t('tm.line')}
      <select className="select" value={selected.lineId} onChange={e=>{
        const first=snap.trains.find(tr=>tr.lineId===e.target.value && tr.phase!=='parked') ?? snap.trains.find(tr=>tr.lineId===e.target.value);
        if (first) selectTimetableTrain(first.idx);
      }}>
        {snap.lines.map(l=><option key={l.id} value={l.id}>{l.id} · {tx(l.name)}</option>)}
      </select>
    </label>
    <label className="tm-select">{t('tm.train')}
      <select className="select" value={selected.idx} onChange={e=>selectTimetableTrain(Number(e.target.value))}>
        {lineTrains.map(tr=><option key={tr.id} value={tr.idx}>{tr.id} · {tr.name} — {tr.phase==='parked'?t('tm.atDepot'):tx(tr.clsLabel)}</option>)}
      </select>
    </label>
    <figure className="tm-plan">
      <svg viewBox={`0 55 ${net.world.w} ${net.world.h-110}`} role="group" aria-label={t('tm.mapAria')}>
        <path className="tm-track" d={background}/>
        <path className="tm-later" d={paths.later.map((leg,i)=>legPath(leg,parked && i===0?j.offset:arrivalOffset(net,leg[0]),true)).join('')}/>
        <path className="tm-current" d={legPath(paths.current,j.offset,paths.reachesGoal)}/>
        {net.facilities.map(fac=>{
          const x=(fac.A.x+fac.B.x)/2, y=(fac.A.y+fac.B.y)/2;
          const n=j.stops.indexOf(fac.id);
          const dy=fac.A.y===fac.B.y ? (fac.label.y<y?-105:150) : -122;
          return <g key={fac.id} className={n<0?'tm-station':'tm-station served'}>
            {fac.kind==='depot' ? <rect x={x-22} y={y-22} width="44" height="44"/> : <circle cx={x} cy={y} r={n<0?22:34}/>}
            <text x={x} y={y+dy} fontSize={82}>{n<0?'':`${n+1} · `}{tx(fac.short)}</text>
          </g>;
        })}
        {trains.map(tr=>{
          const picked=tr.idx===selected.idx, {x,y,heading}=tr.journey;
          const name=`${tr.id} · ${tr.name} · ${tx(tr.phaseLabel)}`;
          return <g key={tr.id} transform={`translate(${x} ${y})`} className={`tm-train${picked?' picked':''}`} role="button"
            aria-label={name} aria-pressed={picked} tabIndex={0} onClick={()=>selectTimetableTrain(tr.idx)}
            onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectTimetableTrain(tr.idx);}}}>
            <title>{name}</title><circle r="71" fill="transparent"/>
            <g transform={`rotate(${heading*180/Math.PI})`}>
              <path className="tm-marker" fill={tr.colors.body} d="M-44 -27 H18 L48 0 18 27 H-44 Z"/>
            </g>
            {picked && <g aria-hidden="true"><rect className="tm-tag" x="-76" y="-106" width="152" height="72" rx="14"/><text className="tm-id" y="-47" fontSize={72}>{tr.id}</text></g>}
          </g>;
        })}
      </svg>
      <figcaption className="tm-key">{!parked && <span>{t('tm.untilNext')}</span>}<span className="tm-forecast">{parked?t('tm.ifCalled'):t('tm.indicative')}</span></figcaption>
    </figure>
    <div className="tm-service">
      <div className="tm-title"><strong>{selected.id} · {selected.name}</strong><Chip tone={parked?'neutral':'brass'}>{tx(selected.phaseLabel)}</Chip></div>
      <p className="hint">{tx(selected.line)}{selected.deviation && !parked?t('tm.diversion'):''}</p>
      <p>{parked?t('tm.parkedNote',{here:selected.here}):
        j.recall?t('tm.recall',{goal:selected.goal}):t('tm.nextStop',{goal:selected.goal})}
        {!parked && !snap.manualId && !snap.allStopped && selected.predArr>0 && <span className="tm-eta">{t('tm.eta',{clock:clockString(selected.predArr)})}</span>}</p>
      <ol aria-label={j.recall?t('tm.destination'):t('tm.stationsInOrder')}>{j.stops.map((id,i)=>
        <li key={`${i}-${id}`} aria-current={!parked && i===0?'step':undefined}><b aria-hidden="true">{i+1}</b>{tx(station(id).name)}</li>)}</ol>
      {!paths.complete && <p className="hint">{t('tm.incomplete')}</p>}
    </div>
    <div className="tm-departures">
      {departures.length ? <table className="policy-arrivals"><caption>{t('tm.nextDepartures',{line:selected.lineId})}</caption>
        <thead><tr><th>{t('tm.col.estimated')}</th><th>{t('tm.col.train')}</th><th>{t('tm.col.fromTo')}</th></tr></thead>
        <tbody>{departures.map(d=><tr key={`${d.train}:${d.from}:${d.time}`}><td>{clockString(d.time)}</td><td>{d.train}</td>
          <td>{tx(station(d.from).name)} → {tx(station(d.to).name)}</td></tr>)}</tbody></table> :
        <p><strong>{t('tm.departures',{line:selected.lineId})}</strong><br/>{snap.manualId || snap.allStopped?t('tm.suspended'):t('tm.noDeparture')}</p>}
      {departures.length>0 && <p className="hint">{t('tm.departuresHint')}</p>}
    </div>
  </Section>;
}
