import { useState } from 'react';
import { lt } from '../../../shared/i18n';
import type { LText } from '../../../shared/i18n';
import { clockString } from '../../../shared/sim/clock';
import type { CrossingRow } from '../../../shared/sim/types';
import { PAX_SCALE, SURGE_FACTOR } from '../../../shared/sim/stations';
import { delayBalance, LINE_ARRIVAL_LIMIT } from '../../../shared/sim/lines';
import { useI18n } from '../../i18n';
import { LineChart, LineHistoryChart } from '../charts';
import { BarList, Chip, Section, Stat } from '../common';
import type { Tone } from '../common';
import { useSnap } from '../hooks';

const CROSSING: Record<CrossingRow['state'], { text: LText; tone: Tone }> = {
  open: { text: lt('Ouvert', 'Open'), tone: 'good' },
  closing: { text: lt('Se ferme', 'Closing'), tone: 'warn' },
  closed: { text: lt('Fermé', 'Closed'), tone: 'warn' },
  opening: { text: lt('Se rouvre', 'Reopening'), tone: 'good' },
  failed: { text: lt('En panne : garde-barrière', 'Out of order: keeper on duty'), tone: 'bad' },
};

export function NetworkPanel() {
  const snap = useSnap();
  const { t, tx, f } = useI18n();
  const k = snap.kpi;
  const series = snap.series;
  // Avant la première arrivée il n’y a rien à mesurer : on n’affiche ni 100 % ni 0 s par défaut.
  const noArrivals = k.arrivals === 0;
  const measured = series.filter((p) => p.arrivals > 0);
  const maxWait = Math.max(40, ...snap.stations.map((s) => s.waiting));
  const clean = k.violations === 0 && k.deadlocks === 0 && k.nearMisses === 0;
  const balance = delayBalance(snap.lines);
  const [lineId, setLineId] = useState(snap.lines[0].id);
  const [allArrivals, setAllArrivals] = useState(false);
  const arrivals = snap.lineArrivals[lineId] ?? [];
  const latest = arrivals.at(-1);
  const newestFirst = arrivals.slice(allArrivals ? 0 : -5).reverse();
  function selectHistoryLine(id: string) {
    if (id !== lineId) { setLineId(id); setAllArrivals(false); }
  }
  return (
    <div className="panel">
      <h2 className="sr-only">{t('np.title')}</h2>
      <Section title={t('np.hist.title')} id="historique-retards">
        <label className="tm-select">{t('np.hist.select')}
          <select className="select" value={lineId} onChange={e=>selectHistoryLine(e.target.value)}>
            {snap.lines.map(l=><option key={l.id} value={l.id}>{l.id} · {tx(l.name)}</option>)}
          </select>
        </label>
        <LineHistoryChart lines={snap.lines} history={snap.lineArrivals} selected={lineId} onSelect={selectHistoryLine} now={snap.t} />
        {latest ? <>
          <table className="policy-arrivals"><caption>{t('np.hist.caption', { line: lineId })}</caption>
            <thead><tr><th>{t('np.hist.time')}</th><th>{t('np.hist.trainStation')}</th><th>{t('np.hist.delay')}</th></tr></thead>
            <tbody>{newestFirst.map(a=><tr key={`${a.t}-${a.train}`}><td>{clockString(a.t)}</td>
              <td>{a.train} · {tx(a.station)}</td><td>{f.dur(a.delay)}</td></tr>)}</tbody>
          </table>
          {arrivals.length>5 && <button className="btn btn-quiet" aria-expanded={allArrivals} onClick={()=>setAllArrivals(!allArrivals)}>
            {allArrivals ? t('np.hist.less') : t('np.hist.more', { n: arrivals.length })}</button>}
          <p className="hint">{t('np.hist.hint', { limit: LINE_ARRIVAL_LIMIT })}</p>
        </> : <p className="prose">{t('np.hist.none', { line: lineId })}</p>}
      </Section>
      <Section title={t('np.ov.title')} id="ov">
        <dl className="stats">
          <Stat
            label={t('np.ov.punctuality')}
            value={noArrivals ? '—' : f.pct(snap.punctuality)}
            hint={noArrivals ? t('np.ov.firstArrival') : t('np.ov.punctualityHint')}
            tone={noArrivals ? undefined : snap.punctuality >= 85 ? 'good' : snap.punctuality >= 60 ? 'warn' : 'bad'}
          />
          <Stat label={t('np.ov.meanDelay')} value={noArrivals ? '—' : f.dur(snap.meanDelay)} hint={noArrivals ? t('np.ov.firstArrival') : t('np.ov.last40')} />
          <Stat label={t('np.ov.waiting')} value={f.int(snap.waitingTotal)} hint={t('np.ov.waitingHint')} />
          <Stat label={t('np.ov.active')} value={`${snap.activeTrains} / ${snap.trains.length}`} hint={t('np.ov.activeHint')} />
          <Stat label={t('np.ov.arrivals')} value={f.int(k.arrivals)} hint={t('np.ov.arrivalsHint', { n: f.int(k.paxCarried) })} />
          <Stat label={t('np.ov.gifts')} value={f.int(k.gifts)} hint={t('np.ov.giftsHint')} />
        </dl>
      </Section>

      <Section title={t('np.lines.title')} id="line-delays" aside={<span className="hint">{t('np.lines.since')}</span>}>
        <table className="policy-arrivals"><caption className="sr-only">{t('np.lines.caption')}</caption>
          <thead><tr><th>{t('np.lines.line')}</th><th>{t('np.lines.arrivals')}</th><th>{t('np.ov.meanDelay')}</th></tr></thead>
          <tbody>{snap.lines.map(l=><tr key={l.id}><th scope="row">{l.id}<small>{tx(l.name)}</small></th><td>{f.int(l.arrivals)}</td>
            <td>{l.mean===null?'—':f.dur(l.mean)}{balance.targets.some(x=>x.id===l.id) && <small className="late">{t('np.lines.highest')}</small>}</td></tr>)}</tbody>
        </table>
        <p className="hint">{t('np.lines.hint', { mean: balance.mean===null ? t('np.lines.noArrival') : f.dur(balance.mean) })}</p>
      </Section>

      <Section title={t('np.evo.title')} id="evo" aside={<span className="hint">{t('np.evo.last')}</span>}>
        <figure className="fig">
          <figcaption>
            <span>{t('np.ov.punctuality')}</span>
            <strong>{noArrivals ? '—' : f.pct(snap.punctuality)}</strong>
          </figcaption>
          <LineChart
            points={measured.map((p) => ({ t: p.t, v: p.punctuality }))}
            color="#7fd6a4"
            min={0}
            max={100}
            format={(v) => f.pct(v)}
            label={t('np.ov.punctuality')}
            emptyText={t('np.evo.empty')}
          />
        </figure>
        <figure className="fig">
          <figcaption>
            <span>{t('np.ov.meanDelay')}</span>
            <strong>{noArrivals ? '—' : f.dur(snap.meanDelay)}</strong>
          </figcaption>
          <LineChart
            points={measured.map((p) => ({ t: p.t, v: p.meanDelay }))}
            color="#e8b94a"
            floor={10}
            format={(v) => `${Math.round(v)} s`}
            label={t('np.ov.meanDelay')}
            emptyText={t('np.evo.empty')}
          />
        </figure>
        <figure className="fig">
          <figcaption>
            <span>{t('np.ov.waiting')}</span>
            <strong>{f.int(snap.waitingTotal)}</strong>
          </figcaption>
          <LineChart points={series.map((p) => ({ t: p.t, v: p.waiting }))} color="#8cc8ff" floor={10} format={(v) => `${Math.round(v)}`} label={t('np.ov.waiting')} />
        </figure>
      </Section>

      <Section title={t('np.stations.title')} id="gares">
        <BarList
          caption={t('np.stations.caption')}
          max={maxWait}
          items={snap.stations.map((s) => ({
            id: s.id,
            label: tx(s.name),
            value: s.waiting,
            text: f.int(s.waiting),
            tone: s.surge ? 'bad' : 'ice',
            note: `${Math.round(s.rate * PAX_SCALE * (s.surge ? SURGE_FACTOR : 1) * 60)}/min`,
          }))}
        />
      </Section>

      <Section title={t('np.crossings.title')} id="pn">
        <ul className="rows">
          {snap.crossings.map((c) => (
            <li key={c.id} className="row">
              <span className="row-main">{tx(c.name)}</span>
              <Chip tone={CROSSING[c.state].tone}>{tx(CROSSING[c.state].text)}</Chip>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t('np.guard.title')} id="gf" aside={<Chip tone={clean ? 'good' : 'bad'}>{clean ? t('np.guard.clean') : t('np.guard.review')}</Chip>}>
        <dl className="stats stats-3">
          <Stat label={t('np.guard.nearMisses')} value={f.int(k.nearMisses)} />
          <Stat label={t('np.guard.violations')} value={f.int(k.violations)} tone={k.violations ? 'bad' : undefined} />
          <Stat label={t('np.guard.deadlocks')} value={f.int(k.deadlocks)} tone={k.deadlocks ? 'bad' : undefined} />
          <Stat label={t('dp.rejected')} value={f.int(k.rejections)} hint={t('np.guard.rejectedHint')} />
          <Stat label={t('np.guard.stale')} value={f.int(k.staleDecisions)} hint={t('np.guard.staleHint')} />
          <Stat label={t('np.guard.maxWait')} value={f.dur(k.maxWait)} hint={t('np.guard.maxWaitHint')} />
        </dl>
        <p className="prose">{t('np.guard.intro')}</p>
      </Section>

      <details className="legend">
        <summary>{t('np.legend.title')}</summary>
        <ul className="legend-list">
          <li>{t('np.legend.switch')}</li>
          <li>{t('np.legend.barriers')}</li>
          <li>{t('np.legend.barricade')}</li>
          <li>{t('np.legend.label')}</li>
          <li>{t('np.legend.pax')}</li>
        </ul>
      </details>
    </div>
  );
}
