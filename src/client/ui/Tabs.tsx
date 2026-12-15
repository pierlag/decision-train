import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { TABS, setTab } from '../app';
import type { TabId } from '../app';
import { useI18n } from '../i18n';
import { useSnap, useUi } from './hooks';
import { BoardPanel } from './panels/Board';
import { DecisionsPanel } from './panels/Decisions';
import { IncidentsPanel } from './panels/Incidents';
import { NetworkPanel } from './panels/Network';
import { TechnicalPanel } from './panels/Technical';
import { TrainsPanel } from './panels/Trains';

const PANEL: Record<TabId, () => React.JSX.Element> = {
  network: NetworkPanel,
  trains: TrainsPanel,
  board: BoardPanel,
  decisions: DecisionsPanel,
  technical: TechnicalPanel,
  incidents: IncidentsPanel,
};

export function Tabs() {
  const { tab } = useUi();
  const snap = useSnap();
  const { t } = useI18n();
  const list = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = list.current;
    if (!el) return undefined;
    const sync = (): void => {
      el.classList.toggle('fade-l', el.scrollLeft > 2);
      el.classList.toggle('fade-r', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    };
    sync();
    el.addEventListener('scroll', sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', sync);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    const el = list.current;
    const sel = el?.querySelector<HTMLElement>('[role=tab][aria-selected=true]');
    if (!el || !sel) return;
    // Sur petit écran l’onglet choisi peut être hors champ ou sous le dégradé de bord : on le ramène dans la vue.
    const pad = 32;
    const a = el.getBoundingClientRect();
    const b = sel.getBoundingClientRect();
    if (b.left < a.left + pad) el.scrollLeft += b.left - a.left - pad;
    else if (b.right > a.right - pad) el.scrollLeft += b.right - a.right + pad;
  }, [tab]);

  const counts: Partial<Record<TabId, number>> = { decisions: snap.openDecisions.length, incidents: snap.incidents.length + Number(!!snap.manualId) };

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const i = TABS.findIndex((x) => x.id === tab);
    let next = i;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[next].id);
    list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();
  };

  const Panel = PANEL[tab];
  return (
    <div className="tabs">
      <div className="tablist" role="tablist" aria-label={t('tabs.aria')} ref={list} onKeyDown={onKey}>
        {TABS.map((tb) => {
          const n = counts[tb.id] ?? 0;
          return (
            <button key={tb.id} type="button" role="tab" id={`tab-${tb.id}`} className="tab" aria-selected={tab === tb.id} aria-controls={`panel-${tb.id}`} tabIndex={tab === tb.id ? 0 : -1} onClick={() => setTab(tb.id)}>
              {t(tb.label)}
              {n > 0 ? (
                <span className="tab-count" aria-label={t('tabs.countAria', { n })}>
                  {n}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="tabpanel" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} ref={body}>
        <Panel />
      </div>
    </div>
  );
}
