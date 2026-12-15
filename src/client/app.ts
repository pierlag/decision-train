import { Orchestrator } from './orchestrator';
import { Runner } from './runner';
import { createStore } from './store';
import { m } from '../shared/i18n';
import type { Msg, Txt } from '../shared/i18n';
import type { DioramaApi } from './map/Diorama';
import type { IncidentKind } from '../shared/sim/types';
import type { IncidentTarget } from '../shared/sim/incidents';

export const runner = new Runner();
export const orchestrator = new Orchestrator(runner);
/** Renseigné par la carte une fois montée. */
export const mapApi: { current: DioramaApi | null } = { current: null };

export type TabId = 'network' | 'trains' | 'board' | 'decisions' | 'technical' | 'incidents';
/** Clé du libellé de chaque onglet dans le catalogue (sans paramètre). */
export const TABS: { id: TabId; label: `tab.${TabId}` }[] = [
  { id: 'network', label: 'tab.network' },
  { id: 'trains', label: 'tab.trains' },
  { id: 'board', label: 'tab.board' },
  { id: 'decisions', label: 'tab.decisions' },
  { id: 'technical', label: 'tab.technical' },
  { id: 'incidents', label: 'tab.incidents' },
];

export interface Toast {
  id: number;
  /** Message structuré : il est rendu dans la langue courante, y compris après un changement de langue. */
  text: Txt;
  tone: 'info' | 'warn';
}

export interface UiState {
  selected: number;
  boardTrain: number;
  follow: boolean;
  tags: boolean;
  tab: TabId;
  toast: Toast | null;
  desk: boolean;
}

/** Sur téléphone, les étiquettes de trains couvriraient la carte : elles restent à la demande. */
const compactScreen = typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches;

const initialTab = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;
export const ui = createStore<UiState>({ selected: -1, boardTrain: -1, follow: false, tags: !compactScreen, tab: TABS.find(t=>t.id===initialTab)?.id ?? 'network', toast: null, desk:false });

export function openDesk(): void {
  ui.patch({desk:true});
}

let toastSeq = 0;
let toastTimer = 0;

export function toast(text: Txt, tone: Toast['tone'] = 'info'): void {
  window.clearTimeout(toastTimer);
  ui.patch({ toast: { id: ++toastSeq, text, tone } });
  toastTimer = window.setTimeout(() => ui.patch({ toast: null }), 4200);
}

export function dismissToast(): void {
  window.clearTimeout(toastTimer);
  ui.patch({ toast: null });
}

export function setTab(tab: TabId): void {
  ui.patch({ tab });
}

let shownTicket = runner.stepTicket;
orchestrator.review.store.subscribe(()=>{
  const next=runner.stepTicket;
  if (next && next!==shownTicket) setTab('decisions');
  shownTicket=next;
});

function awaitingChoice(): boolean {
  if (!runner.stepTicket) return false;
  toast(m('toast.awaitChoice'), 'warn');
  return true;
}

export function selectTrain(idx: number): void {
  ui.patch({ selected: idx, follow: false });
}

export function selectTimetableTrain(idx: number): void {
  ui.patch({ boardTrain: idx });
}

export function focusTrain(idx: number): void {
  ui.patch({ selected: idx });
  mapApi.current?.focusTrain(idx);
}

export function toggleFollow(): void {
  const s = ui.get();
  if (s.selected < 0) {
    toast(m('toast.pickTrain'), 'warn');
    return;
  }
  ui.patch({ follow: !s.follow });
  if (!s.follow) mapApi.current?.focusTrain(s.selected);
}

const REFUSALS: Record<IncidentKind, Msg> = {
  snow: m('toast.refused.snow'),
  block: m('toast.refused.block'),
  crossing: m('toast.refused.crossing'),
  stall: m('toast.refused.stall'),
  delay: m('toast.refused.delay'),
  surge: m('toast.refused.surge'),
};

const ACCEPTED: Record<Exclude<IncidentKind,'delay'>, Msg> = {
  snow: m('toast.accepted.snow'),
  block: m('toast.accepted.block'),
  crossing: m('toast.accepted.crossing'),
  stall: m('toast.accepted.stall'),
  surge: m('toast.accepted.surge'),
};

export function triggerIncident(kind: IncidentKind, target?: IncidentTarget): void {
  if (awaitingChoice()) return;
  if (runner.sim.manualId) { toast(m('toast.suspended'), 'warn'); return; }
  const inc = runner.trigger(kind, target);
  if (!inc) {
    toast(REFUSALS[kind], 'warn');
    return;
  }
  toast(kind === 'delay' ? inc.label : ACCEPTED[kind]);
}

export function restoreAll(): void {
  if (awaitingChoice()) return;
  if (runner.sim.manualId) { toast(m('toast.restoreNeedsDesk'), 'warn'); return; }
  const had = runner.sim.incidents.length > 0;
  runner.clearIncidents();
  toast(had ? m('toast.allClear') : m('toast.noIncident'));
}

export function cancelImposedDelays(): void {
  if (awaitingChoice()) return;
  if (runner.sim.manualId || runner.sim.allStopped) { toast(m('toast.suspended'), 'warn'); return; }
  const count = runner.cancelImposedDelays();
  toast(count === 0 ? m('toast.noDelay') : m('toast.delaysCancelled', { n: count }));
}

export function resetSim(): void {
  runner.reset();
  ui.patch({ selected: -1, boardTrain: -1, follow: false, desk:false });
  toast(m('toast.restarted', { seed: String(runner.store.get().seed) }));
}
