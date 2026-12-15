import { useEffect, useRef, useState } from 'react';
import { AZURE_LABEL, FALLBACK_LABEL } from '../../shared/decision/contract';
import { connectionNotices, describeProvider } from '../orchestrator';
import type { Preference } from '../orchestrator';
import { orchestrator } from '../app';
import { useI18n } from '../i18n';
import { Chevron, Pulse } from './glyphs';
import { Chip } from './common';
import { AUTH_LABEL, ERROR_HINT, ERROR_LABEL, PROVIDER_STATE } from './labels';
import { useOrch } from './hooks';

export function ProviderBadge() {
  const o = useOrch();
  const i18n = useI18n();
  const { t, tx, f } = i18n;
  const view = describeProvider(o, i18n);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent): void => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);

  const p = o.provider;
  const state = p ? PROVIDER_STATE[p.state] : null;
  const { probe: lastProbe, statusError } = connectionNotices(o);
  const choose = (pref: Preference): void => orchestrator.setPreference(pref);
  const canProbe = !!p?.configured && !o.probing && !o.statusError;
  const fallbackLabel = tx(FALLBACK_LABEL);

  return (
    <div className="provider" ref={root}>
      <button
        ref={button}
        type="button"
        className={`badge badge-${view.tone}`}
        aria-expanded={open}
        aria-controls="provider-pop"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`badge-dot${o.inflight ? ' is-live' : ''}`} aria-hidden="true" />
        <span className="badge-text">
          <span className="badge-label">{view.label}</span>
          <span className="badge-detail">{view.detail}</span>
        </span>
        <Chevron className="badge-chev" />
      </button>
      {open ? (
        <div className="pop" id="provider-pop" role="dialog" aria-label={t('provider.dialog')}>
          <h2 className="pop-title">{t('provider.title')}</h2>
          <p className="pop-text">{t('provider.intro')}</p>
          <div className="seg seg-wide" role="radiogroup" aria-label={t('provider.source')}>
            <button type="button" role="radio" aria-checked={o.preference === 'azure'} className="seg-btn" onClick={() => choose('azure')}>
              {AZURE_LABEL}
            </button>
            <button type="button" role="radio" aria-checked={o.preference === 'fallback'} className="seg-btn" onClick={() => choose('fallback')}>
              {fallbackLabel}
            </button>
          </div>
          {statusError ? (
            <p className="note note-bad">{t('provider.noteDown', { error: statusError })}</p>
          ) : p && !p.configured ? (
            <p className="note note-warn">{t('provider.noteNotConfigured', { label: AZURE_LABEL })}</p>
          ) : null}
          {p ? (
            <dl className="kv">
              <div>
                <dt>{t('provider.azure')}</dt>
                <dd>{state ? <Chip tone={state.tone}>{tx(state.text)}</Chip> : '—'}</dd>
              </div>
              <div>
                <dt>{t('provider.model')}</dt>
                <dd>{p.model}</dd>
              </div>
              <div>
                <dt>{t('provider.deployment')}</dt>
                <dd>{p.deployment ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('provider.resource')}</dt>
                <dd>{p.endpointHost ?? '—'}</dd>
              </div>
              <div>
                <dt>{t('provider.auth')}</dt>
                <dd>{AUTH_LABEL[p.auth] ? tx(AUTH_LABEL[p.auth]) : p.auth}</dd>
              </div>
              <div>
                <dt>{t('provider.exchanges')}</dt>
                <dd>{t('provider.exchangesValue', { ok: o.counters.ok, failed: o.counters.failed, latency: f.ms(o.counters.avgLatencyMs) })}</dd>
              </div>
            </dl>
          ) : null}
          {p && p.problems.length > 0 ? (
            <ul className="note-list">
              {p.problems.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : null}
          <div className="pop-actions">
            <button type="button" className="btn" disabled={!canProbe} onClick={() => void orchestrator.probe()}>
              <Pulse />
              {o.probing ? t('provider.testing') : t('provider.test')}
            </button>
            {!p?.configured ? <span className="hint">{t('provider.testHint')}</span> : null}
          </div>
          {lastProbe ? (
            <p className={`note ${lastProbe.status === 'ok' ? 'note-good' : lastProbe.status === 'error' ? 'note-bad' : ''}`} role="status">
              {lastProbe.status === 'pending'
                ? t('provider.testing')
                : lastProbe.status === 'ok'
                  ? t('provider.probeOk', { time: lastProbe.wallTime, ms: f.ms(lastProbe.durationMs) })
                  : lastProbe.error
                    ? t('provider.probeError', { time: lastProbe.wallTime, label: tx(ERROR_LABEL[lastProbe.error.kind]), hint: tx(ERROR_HINT[lastProbe.error.kind]) })
                    : t('provider.probeFailed', { time: lastProbe.wallTime })}
            </p>
          ) : null}
          {statusError || lastProbe?.status === 'error' ? (
            <button type="button" className="btn btn-quiet" onClick={() => orchestrator.dismissConnectionErrors()}>{t('provider.clear')}</button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
