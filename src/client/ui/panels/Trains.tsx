import { CLASS_PARAMS } from '../../../shared/sim/fleet';
import type { TrainRow } from '../../../shared/sim/types';
import { focusTrain, selectTrain, toggleFollow, triggerIncident } from '../../app';
import { useI18n } from '../../i18n';
import type { I18n } from '../../i18n';
import { Follow, Locate, Bolt } from '../glyphs';
import { Chip, Empty, Meter, Section, Swatch } from '../common';
import { PHASE_TONE } from '../labels';
import { useSnap, useUi } from '../hooks';

function where(tr: TrainRow, { t, tx }: I18n): string {
  if (tr.phase === 'parked') return tx(tr.here) || t('tp.atDepot');
  if (tr.phase === 'running') return tr.goal ? t('tp.toward', { goal: tr.goal }) : '';
  return tr.here ? t('tp.at', { here: tr.here }) : '';
}

function Detail({ tr }: { tr: TrainRow }) {
  const ui = useUi();
  const { t, tx, f } = useI18n();
  const vmax = CLASS_PARAMS[tr.cls].vmax;
  const hasWait = tr.waitKind !== 'none' && tr.wait !== '';
  const here = tx(tr.here);
  const goal = tx(tr.goal);
  const track = tx(tr.track);
  return (
    <section className="detail" aria-labelledby="train-detail-h">
      <div className="detail-head">
        <Swatch color={tr.colors.body} />
        <h3 className="detail-name" id="train-detail-h">
          {tr.name} <span className="detail-id">{tr.id}</span>
        </h3>
        <Chip tone={PHASE_TONE[tr.phase]}>{tx(tr.phaseLabel)}</Chip>
      </div>
      <dl className="kv">
        <div>
          <dt>{t('tp.service')}</dt>
          <dd>
            {tx(tr.clsLabel)} · {tx(tr.line)}
          </dd>
        </div>
        <div>
          <dt>{t('tp.position')}</dt>
          <dd>
            {here ? `${here}${track ? `, ${track.toLowerCase()}` : ''}` : t('tp.onLine')}
            {goal && tr.phase !== 'parked' ? ` → ${goal}` : ''}
          </dd>
        </div>
        <div>
          <dt>{t('tp.speed')}</dt>
          <dd className="kv-meter">
            <Meter value={tr.speed} max={vmax} label={t('tp.speedOf', { name: tr.name })} tone="ice" />
            <span>{t('tp.speedShare', { pct: f.pct((100 * tr.speed) / vmax) })}</span>
          </dd>
        </div>
        <div>
          <dt>{t('tp.load')}</dt>
          <dd className="kv-meter">
            {tr.capacity > 0 ? (
              <>
                <Meter value={tr.load} max={tr.capacity} label={t('tp.loadOf', { name: tr.name })} tone="brass" />
                <span>{t('tp.passengers', { load: f.int(tr.load), capacity: f.int(tr.capacity) })}</span>
              </>
            ) : (
              <span>{t('tp.freight', { n: tr.load })}</span>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('tp.delay')}</dt>
          <dd>
            {f.gap(tr.delay)}
            {tr.phase !== 'parked' && Math.abs(tr.predDelay - tr.delay) >= 5 ? t('tp.expected', { gap: f.gap(tr.predDelay) }) : ''}
          </dd>
        </div>
        <div>
          <dt>{t('tp.punctuality')}</dt>
          <dd>{tr.arrivals > 0 ? t('tp.punctualityValue', { pct: f.pct(tr.punctuality), n: tr.arrivals }) : t('tp.noArrival')}</dd>
        </div>
        {hasWait ? (
          <div>
            <dt>{t('tp.wait')}</dt>
            <dd>{tx(tr.wait)}</dd>
          </div>
        ) : null}
        {tr.deviation ? (
          <div>
            <dt>{t('tp.route')}</dt>
            <dd>{t('tp.diverted')}</dd>
          </div>
        ) : null}
      </dl>
      <div className="detail-actions">
        <button type="button" className="btn" onClick={() => focusTrain(tr.idx)}>
          <Locate />
          {t('drive.seeOnMap')}
        </button>
        <button type="button" className="btn" aria-pressed={ui.follow} onClick={toggleFollow}>
          <Follow />
          {ui.follow ? t('tp.unfollow') : t('tp.follow')}
        </button>
        <button type="button" className="btn btn-quiet" disabled={tr.phase !== 'running'} title={t('tp.stallTitle')} onClick={() => triggerIncident('stall', { train: tr.idx })}>
          <Bolt />
          {t('tp.stall')}
        </button>
      </div>
    </section>
  );
}

export function TrainsPanel() {
  const snap = useSnap();
  const ui = useUi();
  const i18n = useI18n();
  const { t, tx, f } = i18n;
  const sel = ui.selected >= 0 ? snap.trains[ui.selected] : undefined;
  return (
    <div className="panel">
      <h2 className="sr-only">{t('tp.title')}</h2>
      <Section title={t('tp.fleet')} id="flotte" aside={<span className="hint">{t('tp.inService', { n: snap.activeTrains })}</span>}>
        <ul className="trains">
          {snap.trains.map((tr) => (
            <li key={tr.id}>
              <button type="button" className="trow" aria-pressed={ui.selected === tr.idx} onClick={() => selectTrain(tr.idx)}>
                <Swatch color={tr.colors.body} />
                <span className="trow-name">
                  <strong>{tr.name}</strong>
                  <small>
                    {tr.id}
                    <span className="trow-cls"> · {tx(tr.clsLabel)}</span>
                  </small>
                </span>
                <Chip tone={PHASE_TONE[tr.phase]}>{tx(tr.phaseLabel)}</Chip>
                <span className="trow-where">{where(tr, i18n)}</span>
                <span className={`trow-delay${tr.delay >= 120 ? ' late' : ''}`}>{tr.phase === 'parked' ? '—' : f.gap(tr.delay)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
      {sel ? (
        <Detail tr={sel} />
      ) : (
        <Empty title={t('tp.none')}>{t('tp.noneText')}</Empty>
      )}
    </div>
  );
}
