import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { lt } from '../../../shared/i18n';
import type { LText } from '../../../shared/i18n';
import { clockString } from '../../../shared/sim/clock';
import type { EventKind, IncidentKind, SimEvent } from '../../../shared/sim/types';
import { DELAY_MINUTES } from '../../../shared/sim/incidents';
import { cancelImposedDelays, focusTrain, openDesk, restoreAll, runner, triggerIncident } from '../../app';
import { useI18n } from '../../i18n';
import { Chip, Empty, Section } from '../common';
import { Barricade, Bolt, Crossbuck, Crowd, Restore, Snow } from '../glyphs';
import { useSnap, useUi } from '../hooks';
import { EVENT_LABEL, EVENT_TONE, INCIDENT_LABEL } from '../labels';

interface Opt {
  value: string;
  label: string;
}

interface Launcher {
  kind: Exclude<IncidentKind, 'delay'>;
  icon: ReactNode;
  title: LText;
  text: LText;
  pick?: LText;
}

const LAUNCHERS: Launcher[] = [
  { kind: 'snow', icon: <Snow />, title: lt('Chute de neige', 'Snowfall'),
    text: lt('Tous les trains roulent 35 % moins vite pendant 90 s ; les voies blanchissent sur la carte.', 'All trains run 35% slower for 90 s; the tracks turn white on the map.') },
  { kind: 'block', icon: <Barricade />, title: lt('Voie bloquée', 'Blocked track'),
    text: lt('Ferme un tronçon pendant 70 s. Les trains qui ont un autre chemin le prennent, les autres attendent.', 'Closes a section for 70 s. Trains with another route take it, the others wait.'),
    pick: lt('Tronçon', 'Section') },
  { kind: 'crossing', icon: <Crossbuck />, title: lt('Passage en panne', 'Crossing failure'),
    text: lt('Les barrières restent baissées environ 50 s ; un garde-barrière fait passer les trains au pas.', 'The barriers stay down for about 50 s; a crossing keeper lets trains through at walking pace.'),
    pick: lt('Passage à niveau', 'Level crossing') },
  { kind: 'stall', icon: <Bolt />, title: lt('Train immobilisé', 'Stalled train'),
    text: lt('Panne de traction de 45 à 70 s sur un train en marche ; ceux qui suivent s’arrêtent derrière lui.', 'A traction failure of 45 to 70 s on a running train; the ones behind stop behind it.'),
    pick: lt('Train', 'Train') },
  { kind: 'surge', icon: <Crowd />, title: lt('Affluence', 'Crowds'),
    text: lt('Le marché de Noël attire 30 à 60 voyageurs de plus dans une gare pendant 90 s.', 'The Christmas market draws 30 to 60 more passengers into a station for 90 s.'),
    pick: lt('Gare', 'Station') },
];

const FILTERS: { id: string; label: LText; kinds: readonly EventKind[] | null }[] = [
  { id: 'all', label: lt('Tout', 'All'), kinds: null },
  { id: 'incident', label: lt('Incidents', 'Incidents'), kinds: ['incident', 'deviation'] },
  { id: 'decision', label: lt('Décisions', 'Decisions'), kinds: ['decision', 'hold'] },
  { id: 'safety', label: lt('Sécurité', 'Safety'), kinds: ['safety'] },
  { id: 'arrival', label: lt('Arrivées', 'Arrivals'), kinds: ['arrival'] },
];

function Journal({ events }: { events: SimEvent[] }) {
  const { t, tx } = useI18n();
  const [filter, setFilter] = useState('all');
  const f = FILTERS.find((x) => x.id === filter) ?? FILTERS[0];
  const shown = (f.kinds ? events.filter((e) => f.kinds?.includes(e.kind)) : events).slice().reverse();
  return (
    <>
      <div className="seg seg-wide" role="group" aria-label={t('ip.journal.filter')}>
        {FILTERS.map((x) => (
          <button key={x.id} type="button" className="seg-btn" aria-pressed={filter === x.id} onClick={() => setFilter(x.id)}>
            {tx(x.label)}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <Empty title={t('ip.journal.empty')}>{t('ip.journal.emptyText')}</Empty>
      ) : (
        <ol className="journal">
          {shown.map((e) => (
            <li key={e.id} className="ev">
              <span className="ev-time">{clockString(e.t)}</span>
              <Chip tone={EVENT_TONE[e.kind]}>{tx(EVENT_LABEL[e.kind])}</Chip>
              {e.train !== undefined ? (
                <button type="button" className="ev-text ev-link" title={t('ip.journal.seeTrain')} onClick={() => focusTrain(e.train as number)}>
                  {tx(e.text)}
                </button>
              ) : (
                <span className="ev-text">{tx(e.text)}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function IncidentsPanel() {
  const snap = useSnap();
  const ui = useUi();
  const { t, tx, f, lang } = useI18n();
  const selectedTrain = ui.selected >= 0 ? ui.selected : ui.boardTrain;
  const [picked,setPicked] = useState(selectedTrain);
  useEffect(()=>setPicked(selectedTrain),[selectedTrain]);
  const train = snap.trains.find(tr=>tr.idx===picked);
  const delays = snap.incidents.filter(i=>i.kind==='delay' && i.end>snap.t);
  const delay = delays.find(i=>i.train===picked);
  const canDelay = !!train && train.phase!=='parked' && train.phase!=='stalled' && !snap.manualId && !snap.allStopped;
  const manual = !!snap.manualId;
  const count = snap.incidents.length + Number(manual);
  const [target, setTarget] = useState<Record<string, string>>({});
  const edges = useMemo<Opt[]>(() => runner.sim.net.edges.filter((e) => e.stretch).map((e) => ({ value: String(e.idx), label: tx(e.label) })), [tx]);
  const options: Record<Launcher['kind'], Opt[]> = {
    snow: [],
    block: edges,
    crossing: snap.crossings.map((c, i) => ({ value: String(i), label: tx(c.name) })),
    stall: snap.trains.filter((tr) => tr.phase === 'running').map((tr) => ({ value: String(tr.idx), label: `${tr.name} (${tr.id})` })),
    surge: snap.stations.map((s) => ({ value: s.id, label: tx(s.name) })),
  };

  const fire = (kind: Launcher['kind']): void => {
    const v = options[kind].some((o) => o.value === target[kind]) ? target[kind] : '';
    if (v === '') return triggerIncident(kind);
    if (kind === 'block') return triggerIncident(kind, { edge: Number(v) });
    if (kind === 'crossing') return triggerIncident(kind, { crossing: Number(v) });
    if (kind === 'stall') return triggerIncident(kind, { train: Number(v) });
    return triggerIncident(kind, { facility: v });
  };

  return (
    <div className="panel">
      <h2 className="sr-only">{t('ip.title')}</h2>
      <Section title={t('ip.delay.title')} id="retard-train">
        <p className="prose">{t('ip.delay.intro')}</p>
        <label className="tm-select">{t('ip.delay.train')}
          <select className="select" value={picked} onChange={e=>setPicked(Number(e.target.value))}>
            <option value={-1}>{t('ip.delay.pick')}</option>
            {snap.trains.map(tr=><option key={tr.idx} value={tr.idx} disabled={tr.phase==='parked' || tr.phase==='stalled'}>
              {t('ip.delay.option', { id: tr.id, name: tr.name, phase: tx(tr.phaseLabel) })}</option>)}
          </select>
        </label>
        <div className="policy-actions" role="group" aria-label={t('ip.delay.group')}>
          {DELAY_MINUTES.map(minutes=><button type="button" className="btn" key={minutes} disabled={!canDelay}
            aria-label={t('ip.delay.apply', { minutes })} onClick={()=>triggerIncident('delay',{train:picked,minutes})}>
            {t('ip.delay.minutes', { minutes })}</button>)}
        </div>
        {delay ? <p className="hint">{t('ip.delay.resume', { id: train?.id ?? '', clock: clockString(delay.end), left: f.dur(delay.end-snap.t) })}</p> :
          (manual || snap.allStopped) ? <p className="hint">{t('ip.delay.suspended')}</p> : null}
        <button type="button" className="btn btn-quiet" onClick={cancelImposedDelays} disabled={!delays.length || manual || snap.allStopped}>
          <Restore /> {delays.length > 0 ? t('ip.delay.cancelCount', { n: delays.length }) : t('ip.delay.cancel')}
        </button>
      </Section>
      <Section title={t('ip.major.title')} id="manual-incident" aside={<Chip tone="brass">{t('ip.major.chip')}</Chip>}>
        <p className="prose">{t('ip.major.intro')}</p>
        <button type="button" className="btn" onClick={openDesk}>{manual ? t('ip.major.back') : t('ip.major.open')}</button>
      </Section>
      <Section
        title={t('ip.launch.title')}
        id="launch"
        aside={
          <button type="button" className="btn btn-quiet" disabled={!!snap.manualId || snap.incidents.length === 0} onClick={restoreAll}>
            <Restore />
            {t('dock.restore')}
          </button>
        }
      >
        <ul className="launchers">
          {LAUNCHERS.map((l) => {
            const opts = options[l.kind];
            const selId = `pick-${l.kind}`;
            const active = snap.incidents.some((i) => i.kind === l.kind);
            const pick = l.pick ? tx(l.pick) : '';
            return (
              <li key={l.kind} className="launcher">
                <div className="launcher-head">
                  <span className="launcher-icon" aria-hidden="true">
                    {l.icon}
                  </span>
                  <strong>{tx(l.title)}</strong>
                  {active ? <Chip tone="bad">{t('ip.launch.active')}</Chip> : null}
                </div>
                <p className="launcher-text">{tx(l.text)}</p>
                <div className="launcher-act">
                  {l.pick ? (
                    <>
                      <label className="sr-only" htmlFor={selId}>
                        {pick}
                      </label>
                      <select id={selId} className="select" value={opts.some((o) => o.value === target[l.kind]) ? target[l.kind] : ''} onChange={(e) => setTarget({ ...target, [l.kind]: e.target.value })}>
                        <option value="">{t('ip.launch.random', { pick })}</option>
                        {opts.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : null}
                  <button type="button" className="btn" disabled={!!snap.manualId} onClick={() => fire(l.kind)}>
                    {t('ip.launch.fire')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title={t('ip.live.title')} id="live" aside={<span className="hint">{t('ip.live.count', { n: count })}</span>}>
        {count === 0 ? (
          <Empty title={t('ip.live.empty')}>{t('ip.live.emptyText')}</Empty>
        ) : (
          <ul className="rows">
            {manual && <li className="row"><button className="btn" onClick={openDesk}>{snap.allStopped ? t('ip.live.allStopped') : t('ip.live.restart')}</button></li>}
            {snap.incidents.map((i) => (
              <li key={i.id} className="row">
                <span className="row-main">
                  <Chip tone="bad">{tx(INCIDENT_LABEL[i.kind])}</Chip> {tx(i.label)}
                </span>
                <span className="hint" title={t('ip.live.endTitle')}>
                  {t('ip.live.left', { left: f.dur(Math.max(0, i.end - snap.t)) })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t('ip.journal.title')} id="journal" aside={<span className="hint">{t('ip.journal.count', { n: snap.events.length })}</span>}>
        <Journal events={snap.events} />
      </Section>
    </div>
  );
}
