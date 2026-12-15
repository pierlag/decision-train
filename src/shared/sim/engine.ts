import { buildNetwork } from '../network/layout';
import type { Network } from '../network/types';
import { m } from '../i18n';
import type { Txt } from '../i18n';
import { Rng } from '../rng';
import { arbitrate } from './arbitrate';
import { updateCrossings } from './crossings';
import { applyDecision, expireDecisions, setPressure } from './decisions';
import { cancelImposedDelays, clearIncidents, closeEdge, triggerIncident, updateIncidents } from './incidents';
import type { IncidentTarget } from './incidents';
import { DT } from './kinematics';
import { STATION_RATES } from './fleet';
import type { LineArrivals } from './lines';
import { makeTrains, staffing, updateStations, updateTrain } from './ops';
import { validate, watchdog } from './safety';
import { panelSnapshot } from './snapshot';
import { computePoses } from './tape';
import type {
  CarPose,
  CrossingState,
  DecisionRecord,
  DecisionSource,
  EventKind,
  Incident,
  IncidentKind,
  Kpi,
  OpenDecision,
  PanelSnapshot,
  SeriesPoint,
  SimEvent,
  SimOptions,
  StationState,
  Train,
  WaitKind,
} from './types';

export { CLOCK_START, clockString } from './clock';

let shared: Network | null = null;
/** Le réseau est immuable : une seule instance est partagée par la simulation, le client et les tests. */
export function sharedNetwork(): Network {
  if (!shared) shared = buildNetwork();
  return shared;
}

export const newKpi = (): Kpi => ({
  arrivals: 0,
  onTime: 0,
  delaySum: 0,
  maxDelay: 0,
  paxCarried: 0,
  gifts: 0,
  conflicts: 0,
  holdKept: 0,
  holdMissed: 0,
  releases: 0,
  bySource: { azure: 0, local: 0, timeout: 0, human: 0 },
  rejections: 0,
  violations: 0,
  deadlocks: 0,
  nearMisses: 0,
  deviations: 0,
  maxWait: 0,
  staleDecisions: 0,
});

const INTENTIONAL: ReadonlySet<WaitKind> = new Set<WaitKind>(['none', 'timetable', 'hold', 'stall', 'delay']);

export class Sim {
  readonly net: Network = sharedNetwork();
  seed = 1;
  rng: Rng = new Rng(1);
  t = 0;
  tick = 0;
  trains: Train[] = [];
  crossings: CrossingState[] = [];
  stations: StationState[] = [];
  stationById = new Map<string, StationState>();
  incidents: Incident[] = [];
  events: SimEvent[] = [];
  series: SeriesPoint[] = [];
  lineArrivals: LineArrivals = {};
  recent: { late: boolean; delay: number }[] = [];
  kpi: Kpi = newKpi();
  openDecisions: OpenDecision[] = [];
  decisionLog: DecisionRecord[] = [];
  edgeOwner: Int16Array;
  nodeOwner: Int16Array;
  setTo: Int32Array;
  closedUntil: Float64Array;
  snowUntil = 0;
  pressure = 1;
  pressureSource: 'local' | 'azure' = 'local';
  pressureAt = -1e9;
  decisionMode: 'local' | 'external';
  /** Délai (s simulées) avant qu’une décision ouverte soit tranchée par le contrôleur local. */
  decisionTimeout = 12;
  decisionHook?: SimOptions['decisionHook'];
  arbitrationEpoch = 0;
  manualId: string | null = null;
  signalLost = false;
  allStopped = false;
  validateEvery = 2;
  lastReleaseOffer = -1e9;
  /** Paires de trains actuellement à moins de 2 unités l’un de l’autre (une alerte par épisode). */
  nearActive = new Set<number>();
  readonly seq = { event: 0, incident: 0, decision: 0 };

  constructor(opts: SimOptions = {}) {
    this.edgeOwner = new Int16Array(this.net.edges.length);
    this.nodeOwner = new Int16Array(this.net.nodes.length);
    this.setTo = new Int32Array(this.net.nodes.length);
    this.closedUntil = new Float64Array(this.net.edges.length);
    this.decisionMode = opts.decisionMode ?? 'local';
    this.decisionHook = opts.decisionHook;
    this.reset(opts.seed ?? 1);
  }

  get snow(): boolean {
    return this.t < this.snowUntil;
  }

  get snowK(): number {
    return this.t < this.snowUntil ? 0.65 : 1;
  }

  reset(seed: number = this.seed): void {
    this.seed = seed >>> 0 || 1;
    this.rng = new Rng(this.seed);
    this.t = 0;
    this.tick = 0;
    this.edgeOwner.fill(-1);
    this.nodeOwner.fill(-1);
    this.setTo.fill(-1);
    this.closedUntil.fill(0);
    this.incidents = [];
    this.events = [];
    this.series = [];
    this.lineArrivals = {};
    this.recent = [];
    this.kpi = newKpi();
    this.openDecisions = [];
    this.decisionLog = [];
    this.signalLost = this.allStopped = false;
    this.manualId = null;
    this.arbitrationEpoch++;
    this.snowUntil = 0;
    this.pressure = 1;
    this.pressureSource = 'local';
    this.pressureAt = -1e9;
    this.lastReleaseOffer = -1e9;
    this.nearActive = new Set();
    this.seq.event = 0;
    this.seq.incident = 0;
    this.seq.decision = 0;
    this.stations = [];
    this.stationById.clear();
    for (const f of this.net.facilities) {
      if (f.kind === 'depot') continue;
      const st: StationState = { id: f.id, name: f.name, waiting: 12, rate: STATION_RATES[f.id] ?? 0.1, surgeUntil: 0, acc: this.rng.next(), served: 0 };
      this.stations.push(st);
      this.stationById.set(f.id, st);
    }
    this.crossings = this.net.crossings.map((def, idx) => ({
      idx,
      def,
      state: 'open' as const,
      since: 0,
      arm: 0,
      failedUntil: 0,
      failDur: 0,
      failPending: false,
      lastWant: -1e9,
      occupied: false,
    }));
    this.trains = makeTrains(this);
    this.log('info', m('log.open', { trains: this.trains.length, stations: this.stations.length, crossings: this.crossings.length }));
  }

  step(): void {
    if (this.manualId || this.allStopped) return;
    this.tick++;
    this.t = this.tick * DT;
    updateIncidents(this);
    updateStations(this);
    updateCrossings(this);
    if (this.tick % 3 === 0) arbitrate(this);
    if (this.manualId) return;
    expireDecisions(this);
    for (const tr of this.trains) updateTrain(this, tr);
    if (this.validateEvery > 0 && this.tick % this.validateEvery === 0) validate(this);
    if (this.tick % 50 === 0) {
      watchdog(this);
      staffing(this);
      this.refreshPressure();
      this.recordSeries();
    }

  }

  /** Une branche possède ses trains, son générateur et ses réservations. Seul le réseau statique est partagé. */
  forkForReplay(): Sim {
    const { net, rng, decisionHook, ...mutable } = this;
    const copy = new Sim({ seed: this.seed });
    Object.assign(copy, structuredClone(mutable));
    copy.rng.state = rng.state;
    copy.decisionMode = 'local';
    return copy;
  }

  advance(seconds: number): void {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) this.step();
  }

  log(kind: EventKind, text: Txt, train?: number): void {
    this.events.push({ id: ++this.seq.event, t: this.t, kind, text, train });
    if (this.events.length > 240) this.events.splice(0, this.events.length - 200);
  }

  setWait(tr: Train, kind: WaitKind, text: Txt, blockedBy: number[] = []): void {
    if (tr.wait.kind !== kind) {
      this.clearWait(tr);
      tr.wait = { kind, since: this.t, text, blockedBy };
    } else {
      tr.wait.text = text;
      tr.wait.blockedBy = blockedBy;
    }
  }

  clearWait(tr: Train): void {
    if (tr.wait.kind === 'none') return;
    if (!INTENTIONAL.has(tr.wait.kind)) this.kpi.maxWait = Math.max(this.kpi.maxWait, this.t - tr.wait.since);
    tr.wait = { kind: 'none', since: this.t, text: '', blockedBy: [] };
  }

  inDecision(tr: Train): boolean {
    for (const d of this.openDecisions) if (d.contenders.includes(tr.idx)) return true;
    return false;
  }

  /** Arête fermée aux nouvelles réservations : incident de voie ou passage à niveau en panne. */
  isClosed(edge: number): boolean {
    return this.closureRemaining(edge) > 0;
  }

  closureRemaining(edge: number): number {
    let r = this.closedUntil[edge] - this.t;
    for (const c of this.crossings) {
      if (c.def.edge !== edge) continue;
      if (c.state === 'failed') r = Math.max(r, c.failedUntil - this.t + 2);
      else if (c.failPending) r = Math.max(r, c.failDur);
    }
    return r;
  }

  trainLabel(tr: Train): string {
    return `${tr.spec.name} (${tr.spec.id})`;
  }

  facName(id: string | null): Txt {
    return id ? (this.net.facilityById.get(id)?.name ?? id) : '—';
  }

  waitingTotal(): number {
    let n = 0;
    for (const s of this.stations) n += s.waiting;
    return n;
  }

  punctuality(): number {
    if (this.recent.length === 0) return 100;
    let ok = 0;
    for (const r of this.recent) if (!r.late) ok++;
    return (100 * ok) / this.recent.length;
  }

  meanDelay(): number {
    if (this.recent.length === 0) return 0;
    let s = 0;
    for (const r of this.recent) s += Math.max(0, r.delay);
    return s / this.recent.length;
  }

  carPoses(tr: Train): CarPose[] {
    if (tr.poseTick !== this.tick) {
      tr.poses = computePoses(this.net, tr);
      tr.poseTick = this.tick;
    }
    return tr.poses;
  }

  private refreshPressure(): void {
    if (this.pressureSource === 'azure' && this.t - this.pressureAt > 30) this.pressureSource = 'local';
    if (this.pressureSource === 'local') this.pressure = Math.min(2, Math.max(0, this.waitingTotal() / 130));
  }

  private recordSeries(): void {
    if (this.tick % 50 !== 0) return;
    let active = 0;
    for (const tr of this.trains) if (tr.phase !== 'parked') active++;
    this.series.push({
      t: this.t,
      punctuality: this.punctuality(),
      meanDelay: this.meanDelay(),
      waiting: this.waitingTotal(),
      active,
      conflicts: this.kpi.conflicts,
      arrivals: this.kpi.arrivals,
    });
    if (this.series.length > 240) this.series.shift();
  }

  applyDecision(id: string, answer: unknown, source: DecisionSource): DecisionRecord | null {
    return applyDecision(this, id, answer, source);
  }

  setPressure(value: number, source: 'local' | 'azure'): void {
    setPressure(this, value, source);
  }

  triggerIncident(kind: IncidentKind, target?: IncidentTarget): Incident | null {
    return triggerIncident(this, kind, target);
  }

  clearIncidents(): void {
    clearIncidents(this);
  }

  cancelImposedDelays(): number {
    return cancelImposedDelays(this);
  }

  /** Ferme une arête aux nouvelles réservations jusqu’à l’instant `until` (outil de test et incident « voie bloquée »). */
  closeEdge(edge: number, until: number): void {
    closeEdge(this, edge, until);
  }

  panelSnapshot(): PanelSnapshot {
    return panelSnapshot(this);
  }
}
