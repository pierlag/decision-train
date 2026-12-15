import { useState } from 'react';
import type { Answer, DecisionRequest, Question } from '../../../shared/decision/contract';
import { IMPACT_LABEL, IMPACT_QUESTIONS, VERDICT_QUESTION, isImpactLegend } from '../../../shared/sim/comparison';
import type { OpenDecision } from '../../../shared/sim/types';
import { useI18n } from '../../i18n';
import type { I18n } from '../../i18n';
import type { Trial, VerdictCall } from '../../stepReview';

interface Row { id: string; label: string; p: number | null }

function rowsOf(q: Question, a: Answer | undefined, names: Record<string,string>, { t, tx }: I18n): {rows: Row[]; pick: string | null; confidence: number | null} {
  if (!a) return {rows:[], pick:null, confidence:null};
  if (a.type === 'choice') {
    const ids = q.type === 'choice' ? Object.keys(q.criteria) : Object.keys(a.probabilities);
    return {rows:ids.map(id=>({id, label:names[id] ?? id, p:a.probabilities[id] ?? null})), pick:a.choice, confidence:a.confidence};
  }
  if (a.type === 'score') {
    const known = isImpactLegend(a.legend);
    return {rows:a.legend.map((l,i)=>({id:String(i), label:known ? tx(IMPACT_LABEL[i]) : l, p:a.probabilities[String(i)] ?? null})), pick:String(a.mode), confidence:a.confidence};
  }
  return {rows:[{id:'true', label:t('cd.true'), p:a.noul}, {id:'false', label:t('cd.false'), p:1 - a.noul}], pick:a.noul >= 0.5 ? 'true' : 'false', confidence:null};
}

function Bars({q, a, names}:{q: Question; a: Answer | undefined; names: Record<string,string>}) {
  const i18n = useI18n();
  const { t, f } = i18n;
  const {rows, pick, confidence} = rowsOf(q, a, names, i18n);
  if (!rows.length) return <p className="hint">{t('cd.noAnswer')}</p>;
  return <div className="cd-bars">
    {rows.map(r=><div key={r.id} className={r.id===pick ? 'cd-bar on' : 'cd-bar'}>
      <span className="cd-bar-label">{r.label}{r.id===pick && <em>{t('cd.picked')}</em>}</span>
      <span className="cd-bar-track" aria-hidden="true"><i style={{width:`${Math.max(0, Math.min(1, r.p ?? 0)) * 100}%`}}/></span>
      <b className="cd-bar-pct">{f.prob(r.p)}</b>
    </div>)}
    {confidence !== null && <small className="hint">{t('cd.confidence', {p:f.prob(confidence)})}</small>}
  </div>;
}

/** Instructions telles qu’envoyées, avec la consigne de l’opérateur surlignée lorsqu’elle y figure. */
function Instructions({text, mark}:{text: string; mark?: string}) {
  const at = mark ? text.indexOf(mark) : -1;
  return <pre className="cd-pre">{at < 0 ? text : <>{text.slice(0, at)}<mark>{mark}</mark>{text.slice(at + mark!.length)}</>}</pre>;
}

function QuestionBlock({name, q, a, names, mark}:{name: string; q: Question; a: Answer | undefined; names: Record<string,string>; mark?: string}) {
  const { t } = useI18n();
  const criteria = q.type === 'choice' ? Object.entries(q.criteria) : q.type === 'score' ? q.criteria.map((c,i)=>[String(i), c] as const)
    : q.criteria ? Object.entries(q.criteria) : [];
  return <section className="cd-q">
    <h6><code>{name}</code> · {t('cd.questionType', {type:q.type})}</h6>
    <div className="cd-cols">
      <div className="cd-in"><span className="cd-tag">{t('cd.input')}</span>
        <Instructions text={q.instructions} mark={mark}/>
        {criteria.length > 0 && <dl className="cd-criteria">{criteria.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      </div>
      <div className="cd-out"><span className="cd-tag">{t('cd.output')}</span><Bars q={q} a={a} names={names}/></div>
    </div>
  </section>;
}

function Call({request, answers, durationMs, names, mark, note}:{request: DecisionRequest; answers: Record<string,Answer>; durationMs: number; names: Record<string,string>; mark?: string; note: string}) {
  const { t, f } = useI18n();
  const state = JSON.stringify(request.state, null, 2);
  return <div className="cd-call">
    <p className="cd-meta"><span>{note}</span><span>{t('cd.meta', {n:Object.keys(request.questions).length, kb:f.dec(state.length / 1024, 1), ms:f.ms(durationMs)})}</span></p>
    {Object.entries(request.questions).map(([n,q])=><QuestionBlock key={n} name={n} q={q} a={answers[n]} names={names} mark={mark}/>)}
    <details className="cd-state"><summary>{t('cd.state')}</summary><pre className="cd-pre">{state}</pre></details>
    <details className="cd-state"><summary>{t('cd.raw')}</summary><pre className="cd-pre">{JSON.stringify(answers, null, 2)}</pre></details>
  </div>;
}

export function DecisionCallDetail({ticket, trials, verdictCall}:{ticket: OpenDecision; trials: Trial[]; verdictCall: VerdictCall | null}) {
  const { t, tx } = useI18n();
  const [tab, setTab] = useState<0 | 1 | 2>(0);
  const names: Record<string,string> = Object.fromEntries(ticket.options.map(o=>[o.id, tx(o.label)]));
  const tabs = [
    {label:t('drive.prompt', {id:'A'}), ready:!!trials[0]},
    {label:t('drive.prompt', {id:'B'}), ready:!!trials[1]},
    {label:t('cd.tieBreak'), ready:!!verdictCall},
  ];
  const cur = tabs[tab].ready ? tab : 0;
  const trial = cur < 2 ? trials[cur] : null;
  return <details className="call-detail">
    <summary><span>{t('cd.title')}</span><small>{t('cd.summary', {n:trials.length + (verdictCall ? 1 : 0)})}</small></summary>
    <div className="seg" role="tablist" aria-label={t('cd.tabsAria')}>{tabs.map((x,i)=>
      <button key={i} role="tab" className="seg-btn" aria-selected={cur===i} aria-pressed={cur===i} disabled={!x.ready} onClick={()=>setTab(i as 0|1|2)}>{x.label}</button>)}</div>
    {trial && <Call request={trial.built.request} answers={trial.answers} durationMs={trial.durationMs} names={names} mark={trial.prompt}
      note={t('cd.sentNote', {prompt:trial.prompt})}/>}
    {cur === 2 && verdictCall && <Call request={verdictCall.request} answers={verdictCall.answers} durationMs={verdictCall.durationMs}
      names={{...names, A:t('drive.prompt', {id:'A'}), B:t('drive.prompt', {id:'B'})}}
      note={t('cd.verdictNote', {verdict:VERDICT_QUESTION, impactA:IMPACT_QUESTIONS[0], impactB:IMPACT_QUESTIONS[1]})}/>}
  </details>;
}
