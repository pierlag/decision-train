import { useEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../shared/i18n';
import type { Msg, Txt } from '../../shared/i18n';
import { grantManual } from '../../shared/sim/decisions';
import { checkedOrder, intentRequest, isOrder, literalOrder, presets, previewOrder, rearm, SAMPLE_SECONDS, stopNetwork } from '../../shared/sim/human';
import type { Order, Replay } from '../../shared/sim/human';
import type { OpenDecision } from '../../shared/sim/types';
import { NODE_KEY } from '../../shared/sim/planning';
import { orchestrator, runner, toast, ui } from '../app';
import { useI18n } from '../i18n';
import { pathOf, simplify } from '../map/geom';
import { Chip } from './common';
import { useRun } from './hooks';
import '../styles/desk.css';

const sim=runner.sim;
const tracks=sim.net.edges.map(e=>pathOf(simplify(e.poly.pts,1)));
const closeDesk=()=>ui.patch({desk:false});
/** Textes conservés sous forme de messages : ils sont rendus dans la langue courante, y compris après un changement de langue. */
type Verdict={text:string; order:Order; source:Msg; model:Txt; replay:Replay};

/** Libellé de l’interprétation du modèle (« F-Hotte-1 en premier », « arrêt général »…). */
function orderLabel(order:Order, d:OpenDecision):Msg {
  if (order==='first') return m('deskui.label.first',{id:d.options[0].id});
  if (order==='second') return m('deskui.label.second',{id:d.options[1].id});
  return m(`deskui.label.${order}`);
}

function Playback({d, replay, order}:{d:OpenDecision;replay:Replay;order:Order}) {
  const {t,tx,f}=useI18n();
  const [i,setI]=useState(0), [play,setPlay]=useState(false), [focus,setFocus]=useState(0);
  const max=replay.frames.length-1, n=Math.min(i,max), slice=replay.frames[n];
  useEffect(()=>{
    if (!play) return;
    const timer=window.setInterval(()=>setI(v=>Math.min(v+1,max)),150);
    return ()=>window.clearInterval(timer);
  },[play,max]);
  useEffect(()=>{if(i>=max) setPlay(false);},[i,max]);
  const camera=useMemo(()=>{
    const pts=replay.frames.flatMap(frame=>frame.flatMap(tr=>tr.cars));
    const xs=pts.map(p=>p.x), ys=pts.map(p=>p.y);
    const x=Math.min(...xs)-85,y=Math.min(...ys)-85,w=Math.max(360,Math.max(...xs)-x+85),h=Math.max(200,Math.max(...ys)-y+85);
    return {box:`${x} ${y} ${w} ${h}`, unit:Math.max(w/550,h/240)};
  },[replay]);
  const key=Number(d.facts.resource), node=key>=NODE_KEY?sim.net.nodes[key-NODE_KEY]:null;
  const selected=d.options[focus], tr=slice[focus];
  const riskFor=(j:number)=> {
    const peer=d.options[1-j].id;
    if(replay.contact!==null) return t('deskui.risk.contact',{peer,s:f.num(replay.contact)});
    if(!replay.allowed) return t('deskui.risk.none',{id:d.options[j].id});
    if(order==='stop') return t('deskui.risk.stop');
    return (order==='first'?0:1)===j ? t('deskui.risk.first',{peer}) : t('deskui.risk.second',{peer});
  };
  return <section className="desk-play" aria-label={t('deskui.play.aria')}>
    <header><strong>{t('deskui.play.title')}</strong><span>{t('deskui.play.clock',{s:f.num(n*SAMPLE_SECONDS)})}</span></header>
    <svg viewBox={camera.box} role="group" aria-label={t('deskui.play.svg')}>
      <g fill="none" stroke="#426273" strokeWidth="7">{tracks.map((path,j)=><path key={j} d={path}/>)}</g>
      {node ? <circle cx={node.x} cy={node.y} r="23" fill="none" stroke="#e8b94a" strokeWidth="5"/> : <path d={tracks[key]} stroke="#e8b94a" strokeWidth="10" fill="none" opacity=".8"/>}
      {slice.map((g,j)=>{
        const head=g.cars[0], k=camera.unit, label=`${tx(d.options[j].label)} · ${riskFor(j)}`;
        return <g key={j} tabIndex={0} role="button" aria-label={label} onFocus={()=>setFocus(j)} onMouseEnter={()=>setFocus(j)} onClick={()=>setFocus(j)} onKeyDown={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();setFocus(j);}}}>
          <title>{label}</title>
          {g.cars.map((p,c)=><rect key={c} transform={`translate(${p.x} ${p.y}) rotate(${p.a*180/Math.PI})`} x={-p.len/2} y="-8" width={p.len} height="16" rx="4" fill={j?'#89caff':'#f0be55'} stroke="#101c27" strokeWidth="2"/>)}
          <g transform={`translate(${head.x} ${head.y+(j?25:-26)*k}) scale(${k})`}><rect x="-18" y="-10" width="36" height="20" rx="5" fill="#10222d" stroke={j?'#89caff':'#f0be55'}/><text textAnchor="middle" y="5" fill="white" fontSize="14">{d.options[j].id}</text></g>
        </g>;})}
    </svg>
    <div className="desk-transport">
      <button className="btn" disabled={!max} onClick={()=>{if(n===max)setI(0);setPlay(!play);}}>{play?t('deskui.play.pause'):n===max?t('deskui.play.again'):t('deskui.play.start')}</button>
      <input type="range" min="0" max={max} value={n} aria-label={t('deskui.play.range')} disabled={!max} onChange={e=>{setPlay(false);setI(Number(e.target.value));}}/>
    </div>
    {replay.contact!==null && n===max && <p className="desk-impact">{t('deskui.play.impact',{a:d.options[0].id,b:d.options[1].id,s:f.num(replay.contact)})}</p>}
    <div className="desk-tooltip">
      <strong>{tx(selected.label)}</strong> {t('deskui.play.tooltip',{goal:sim.facName(String(selected.facts.goal)),delay:f.int(tr.delay)})}<br/>
      {riskFor(focus)}. {tx(tr.wait) || (tr.speed>0?t('deskui.play.moving'):t('deskui.play.standing'))}
      <span> {t('deskui.play.hint')}</span>
    </div>
  </section>;
}

function Ticket({d}:{d:OpenDecision}) {
  const {lang,t,tx,f}=useI18n();
  const [text,setText]=useState(''), [busy,setBusy]=useState(false), [verdict,setVerdict]=useState<Verdict|null>(null);
  const [history,setHistory]=useState<Msg[]>([]), [error,setError]=useState<Txt>('');
  const seq=useRef(0), ctl=useRef<AbortController|null>(null);
  useEffect(()=>()=>{seq.current++;ctl.current?.abort();},[]);
  function invalidate() {
    seq.current++; ctl.current?.abort();setVerdict(null);setBusy(false);setError('');
  }
  function edit(value:string) { invalidate();setText(value); }
  async function analyse() {
    if (!text.trim() || busy || sim.allStopped) return;
    invalidate();
    const rev=seq.current, literal=literalOrder(text,d), controller=new AbortController();
    ctl.current=controller; setBusy(true);
    const clock=window.setTimeout(()=>controller.abort(),9000);
    let order:Order=literal??'unclear', source:Msg=m('deskui.source.literal'), model:Txt='';
    try {
      if(orchestrator.store.get().effective==='azure') {
        const out=await orchestrator.inspectPolicyOrOrder(intentRequest(text,d,lang),controller.signal,d.id,lang);
        if(out.ok) {
          const a=out.answers.intent;
          if(a?.type==='choice' && isOrder(a.choice)) {
            const p=a.probabilities[a.choice]??a.confidence;
            const label=orderLabel(a.choice,d);
            const reading:Msg=p==null?m('deskui.model.readPlain',{label}):m('deskui.model.read',{label,share:p>0.99 && p<1?m('deskui.model.over99'):m('deskui.model.share',{p:Math.round(p*100)})});
            source=m('deskui.source.azure');
            const checked=checkedOrder(literal,a.choice,p);
            order=checked.order;
            model=checked.note?m('deskui.model.withNote',{reading,note:checked.note}):reading;
          } else {order='unclear';source=m('deskui.source.unusable');}
        } else {source=m('deskui.source.fallback');model=m('deskui.model.azureError',{message:out.error.message});}
      } else model=m('deskui.model.noCall');
      if(seq.current!==rev || sim.manualId!==d.id || sim.allStopped) return;
      const replay=previewOrder(sim,d,order);
      setVerdict({text,order,source,model,replay});
      setHistory(h=>[m('deskui.history.line',{verdict:m(replay.allowed?'deskui.history.admitted':'deskui.history.refused'),text,reason:replay.reason}),...h].slice(0,5));
    } finally {window.clearTimeout(clock);if(seq.current===rev)setBusy(false);}
  }
  function halt() {
    invalidate();
    if(stopNetwork(sim,d)){runner.publish(); toast(m('deskui.toast.stopped'),'warn');}
  }
  function apply() {
    if(!verdict?.replay.allowed || verdict.text!==text || sim.manualId!==d.id) return;
    if(verdict.order==='stop') {halt();return;}
    if(verdict.order!=='first' && verdict.order!=='second') return;
    const msg=grantManual(sim,d,d.options[verdict.order==='first'?0:1].id);
    if(msg){setError(msg);setVerdict(null);return;}
    runner.publish();closeDesk();toast(m('deskui.toast.applied'));
  }
  const data=presets(d,lang);
  return <>
    <div className="desk-case"><Chip tone={sim.allStopped?'bad':'brass'}>{sim.allStopped?t('deskui.chip.stopped'):t('deskui.chip.suspended')}</Chip><h3>{tx(d.place)}</h3>
      <p>{t('deskui.case.text')}</p>
      <div className="desk-trains">{d.options.map((o,i)=><div key={o.id}><b>{t('deskui.case.slot',{slot:i?'B':'A',label:o.label})}</b><span>{t('deskui.case.detail',{goal:sim.facName(String(o.facts.goal)),late:f.int(Number(o.facts.lateSec)||0)})}</span><small>{tx(o.detail)}</small></div>)}</div>
    </div>
    {sim.allStopped ? <div role="status" className="desk-halt"><h3>{t('deskui.halt.title')}</h3><p>{t('deskui.halt.text')}</p>
      <button className="btn" onClick={()=>{invalidate();if(rearm(sim,d))runner.publish();}}>{t('deskui.halt.rearm')}</button></div>
    : <><label htmlFor="human-order"><strong>{t('deskui.order.label')}</strong></label>
      <textarea id="human-order" value={text} maxLength={420} placeholder={t('deskui.order.placeholder',{id:d.options[0].id})} onChange={e=>edit(e.target.value)}/>
      <div className="desk-presets" aria-label={t('deskui.order.examples')}>{data.map(p=><button type="button" key={p.order} className="btn btn-quiet" title={p.text} onClick={()=>edit(p.text)}>{t(`deskui.preset.${p.order}`)}</button>)}</div>
      <div className="desk-actions"><button className="btn btn-primary" disabled={busy || !text.trim()} onClick={()=>void analyse()}>{busy?t('deskui.analysing'):t('deskui.analyse')}</button><button className="btn desk-stop" onClick={halt}>{t('deskui.stopAll')}</button></div>
      {error && <p role="alert">{tx(error)}</p>}
      {verdict && <section className="desk-verdict" aria-label={t('deskui.verdict.aria')}>
        <Chip tone={verdict.replay.allowed?'good':'bad'}>{verdict.replay.allowed?t('deskui.verdict.ok'):t('deskui.verdict.refused')}</Chip>
        <p><b>{t('deskui.verdict.reading',{source:verdict.source})}</b> {tx(verdict.model)}</p>
        <p><b>{t('deskui.verdict.explanation')}</b> {tx(verdict.replay.reason)}</p>
        <Playback key={`${verdict.text}/${verdict.order}`} d={d} replay={verdict.replay} order={verdict.order}/>
        <div className="desk-actions"><button className="btn btn-primary" disabled={!verdict.replay.allowed} onClick={apply}>{t('deskui.apply')}</button>
          <button className="btn" onClick={()=>{edit('');document.getElementById('human-order')?.focus();}}>{t('deskui.retry')}</button></div>
      </section>}
      {sim.signalLost ? <p role="alert" className="desk-halt">{t('deskui.lost.text')}</p> :
        <button className="btn btn-quiet" onClick={()=>{invalidate();sim.signalLost=true;sim.log('incident',m('log.signalLost',{place:d.place}));runner.publish();}}>{t('deskui.lost.button')}</button>}
    </>}
    {history.length>0 && <details><summary>{t('deskui.history.title',{n:history.length})}</summary><ol>{history.map((line,i)=><li key={i}>{tx(line)}</li>)}</ol></details>}
  </>;
}

export function HumanDesk() {
  const {t}=useI18n();
  const ref=useRef<HTMLDialogElement>(null), run=useRun();
  const d=sim.openDecisions.find(x=>x.id===sim.manualId);
  useEffect(()=>{const dialog=ref.current;dialog?.showModal();return ()=>dialog?.close();},[]);
  return <dialog ref={ref} className="human-desk" aria-labelledby="desk-title" onCancel={e=>{e.preventDefault();closeDesk();}}>
    <div className="desk-head"><div><h2 id="desk-title">{t('deskui.title')}</h2><span>{t('deskui.clock',{clock:run.snap.clock})}</span></div><button className="btn btn-quiet" onClick={closeDesk} aria-label={t('deskui.closeAria')}>{t('deskui.close')}</button></div>
    <div className="desk-body">{d?<Ticket d={d} key={`${run.generation}/${d.id}`}/>:
      <><h3>{t('deskui.idle.title')}</h3><p>{t('deskui.idle.text')}</p>
        {run.stepMode && <p>{t('deskui.idle.stepMode')}</p>}
        <button className="btn btn-primary" disabled={run.stepMode} onClick={()=>{if(!runner.stageOutage())toast(m('deskui.idle.noDouble'),'warn');}}>{t('deskui.idle.start')}</button></>}
    </div>
  </dialog>;
}
