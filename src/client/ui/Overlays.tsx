import { dismissToast, focusTrain, mapApi, restoreAll, selectTrain, toggleFollow, triggerIncident, ui } from '../app';
import type { IncidentKind } from '../../shared/sim/types';
import { useI18n } from '../i18n';
import { Barricade, Bolt, Close, Crossbuck, Crowd, Fit, Follow, Minus, Plus, Restore, Snow, Tag, Warn } from './glyphs';
import { Chip } from './common';
import { INCIDENT_LABEL, PHASE_TONE } from './labels';
import { useSnap, useUi } from './hooks';
import type { ReactNode } from 'react';

type DockKind = Exclude<IncidentKind, 'delay'>;

const INCIDENTS: { kind: DockKind; hint: `dock.hint.${DockKind}`; icon: ReactNode }[] = [
  { kind: 'snow', hint: 'dock.hint.snow', icon: <Snow /> },
  { kind: 'block', hint: 'dock.hint.block', icon: <Barricade /> },
  { kind: 'crossing', hint: 'dock.hint.crossing', icon: <Crossbuck /> },
  { kind: 'stall', hint: 'dock.hint.stall', icon: <Bolt /> },
  { kind: 'surge', hint: 'dock.hint.surge', icon: <Crowd /> },
];

export function IncidentDock() {
  const snap = useSnap();
  const { t, tx } = useI18n();
  const active = new Set(snap.incidents.map((i) => i.kind));
  return (
    <div className="dock" role="group" aria-label={t('dock.aria')}>
      {INCIDENTS.map((it) => (
        <button key={it.kind} type="button" disabled={!!snap.manualId} className={`dock-btn${active.has(it.kind) ? ' is-on' : ''}`} title={t(it.hint)} onClick={() => triggerIncident(it.kind)}>
          {it.icon}
          <span>{tx(INCIDENT_LABEL[it.kind])}</span>
          {active.has(it.kind) ? <span className="sr-only">{t('dock.active')}</span> : null}
        </button>
      ))}
      <button type="button" className="dock-btn dock-restore" disabled={!!snap.manualId || snap.incidents.length === 0} title={t('dock.restoreTitle')} onClick={restoreAll}>
        <Restore />
        <span>{t('dock.restore')}</span>
      </button>
    </div>
  );
}

export function ViewControls() {
  const s = useUi();
  const { t } = useI18n();
  return (
    <div className="viewctl" role="group" aria-label={t('view.aria')}>
      <button type="button" className="vbtn" aria-label={t('view.zoomIn')} title={t('view.zoomInTitle')} onClick={() => mapApi.current?.zoomIn()}>
        <Plus />
      </button>
      <button type="button" className="vbtn" aria-label={t('view.zoomOut')} title={t('view.zoomOutTitle')} onClick={() => mapApi.current?.zoomOut()}>
        <Minus />
      </button>
      <button type="button" className="vbtn" aria-label={t('view.fit')} title={t('view.fitTitle')} onClick={() => mapApi.current?.fit()}>
        <Fit />
      </button>
      <button type="button" className="vbtn" aria-pressed={s.follow} aria-label={t('view.follow')} title={t('view.follow')} onClick={toggleFollow}>
        <Follow />
      </button>
      <button type="button" className="vbtn" aria-pressed={s.tags} aria-label={t('view.tags')} title={t('view.tagsTitle')} onClick={() => ui.patch({ tags: !s.tags })}>
        <Tag />
      </button>
    </div>
  );
}

export function SelectionCard() {
  const s = useUi();
  const snap = useSnap();
  const { t, tx, f } = useI18n();
  const tr = s.selected >= 0 ? snap.trains[s.selected] : undefined;
  if (!tr) return null;
  const goal = tx(tr.goal);
  return (
    <div className="selcard" role="group" aria-label={t('sel.aria', { name: tr.name })}>
      <span className="selcard-swatch" style={{ background: tr.colors.body }} aria-hidden="true" />
      <div className="selcard-body">
        <strong className="selcard-name">
          {tr.name} <span className="selcard-id">{tr.id}</span>
        </strong>
        <span className="selcard-line">
          <Chip tone={PHASE_TONE[tr.phase]}>{tx(tr.phaseLabel)}</Chip>
          <span>{tr.phase === 'parked' ? tx(tr.here) : goal ? `→ ${goal}` : ''}</span>
          <span className={tr.delay >= 60 ? 'late' : ''}>{f.gap(tr.delay)}</span>
        </span>
      </div>
      <button type="button" className="vbtn" aria-pressed={s.follow} aria-label={t('sel.follow')} title={t('sel.follow')} onClick={toggleFollow}>
        <Follow />
      </button>
      <button type="button" className="vbtn" aria-label={t('sel.center')} title={t('sel.center')} onClick={() => focusTrain(tr.idx)}>
        <Fit />
      </button>
      <button type="button" className="vbtn" aria-label={t('sel.deselect')} title={t('sel.deselectTitle')} onClick={() => selectTrain(-1)}>
        <Close />
      </button>
    </div>
  );
}

export function ToastView() {
  const s = useUi();
  const { t, tx } = useI18n();
  return (
    <div className="toast-slot" role="status" aria-live="polite">
      {s.toast ? (
        <button key={s.toast.id} type="button" className={`toast toast-${s.toast.tone}`} onClick={dismissToast} title={t('toast.dismiss')}>
          {s.toast.tone === 'warn' ? <Warn /> : null}
          <span>{tx(s.toast.text)}</span>
        </button>
      ) : null}
    </div>
  );
}
