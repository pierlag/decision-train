import type { DecisionKind, DecisionRecord, OpenDecision } from '../../../shared/sim/types';
import { clockString } from '../../../shared/sim/clock';
import { describeProvider } from '../../orchestrator';
import { useI18n } from '../../i18n';
import { BarList, Chip, Empty, Meter, Section, Stat } from '../common';
import type { Tone } from '../common';
import { useOrch, useRun } from '../hooks';
import { DECISION_KIND, SOURCE_LABEL, SOURCE_TONE } from '../labels';
import { policyLabel } from '../../../shared/sim/policy';
import { DispatchPolicy, DrivingMode } from './DispatchPolicy';

function answerLabel(t: ReturnType<typeof useI18n>['t'], kind: DecisionKind, value: string | boolean | null): string {
  if (value === null) return '—';
  if (kind === 'hold') return value ? t('dp.ans.hold.true') : t('dp.ans.hold.false');
  if (kind === 'release') return value ? t('dp.ans.release.true') : t('dp.ans.release.false');
  return t('dp.ans.priority', { id: String(value) });
}

function Open({ d, now, manual, step }: { d: OpenDecision; now: number; manual: boolean; step:boolean }) {
  const { t, tx, f } = useI18n();
  const local = d.options.find((o) => o.id === String(d.localAnswer));
  const state = manual ? t('dp.state.manual') : step ? t('dp.state.step') : d.sent ? t('dp.state.sent') : t('dp.state.notSent');
  return (
    <li className="dec">
      <div className="dec-head">
        <Chip tone="ice">{tx(DECISION_KIND[d.kind])}</Chip>
        <strong className="dec-title">{tx(d.title)}</strong>
        {manual || step ? <Chip tone="brass">{t('dp.clockSuspended')}</Chip> : <span className="dec-count" title={t('dp.timeLeft')}>
          {f.dur(Math.max(0, d.deadline - now))}
        </span>}
      </div>
      <p className="dec-meta">
        {tx(d.place)} · {state}
      </p>
      <ul className="dec-options">
        {d.options.map((o) => (
          <li key={o.id}>
            <strong>{tx(o.label)}</strong>
            <span>{tx(o.detail)}</span>
          </li>
        ))}
      </ul>
      {!manual && !step && <p className="dec-local">
        <span className="dec-local-k">{t('dp.fallbackAnswer')}</span>
        <span>{t('dp.fallbackLine', { label: local ? tx(local.label) : String(d.localAnswer), why: tx(d.localWhy) })}</span>
      </p>}
    </li>
  );
}

function Past({ r }: { r: DecisionRecord }) {
  const { t, tx, f, lang } = useI18n();
  const reason = tx(r.reason);
  return (
    <li className={`past${r.rejected ? ' is-rejected' : ''}`}>
      <div className="past-head">
        <Chip tone={SOURCE_TONE[r.source]}>{tx(SOURCE_LABEL[r.source])}</Chip>
        <span className="past-kind">{tx(DECISION_KIND[r.kind])}</span>
        <span className="past-time">{clockString(r.t)}</span>
      </div>
      <p className="past-text">{tx(r.summary)}</p>
      <p className="past-place">{tx(r.place)}</p>
      {r.stepApproval && <p className="hint">{r.stepApproval==='local' ? t('dp.stepConfirmedLocal') : t('dp.stepConfirmedTrial', { id: r.stepApproval })}</p>}
      {r.modelVote ? <div className="history-vote">
        <BarList caption={t('dp.voteCaption')} max={1} items={r.modelVote.options.map(o=>({
          id:o.id,label:tx(o.label),value:o.probability??0,text:f.prob(o.probability),tone:o.id===r.modelVote?.choice?'azure':'ice',note:o.id===r.modelVote?.choice?t('dp.voteChoice'):undefined,
        }))}/>
        <details><summary>{t('dp.voteInstruction', { label: policyLabel(r.modelVote.policy, lang) })}</summary><p className="prose">{r.modelVote.policy}</p></details>
      </div> : <p className="hint">{t('dp.noVote')}</p>}
      {r.rejected ? (
        <p className="note note-warn">
          {r.proposed !== null ? t('dp.received', { answer: answerLabel(t, r.kind, r.proposed) }) : ''}{t('dp.applied', { answer: answerLabel(t, r.kind, r.applied) })}
          {reason ? ` ${reason}.` : ''}
        </p>
      ) : r.source === 'timeout' ? (
        <p className="note">{t('dp.timedOut')}</p>
      ) : null}
    </li>
  );
}

export function DecisionsPanel() {
  const {snap,stepMode} = useRun();
  const orch = useOrch();
  const i18n = useI18n();
  const { t, f } = i18n;
  const view = describeProvider(orch, i18n);
  const tone: Tone = view.tone === 'azure' ? 'azure' : view.tone === 'fallback' ? 'fallback' : 'neutral';
  const by = snap.kpi.bySource;
  const total = by.azure + by.local + by.timeout + by.human;
  const history = [...snap.decisions].reverse().slice(0, 40);
  const pressureLevel = snap.pressure < 0.5 ? t('dp.pressure.low') : snap.pressure < 1.25 ? t('dp.pressure.medium') : t('dp.pressure.high');
  return (
    <div className="panel">
      <h2 className="sr-only">{t('dp.title')}</h2>
      <DrivingMode/><DispatchPolicy/>
      <Section title={t('dp.who.title')} id="who">
        <p className="who">
          <Chip tone={tone}>{view.label}</Chip>
          <span>{view.detail}</span>
        </p>
        <p className="prose">{t('dp.who.intro')}</p>
        <BarList
          caption={t('dp.bySource')}
          max={Math.max(1, total)}
          items={[
            { id: 'azure', label: t('dp.src.azure'), value: by.azure, text: f.int(by.azure), tone: 'azure' },
            { id: 'local', label: t('dp.src.local'), value: by.local, text: f.int(by.local), tone: 'brass' },
            { id: 'timeout', label: t('dp.src.timeout'), value: by.timeout, text: f.int(by.timeout), tone: 'warn' },
            { id: 'human', label: t('dp.src.human'), value: by.human, text: f.int(by.human), tone: 'good' },
          ]}
        />
        <dl className="stats stats-3">
          <Stat label={t('dp.rejected')} value={f.int(snap.kpi.rejections)} hint={t('dp.rejectedHint')} />
          <Stat label={t('dp.connections')} value={`${snap.kpi.holdKept} / ${snap.kpi.holdKept + snap.kpi.holdMissed}`} hint={t('dp.connectionsHint')} />
          <Stat label={t('dp.releases')} value={f.int(snap.kpi.releases)} />
        </dl>
      </Section>

      <Section title={t('dp.pending.title')} id="open" aside={<span className="hint">{t('dp.inProgress', { n: snap.openDecisions.length })}</span>}>
        {snap.openDecisions.length === 0 ? (
          <Empty title={t('dp.pending.empty')}>{t('dp.pending.emptyText')}</Empty>
        ) : (
          <ul className="decs">
            {snap.openDecisions.map((d) => (
              <Open key={d.id} d={d} now={snap.t} manual={d.id === snap.manualId} step={stepMode} />
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('dp.pressure.title')} id="pression" aside={<Chip tone={snap.pressureSource === 'azure' ? 'azure' : 'brass'}>{snap.pressureSource === 'azure' ? t('dp.pressure.azure') : t('dp.pressure.local')}</Chip>}>
        <div className="pressure">
          <Meter value={snap.pressure} max={2} label={t('dp.pressure.meter')} tone={snap.pressure >= 1.25 ? 'bad' : snap.pressure >= 0.5 ? 'brass' : 'good'} />
          <span>{t('dp.pressure.value', { value: f.dec(snap.pressure, 1), level: pressureLevel })}</span>
        </div>
        <p className="prose prose-quiet">{t('dp.pressure.intro')}</p>
      </Section>

      <Section title={t('dp.history.title')} id="hist" aside={<span className="hint">{t('dp.history.count', { n: history.length })}</span>}>
        <p className="prose prose-quiet">{t('dp.history.intro')}</p>
        {history.length === 0 ? (
          <Empty title={t('dp.history.empty')}>{t('dp.history.emptyText')}</Empty>
        ) : (
          <ul className="pasts">
            {history.map((r) => (
              <Past key={r.id} r={r} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
