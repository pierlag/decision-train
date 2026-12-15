import { SPEEDS } from '../runner';
import { openDesk, resetSim, runner, setTab } from '../app';
import { useI18n } from '../i18n';
import { Pause, Play, Reset, Star } from './glyphs';
import { LangSwitch } from './LangSwitch';
import { ProviderBadge } from './ProviderBadge';
import { Chip } from './common';
import { useRun } from './hooks';

export function TopBar() {
  const run = useRun();
  const { t } = useI18n();
  const { snap } = run;
  return (
    <header className="topbar">
      <div className="brand">
        <Star className="brand-star" />
        <h1 className="brand-name">{t('app.name')}</h1>
        <span className="brand-sub">Decision Rail</span>
      </div>
      <ProviderBadge />
      <div className="topbar-end">
        <div className="clockbox" role="timer" aria-label={t('top.clockAria', { clock: snap.clock })}>
          {snap.snow ? <Chip tone="ice">{t('top.snow')}</Chip> : null}
          <span className="clock" aria-hidden="true">
            {snap.clock}
          </span>
        </div>
        <div className="controls">
          {runner.sim.manualId ? <button className="btn btn-primary" onClick={openDesk}>{runner.sim.allStopped ? t('top.allStopped') : t('top.arbitrationRequired')}</button> :
          runner.stepTicket ? <button className="btn btn-primary" onClick={()=>setTab('decisions')}>{t('top.seeDecision')}</button> :
          <button type="button" className="btn btn-primary" onClick={() => runner.setRunning(!run.running)}>
            {run.running ? <Pause /> : <Play />}
            {run.running ? t('top.pause') : t('top.resume')}
          </button>}
          <div className="seg" role="group" aria-label={t('top.speedGroup')}>
            {SPEEDS.map((s) => (
              <button key={s} type="button" className="seg-btn" aria-pressed={run.speed === s} aria-label={t('top.speedAria', { n: s })} onClick={() => runner.setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-quiet" onClick={resetSim} title={t('top.resetTitle')}>
            <Reset />
            <span className="btn-label">{t('top.reset')}</span>
          </button>
        </div>
        <LangSwitch />
      </div>
    </header>
  );
}
