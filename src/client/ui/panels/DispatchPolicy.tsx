import { useEffect, useState } from 'react';
import { matchPolicy, MAX_POLICY, POLICIES, policyLabel, catchUpContext, translatePolicy } from '../../../shared/sim/policy';
import { mapApi, orchestrator } from '../../app';
import { useI18n } from '../../i18n';
import { stepPresetLabel, stepPresets } from '../../stepReview';
import type { Trial } from '../../stepReview';
import { IMPACT_LABEL, isImpactLegend } from '../../../shared/sim/comparison';
import { DecisionCallDetail } from './DecisionCallDetail';
import { useStore } from '../../store';
import { Section } from '../common';
import { useOrch, useRun, useSnap } from '../hooks';
import { DECISION_KIND } from '../labels';

function Impact({trial}:{trial:Trial}) {
  const { t, tx, f } = useI18n();
  const s=trial.impact;
  if (!s) return null;
  const n=s.legend.length;
  const known=isImpactLegend(s.legend);
  const level=(i:number)=>known ? tx(IMPACT_LABEL[i]) : s.legend[i] ?? String(i);
  return <div className="impact" data-level={s.mode}>
    <span className="hint">{t('impact.forecast')}</span>
    <b>{known ? tx(IMPACT_LABEL[s.mode]) : s.label}</b>
    <div className="impact-scale" role="img" aria-label={t('impact.scaleAria',{levels:s.legend.map((_,i)=>`${level(i)} ${f.prob(s.probabilities[String(i)]??0)}`).join(', ')})}>
      {Array.from({length:n},(_,i)=><i key={i} style={{opacity:0.25+0.75*(s.probabilities[String(i)]??0)}} className={i===s.mode?'on':''}/>)}
    </div>
    {s.confidence!==null && <small className="hint">{t('impact.confidence',{p:f.prob(s.confidence)})}</small>}
  </div>;
}

export function DrivingMode() {
  const {stepMode,snap,running}=useRun();
  const {effective}=useOrch();
  const {t,tx,f,lang}=useI18n();
  const review=orchestrator.review;
  const {ticket,prompts,trials,verdict,verdictCall,busy,error}=useStore(review.store);
  const presets=ticket ? stepPresets(ticket,lang) : [];
  const name=(i:number)=>i?'B':'A';
  const label=(id:string)=>tx(ticket?.options.find(o=>o.id===id)?.label??id);
  /* Reconnu par son texte, même s’il a été envoyé avant un changement de langue. */
  const presetName=(text:string)=>(ticket ? stepPresetLabel(ticket,text,lang) : null)??t('drive.custom');
  const errorText=tx(error);
  const modes=[t('drive.auto'),t('drive.step')];
  return <Section title={t('drive.title')} id="driving-mode" aside={
    <div className="seg" role="group" aria-label={t('drive.modeAria')}>{modes.map((l,i)=>
      <button key={i} className="seg-btn" disabled={!!snap.manualId} aria-pressed={stepMode===!!i} onClick={()=>orchestrator.setStepMode(!!i)}>{l}</button>)}</div>}>
    {!ticket ? <p className="prose" role="status">{!stepMode ? t('drive.idleAuto') :
      running ? t('drive.idleRunning') : t('drive.idlePaused')}</p> :
    <div className="step-review">
      <header role="status"><span>{t('drive.paused',{clock:snap.clock})}</span><h4>{tx(ticket.title)}</h4>
        <p>{tx(DECISION_KIND[ticket.kind])} · {tx(ticket.place)}</p>
        <ul>{ticket.options.map(o=><li key={o.id}><b>{tx(o.label)}</b> — {tx(o.detail)}</li>)}</ul>
        <button className="btn btn-quiet" onClick={()=>mapApi.current?.focusTrain(ticket.contenders[0])}>{t('drive.seeOnMap')}</button>
      </header>
      {effective==='azure' && <>
        <p className="prose">{t('drive.explain')}</p>
        {([0,1] as const).map(i=><fieldset key={i}><legend>{t('drive.prompt',{id:name(i)})}</legend>
          <select aria-label={t('drive.exampleAria',{id:name(i)})} className="select" value={presets.find(p=>p.text===prompts[i])?.text??''}
            onChange={e=>review.edit(i,e.target.value)}><option value="">{t('drive.custom')}</option>{presets.map(p=><option key={p.text} value={p.text}>{p.label}</option>)}</select>
          <textarea aria-label={t('drive.promptAria',{id:name(i)})} className="policy-input" maxLength={MAX_POLICY} rows={2}
            value={prompts[i]} onChange={e=>review.edit(i,e.target.value)}/>
        </fieldset>)}
        <button className="btn" disabled={busy || prompts.some(p=>!p.trim()) || prompts[0].trim()===prompts[1].trim()} onClick={()=>void review.compare()}>
          {busy?(trials.length?t('drive.comparingVerdict'):t('drive.comparing')):trials.length?t('drive.compareAgain'):t('drive.compare')}</button>
      </>}
      {errorText && <p role="alert" className="note note-warn">{t('drive.noneApplied',{error:errorText})}</p>}
      {trials.length===2 && <div className="policy-result" aria-live="polite">
        {verdict ? <p className="verdict"><span className="hint">{t('drive.recommendation')}</span>
          <b>{t('drive.verdictLine',{id:verdict.choice,preset:presetName(trials[verdict.choice==='A'?0:1].prompt),action:label(trials[verdict.choice==='A'?0:1].choice)})}</b>
          <small>A {f.prob(verdict.probabilities.A)} · B {f.prob(verdict.probabilities.B)}</small></p> :
          busy && <p className="verdict pending"><span className="hint">{t('drive.recommendation')}</span><b>{t('drive.verdictPending')}</b></p>}
        <p><b>{trials[0].choice===trials[1].choice?t('drive.sameAction'):t('drive.differentAction')}</b>
          {trials[0].choice===trials[1].choice && <span className="hint">{t('drive.sameHint')}</span>}</p>
        {trials.map((tr,i)=>{const best=verdict?.choice===name(i);
          return <div key={i} className={best?'trial best':'trial'}>
          <strong>{t('drive.trialTitle',{id:name(i),preset:presetName(tr.prompt)})}{best && <em className="badge">{t('drive.recommended')}</em>}</strong>
          <p className="trial-action">{t('drive.proposed')} <b>{label(tr.choice)}</b></p>
          <p>{tr.votes.map(o=>`${tx(o.label)} : ${f.prob(o.probability)}`).join(' · ')}</p>
          <Impact trial={tr}/>
          <p>{tx(tr.summary)} {tx(tr.reason)}</p>
          <button className={best?'btn btn-primary':'btn'} onClick={()=>review.apply(ticket,i===0?0:1)}>{t('drive.applyTrial',{id:name(i)})}</button></div>;})}
        <DecisionCallDetail ticket={ticket} trials={trials} verdictCall={verdictCall}/>
      </div>}
      <p className="prose">{effective!=='azure' && t('drive.localMode')}{t('drive.localChoice')} <b>{label(String(ticket.localAnswer))}</b>. {tx(ticket.localWhy)}</p>
      <button className="btn" onClick={e=>{if(e.detail<=1)review.apply(ticket,'local');}}>{t('drive.applyLocal')}</button>
    </div>}
  </Section>;
}
export function DispatchPolicy() {
  const { effective, policy } = useOrch();
  const { lines } = useSnap();
  const { t, tx, lang } = useI18n();
  const [draft,setDraft] = useState(policy);
  /* Un exemple choisi suit la langue de l’interface ; un texte saisi à la main n’est jamais modifié. */
  useEffect(()=>setDraft(d=>translatePolicy(d,lang)),[lang]);
  const ready = !!draft.trim() && draft.trim().length <= MAX_POLICY;
  const catchUp = matchPolicy(draft)==='catchUp' || matchPolicy(policy)==='catchUp';
  const inForce = matchPolicy(policy)==='catchUp';
  return <Section title={t('policy.title')} id="dispatch-policy">
    <p className="prose">{t('policy.intro')}</p>
    <div className="policy-examples" aria-label={t('policy.examples')}>{Object.values(POLICIES).map(p=>
      <button key={p.label.fr} className="btn btn-quiet" aria-pressed={draft===p.text[lang]} onClick={()=>setDraft(p.text[lang])}>{p.label[lang]}</button>)}</div>
    <label htmlFor="dispatch-prompt">{t('policy.label')}</label>
    <textarea id="dispatch-prompt" className="policy-input" maxLength={MAX_POLICY} rows={3} value={draft} onChange={e=>setDraft(e.target.value)}/>
    {catchUp &&
      <p className="prose" data-policy-target><strong>{t('policy.catchUp',{state:inForce?t('policy.inForce'):t('policy.preview')})}</strong><br/>{catchUpContext(lines,lang)}
        <small className="hint">{t('policy.catchUpHint')}</small></p>}
    <div className="policy-actions"><button className="btn btn-primary" disabled={!ready || draft.trim()===policy} onClick={()=>orchestrator.setPolicy(draft)}>{t('policy.apply')}</button>
      <span className="hint" role="status">{t('policy.current',{label:policyLabel(policy,lang)})}{effective==='fallback'?t('policy.waitingAzure'):''}</span></div>
  </Section>;
}
