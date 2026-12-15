import { Fragment } from 'react';
import type { TrainRow } from '../../../shared/sim/types';
import { clockString } from '../../../shared/sim/clock';
import { selectTimetableTrain } from '../../app';
import { useI18n } from '../../i18n';
import type { I18n } from '../../i18n';
import { Empty, Section, Swatch } from '../common';
import { useSnap, useUi } from '../hooks';
import { TimetableMap } from './TimetableMap';

const lateness = (tr: TrainRow): number => tr.predArr - tr.schedArr;

function status(tr: TrainRow, { t, tx }: I18n): string {
  if (tr.phase === 'running') return t('bp.running');
  if (tr.phase === 'stalled') return t('bp.stalled');
  return tr.here ? t('bp.at', { here: tr.here }) : tx(tr.phaseLabel);
}

/** Les retours à la ligne ne se font qu’entre deux mots : jamais au milieu d’un nom de gare. */
function Words({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((w, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          <span className="nb">{w}</span>
        </Fragment>
      ))}
    </>
  );
}

export function BoardPanel() {
  const snap = useSnap();
  const ui = useUi();
  const i18n = useI18n();
  const { t, tx, f } = i18n;
  const rows = snap.trains.filter((tr) => tr.phase !== 'parked' && tr.schedArr > 0).sort((a, b) => a.predArr - b.predArr);
  const parked = snap.trains.filter((tr) => tr.phase === 'parked');
  const stopped = !!snap.manualId || snap.allStopped;
  const selected = snap.trains[ui.boardTrain] ?? snap.trains[ui.selected] ?? snap.trains[0];
  const showJourney = (idx: number) => {
    selectTimetableTrain(idx);
    document.getElementById('timetable-map')?.scrollIntoView({block:'start'});
  };
  return (
    <div className="panel">
      <h2 className="sr-only">{t('bp.title')}</h2>
      {selected && <TimetableMap snap={snap} selected={selected}/>}
      <Section title={t('bp.next.title')} id="board" aside={<span className="hint">{t('bp.next.clock', { clock: snap.clock })}</span>}>
        {rows.length === 0 ? (
          <Empty title={t('bp.empty')}>{t('bp.emptyText')}</Empty>
        ) : (
          <div className="board-wrap">
            <table className="board">
              <caption className="sr-only">{t('bp.caption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('bp.col.train')}</th>
                  <th scope="col">{t('bp.col.to')}</th>
                  <th scope="col" className="board-sched">
                    {t('bp.col.scheduled')}
                  </th>
                  <th scope="col">{t('bp.col.estimated')}</th>
                  <th scope="col">{t('bp.col.gap')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((tr) => {
                  const d = lateness(tr);
                  const tone = d >= 120 ? 'late' : d >= 30 ? 'warn' : 'ok';
                  return (
                    <tr key={tr.id} className={selected?.idx === tr.idx ? 'is-selected' : undefined}>
                      <th scope="row">
                        <button type="button" className="board-pick" aria-pressed={selected?.idx === tr.idx} title={t('bp.pick')} onClick={() => showJourney(tr.idx)}>
                          <Swatch color={tr.colors.body} />
                          <span>
                            {tr.id} <span className="board-name">{tr.name}</span>
                          </span>
                        </button>
                      </th>
                      <td className="board-dest">
                        <Words text={tx(tr.goal)} />
                        <small>
                          <Words text={stopped ? tx(tr.phaseLabel) : status(tr, i18n)} />
                        </small>
                      </td>
                      <td className="board-time board-sched">{clockString(tr.schedArr)}</td>
                      <td className="board-time">{stopped ? t('bp.suspended') : clockString(tr.predArr)}</td>
                      <td className={stopped ? 'board-gap' : `board-gap board-${tone}`}>{stopped ? '—' : f.gap(d)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="prose prose-quiet">{t('bp.intro')}</p>
      </Section>
      {parked.length > 0 ? (
        <Section title={t('tp.atDepot')} id="depot">
          <ul className="rows">
            {parked.map((tr) => (
              <li key={tr.id} className="row">
                <button className="row-main board-pick" type="button" aria-pressed={selected?.idx===tr.idx} onClick={()=>showJourney(tr.idx)} title={t('bp.pickReinforcement')}>
                  <Swatch color={tr.colors.body} /> {tr.id} <em>{tr.name}</em>
                </button>
                <span className="hint">{tx(tr.here) || t('tp.atDepot')}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
