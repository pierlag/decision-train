import { useState } from 'react';
import type { Answer, Question } from '../../../shared/decision/contract';
import type { Lang } from '../../../shared/i18n';
import { orchestrator } from '../../app';
import { useI18n } from '../../i18n';
import type { AppliedSummary, Exchange } from '../../orchestrator';
import { connectionNotices } from '../../orchestrator';
import { BarList, Chip, Empty, Section, Stat } from '../common';
import type { Tone } from '../common';
import { useOrch } from '../hooks';
import { AUTH_LABEL, DECISION_KIND, ERROR_HINT, ERROR_LABEL, PROVIDER_STATE, levelAt, levelLabel } from '../labels';

type View = 'state' | 'questions' | 'raw' | 'read';

const VIEWS: { id: View; label: `tech.view.${View}` }[] = [
  { id: 'state', label: 'tech.view.state' },
  { id: 'questions', label: 'tech.view.questions' },
  { id: 'raw', label: 'tech.view.raw' },
  { id: 'read', label: 'tech.view.read' },
];

const STATUS: Record<Exchange['status'], { text: `tech.status.${Exchange['status']}`; tone: Tone }> = {
  pending: { text: 'tech.status.pending', tone: 'ice' },
  ok: { text: 'tech.status.ok', tone: 'good' },
  error: { text: 'tech.status.error', tone: 'bad' },
  stale: { text: 'tech.status.stale', tone: 'warn' },
};

const TYPE: Record<Question['type'], `tech.type.${Question['type']}`> = {
  choice: 'tech.type.choice',
  score: 'tech.type.score',
  noul: 'tech.type.noul',
};

const PREVIEW_LIMIT = 12000;

function pretty(value: unknown, fallback: string): { text: string; cut: boolean } {
  let text = '';
  try {
    text = JSON.stringify(value, null, 2) ?? '';
  } catch {
    text = fallback;
  }
  return text.length > PREVIEW_LIMIT ? { text: text.slice(0, PREVIEW_LIMIT), cut: true } : { text, cut: false };
}

function Code({ value, label }: { value: unknown; label: string }) {
  const { t } = useI18n();
  const { text, cut } = pretty(value, t('tech.notDisplayable'));
  return (
    <>
      <pre className="code" tabIndex={0} aria-label={label}>
        <code>{text}</code>
      </pre>
      {cut ? <p className="hint">{t('tech.truncated', { limit: PREVIEW_LIMIT })}</p> : null}
    </>
  );
}

/** Les consignes et critères sont affichés dans la langue dans laquelle ils ont été envoyés au modèle. */
function Questions({ qs, lang }: { qs: Record<string, Question>; lang: Lang }) {
  const { t } = useI18n();
  return (
    <ul className="qs">
      {Object.entries(qs).map(([name, q]) => (
        <li key={name} className="q">
          <div className="q-head">
            <code>{name}</code>
            <Chip tone="ice">{t(TYPE[q.type])}</Chip>
          </div>
          <p className="q-instr" lang={lang}>
            {q.instructions}
          </p>
          {q.type === 'choice' ? (
            <dl className="q-crit" lang={lang}>
              {Object.entries(q.criteria).map(([id, text]) => (
                <div key={id}>
                  <dt>{id}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {q.type === 'score' ? (
            <p className="q-levels" lang={lang}>
              {t('tech.levels', { levels: q.criteria.map((l, i) => `${i} = ${l}`).join(' · ') })}
            </p>
          ) : null}
          {q.type === 'noul' && q.criteria ? (
            <dl className="q-crit" lang={lang}>
              <div>
                <dt>true</dt>
                <dd>{q.criteria.true}</dd>
              </div>
              <div>
                <dt>false</dt>
                <dd>{q.criteria.false}</dd>
              </div>
            </dl>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Probabilities({ name, answer }: { name: string; answer: Answer }) {
  const { lang, t, f } = useI18n();
  if (answer.type === 'noul') {
    return (
      <BarList
        caption={t('tech.probTrueCaption', { name })}
        max={1}
        items={[
          {
            id: 'true',
            label: t('tech.probTrue'),
            value: answer.noul,
            text: f.prob(answer.noul),
            tone: 'azure',
            note: answer.noul >= 0.5 ? t('tech.keptTrue') : t('tech.keptFalse'),
          },
        ]}
      />
    );
  }
  const entries = Object.entries(answer.probabilities).sort((a, b) => b[1] - a[1]);
  // Pour un score, les probabilités sont indexées par niveau : « retenu » est le niveau le plus probable.
  const top = answer.type === 'choice' ? answer.choice : String(answer.mode);
  const labelOf = (id: string): string => (answer.type === 'score' ? `${id} · ${levelAt(answer.legend, Number(id), lang)}` : id);
  return (
    <BarList
      caption={t('tech.probCaption', { name })}
      max={1}
      items={entries.map(([id, p]) => ({
        id,
        label: labelOf(id),
        value: p,
        text: f.prob(p),
        tone: id === top ? 'azure' : 'ice',
        note: id === top ? t('tech.kept') : undefined,
      }))}
    />
  );
}

function Reading({ ex }: { ex: Exchange }) {
  const { lang, t, tx, f } = useI18n();
  if (!ex.answers) return <Empty title={t('tech.nothingToRead')}>{t('tech.nothingToReadText')}</Empty>;
  const applied = new Map<string, AppliedSummary>(ex.applied.map((a) => [a.name, a]));
  return (
    <ul className="reads">
      {Object.entries(ex.answers).map(([name, answer]) => {
        const a = applied.get(name);
        const kind = a ? DECISION_KIND[a.kind as keyof typeof DECISION_KIND] : undefined;
        const reason = a ? tx(a.reason) : '';
        return (
          <li key={name} className="read">
            <div className="q-head">
              <code>{name}</code>
              <Chip tone="ice">{t(TYPE[answer.type])}</Chip>
              {a?.late ? <Chip tone="warn">{t('tech.tooLate')}</Chip> : null}
              {a?.rejected ? <Chip tone="bad">{t('tech.rejectedByGuard')}</Chip> : null}
            </div>
            <Probabilities name={name} answer={answer} />
            {answer.type === 'score' ? (
              <p className="hint">
                {t('tech.scoreMean', {
                  score: f.dec(answer.score, 2),
                  max: String(Math.max(0, answer.legend.length - 1)),
                  label: levelLabel(answer, lang),
                })}
              </p>
            ) : null}
            {a ? (
              <p className="read-sum">
                <strong>{t('tech.readSummary', { kind: kind ? tx(kind) : a.kind })}</strong> {tx(a.summary)}
                {reason ? ` (${reason})` : ''}
              </p>
            ) : (
              <p className="hint">
                {ex.kind === 'comparison' ? t('tech.noteComparison') : ex.kind === 'intent' ? t('tech.noteIntent') : t('tech.noteNotApplied')}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Detail({ ex }: { ex: Exchange }) {
  const { t, tx, f } = useI18n();
  const [view, setView] = useState<View>('state');
  const st = STATUS[ex.status];
  const names = Object.keys(ex.request.questions);
  const r = ex.response;
  return (
    <section className="detail" aria-label={t('tech.exchangeAria', { id: String(ex.id) })}>
      <div className="detail-head">
        <h3 className="detail-name">{t('tech.exchangeTitle', { id: String(ex.id) })}</h3>
        <Chip tone={st.tone}>{t(st.text)}</Chip>
      </div>
      <dl className="kv">
        <div>
          <dt>{t('tech.sent')}</dt>
          <dd>{t('tech.sentAt', { clock: ex.clock, wall: ex.wallTime })}</dd>
        </div>
        <div>
          <dt>{t('tech.duration')}</dt>
          <dd>{f.ms(ex.durationMs)}</dd>
        </div>
        <div>
          <dt>{t('tech.questions')}</dt>
          <dd>{names.length}</dd>
        </div>
        {r ? (
          <>
            <div>
              <dt>{t('tech.requestId')}</dt>
              <dd>
                <code>{r.requestId ?? t('tech.notProvided')}</code>
              </dd>
            </div>
            <div>
              <dt>{t('tech.deployment')}</dt>
              <dd>
                <code>{r.deployment ?? '—'}</code> · {r.model ?? t('tech.modelUnknown')}
              </dd>
            </div>
            <div>
              <dt>{t('tech.azureEval')}</dt>
              <dd>{t('tech.attempts', { ms: f.ms(r.evaluationTimeMs), n: r.attempts })}</dd>
            </div>
          </>
        ) : null}
      </dl>
      {ex.error ? (
        <p className="note note-bad" role="alert">
          <strong>{tx(ERROR_LABEL[ex.error.kind])}</strong> {tx(ERROR_HINT[ex.error.kind])}
          {ex.error.status ? t('tech.errorCode', { status: String(ex.error.status) }) : ''}
        </p>
      ) : null}
      <div className="seg seg-wide" role="group" aria-label={t('tech.contentAria')}>
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className="seg-btn" aria-pressed={view === v.id} onClick={() => setView(v.id)}>
            {t(v.label)}
          </button>
        ))}
      </div>
      {view === 'state' ? <Code value={ex.request.state} label={t('tech.stateSent')} /> : null}
      {view === 'questions' ? <Questions qs={ex.request.questions} lang={ex.lang} /> : null}
      {view === 'raw' ? (
        r ? (
          <>
            <p className="hint">{t('tech.rawHint')}</p>
            <Code value={r.raw} label={t('tech.rawLabel')} />
          </>
        ) : (
          <Empty title={t('tech.noResponse')}>{ex.status === 'pending' ? t('tech.pending') : t('tech.noneReceived')}</Empty>
        )
      ) : null}
      {view === 'read' ? <Reading ex={ex} /> : null}
    </section>
  );
}

export function TechnicalPanel() {
  const { t, tx, f } = useI18n();
  const orch = useOrch();
  const [picked, setPicked] = useState<number | null>(null);
  const c = orch.counters;
  const p = orch.provider;
  const s = orch.serverStats;
  const list = orch.exchanges;
  const ex = list.find((e) => e.id === picked) ?? list[0];
  const ps = p ? PROVIDER_STATE[p.state] : null;
  const notice = connectionNotices(orch);
  const canProbe = Boolean(p?.configured) && !orch.probing && !orch.statusError;
  return (
    <div className="panel">
      <h2 className="sr-only">{t('tech.title')}</h2>
      <Section
        title={t('tech.conn.title')}
        id="conn"
        aside={orch.statusError ? <Chip tone="bad">{t('tech.serverDown')}</Chip> : ps ? <Chip tone={ps.tone}>{tx(ps.text)}</Chip> : <Chip>{t('tech.checking')}</Chip>}
      >
        {notice.statusError ? (
          <p className="note note-bad" role="alert">
            {t('tech.serverDownNote', { error: notice.statusError })}
          </p>
        ) : null}
        <dl className="kv">
          <div>
            <dt>{t('tech.model')}</dt>
            <dd>{t('tech.modelValue')}</dd>
          </div>
          <div>
            <dt>{t('tech.deployment')}</dt>
            <dd>{p?.deployment ? <code>{p.deployment}</code> : t('tech.notConfigured')}</dd>
          </div>
          <div>
            <dt>{t('tech.resource')}</dt>
            <dd>{p?.endpointHost ?? '—'}</dd>
          </div>
          <div>
            <dt>{t('tech.auth')}</dt>
            <dd>{p ? (AUTH_LABEL[p.auth] ? tx(AUTH_LABEL[p.auth]) : p.auth) : '—'}</dd>
          </div>
        </dl>
        {p && p.problems.length > 0 ? (
          <ul className="note-list">
            {p.problems.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : null}
        <div className="pop-actions">
          <button type="button" className="btn" disabled={!canProbe} onClick={() => void orchestrator.probe()}>
            {orch.probing ? t('tech.probing') : t('tech.probe')}
          </button>
          {!p?.configured ? <span className="hint">{t('tech.testHint')}</span> : null}
        </div>
      </Section>

      <Section title={t('tech.counters.title')} id="cpt" aside={<span className="hint">{t('tech.counters.since')}</span>}>
        <dl className="stats stats-3">
          <Stat label={t('tech.counters.sent')} value={f.int(c.sent)} />
          <Stat label={t('tech.counters.ok')} value={f.int(c.ok)} tone={c.ok > 0 ? 'good' : undefined} />
          <Stat label={t('tech.counters.failed')} value={f.int(c.failed)} tone={c.failed > 0 ? 'bad' : undefined} />
          <Stat label={t('tech.counters.stale')} value={f.int(c.stale)} hint={t('tech.counters.staleHint')} />
          <Stat label={t('tech.counters.late')} value={f.int(c.late)} hint={t('tech.counters.lateHint')} />
          <Stat label={t('tech.counters.rejected')} value={f.int(c.rejected)} hint={t('tech.counters.rejectedHint')} />
          <Stat label={t('tech.counters.avg')} value={f.ms(c.avgLatencyMs)} />
          <Stat label={t('tech.counters.last')} value={f.ms(c.lastLatencyMs)} />
          <Stat label={t('tech.counters.server')} value={s ? `${f.int(s.ok)} / ${f.int(s.requests)}` : '—'} hint={t('tech.counters.serverHint')} />
        </dl>
        {notice.serverError ? (
          <p className="note note-warn">
            {t('tech.lastError', { label: ERROR_LABEL[notice.serverError.kind], hint: ERROR_HINT[notice.serverError.kind] })}
          </p>
        ) : null}
        <button
          type="button"
          className="btn btn-quiet"
          disabled={!notice.serverError && !notice.statusError && notice.probe?.status !== 'error'}
          onClick={() => orchestrator.dismissConnectionErrors()}
        >
          {t('tech.clearErrors')}
        </button>
      </Section>

      <Section title={t('tech.exch.title')} id="exch" aside={<span className="hint">{t('tech.exch.kept', { n: list.length })}</span>}>
        {list.length === 0 ? (
          <Empty title={t('tech.exch.empty')}>{orch.effective === 'azure' ? t('tech.exch.emptyAzure') : t('tech.exch.emptyLocal')}</Empty>
        ) : (
          <ul className="exchs">
            {list.map((e) => {
              const st = STATUS[e.status];
              return (
                <li key={e.id}>
                  <button type="button" className="exch" aria-pressed={ex?.id === e.id} onClick={() => setPicked(e.id)}>
                    <span className="exch-id">{t('tech.exch.no', { id: String(e.id) })}</span>
                    <span className="exch-kind">
                      {e.kind === 'comparison'
                        ? t('tech.exch.comparison')
                        : e.kind === 'probe'
                          ? t('tech.exch.probe')
                          : e.kind === 'intent'
                            ? t('tech.exch.intent')
                            : t('tech.exch.questions', { n: Object.keys(e.request.questions).length })}
                    </span>
                    <span className="exch-time">{e.clock}</span>
                    <Chip tone={st.tone}>{t(st.text)}</Chip>
                    <span className="exch-ms">{f.ms(e.durationMs)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {ex ? <Detail key={ex.id} ex={ex} /> : null}
    </div>
  );
}
