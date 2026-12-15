import type { Txt } from '../i18n';
import type { LText } from '../i18n/types';
import type { Crossing } from '../network/types';
import type { Journey } from './itinerary';
import type { Departure } from './departures';
import type { LineArrivals, LineHistory } from './lines';

export type TrainClass = 'express' | 'omnibus' | 'cargo' | 'spare';
export type Phase = 'parked' | 'dwell' | 'ready' | 'waiting' | 'running' | 'stalled';

export const CLASS_LABEL: Record<TrainClass, LText> = {
  express: { fr: 'Express', en: 'Express' },
  omnibus: { fr: 'Omnibus', en: 'Omnibus' },
  cargo: { fr: 'Fret', en: 'Freight' },
  spare: { fr: 'Renfort', en: 'Reserve' },
};

export const PHASE_LABEL: Record<Phase, LText> = {
  parked: { fr: 'Au dépôt', en: 'In the depot' },
  dwell: { fr: 'À quai', en: 'At the platform' },
  ready: { fr: 'Prêt au départ', en: 'Ready to depart' },
  waiting: { fr: 'À l’arrêt', en: 'Stopped' },
  running: { fr: 'En marche', en: 'Running' },
  stalled: { fr: 'Immobilisé', en: 'Immobilised' },
};

export interface TrainSpec {
  id: string;
  name: string;
  cls: TrainClass;
  lineId: string;
  lineLabel: LText;
  cars: number;
  capacity: number;
  /** Arrêts commerciaux, parcourus cycliquement. */
  stops: string[];
  home: string;
  homeTrack: number;
  /** Sens de départ dans l’installation d’origine (+1 : de A vers B ; −1 : de B vers A). */
  homeDir: 1 | -1;
  colors: { body: string; accent: string; roof: string };
  /** Secondes avant le premier départ. */
  startAfter: number;
  spare: boolean;
}

export interface TapeElem {
  de: number;
  edge: number;
  dir: 1 | -1;
  /** Abscisse absolue du début de l’élément le long de la bande du train. */
  a0: number;
  len: number;
  /** Limite de vitesse de l’arête (u/s). */
  vmax: number;
}

export interface EdgeHold {
  edge: number;
  /** Abscisse absolue de la queue à partir de laquelle l’arête est libérée. */
  at: number;
}

export interface NodeHold {
  node: number;
  at: number;
  /** Abscisse absolue du nœud sur la bande. */
  off: number;
  inEdge: number;
  outEdge: number;
}

export type WaitKind = 'none' | 'resource' | 'closed' | 'noroute' | 'decision' | 'hold' | 'timetable' | 'barrier' | 'stall' | 'delay';

export interface Wait {
  kind: WaitKind;
  since: number;
  /** Message affichable ; chaîne vide quand le train n’attend rien. */
  text: Txt;
  blockedBy: number[];
}

export interface TrainStats {
  arrivals: number;
  onTime: number;
  delaySum: number;
  maxDelay: number;
  distance: number;
  paxCarried: number;
}

export interface CarPose {
  x: number;
  y: number;
  /** Cap du véhicule (rad). */
  a: number;
  len: number;
}

export interface Train {
  idx: number;
  spec: TrainSpec;
  stops: string[];
  len: number;
  carLens: number[];
  phase: Phase;
  prevPhase: Phase;
  /** Abscisse de la tête du train sur sa bande. */
  s: number;
  v: number;
  /** Limite d’autorité de mouvement (toujours une position d’arrêt sur une voie d’installation). */
  auth: number;
  tape: TapeElem[];
  edgeHolds: EdgeHold[];
  nodeHolds: NodeHold[];
  stopIdx: number;
  goal: string | null;
  here: string | null;
  hereTrack: number;
  dwellUntil: number;
  departAt: number;
  holdUntil: number;
  holdFeeder: number;
  holdTransfer: number;
  holdChecked: boolean;
  stallUntil: number;
  estopUntil: number;
  load: number;
  gifts: number;
  wait: Wait;
  schedArr: number;
  schedDep: number;
  delay: number;
  predDelay: number;
  eta: number;
  etaAt: number;
  stats: TrainStats;
  deviation: boolean;
  recall: boolean;
  endsAtGoal: boolean;
  /** Arêtes orientées restant à réserver après la bande jusqu’à la voie de destination. */
  route: number[];
  /** Instant à partir duquel le train réclame sa prochaine autorisation (−1 : aucune demande). */
  reqSince: number;
  arrivedAt: number;
  legStart: number;
  /** Embarquement du séjour en cours effectué. */
  boarded: boolean;
  /** Instant de mise en service (renforts). */
  releasedAt: number;
  poseTick: number;
  poses: CarPose[];
}

export type CrossingMode = 'open' | 'closing' | 'closed' | 'opening' | 'failed';

export interface CrossingState {
  idx: number;
  def: Crossing;
  state: CrossingMode;
  since: number;
  /** Position de la barrière : 0 = relevée, 1 = abaissée. */
  arm: number;
  failedUntil: number;
  failDur: number;
  failPending: boolean;
  lastWant: number;
  occupied: boolean;
}

export type IncidentKind = 'snow' | 'block' | 'crossing' | 'stall' | 'surge' | 'delay';

export interface Incident {
  id: number;
  kind: IncidentKind;
  start: number;
  end: number;
  label: Txt;
  edge?: number;
  crossing?: number;
  train?: number;
  facility?: string;
}

export type EventKind = 'info' | 'arrival' | 'decision' | 'incident' | 'deviation' | 'safety' | 'hold';

export interface SimEvent {
  id: number;
  t: number;
  kind: EventKind;
  text: Txt;
  train?: number;
}

export type DecisionKind = 'priority' | 'hold' | 'release';
export type DecisionSource = 'azure' | 'local' | 'timeout' | 'human';
export type FactValue = string | number | boolean;

export interface DecisionOption {
  id: string;
  label: Txt;
  detail: Txt;
  facts: Record<string, FactValue>;
}

export interface OpenDecision {
  id: string;
  serial: number;
  kind: DecisionKind;
  createdAt: number;
  deadline: number;
  place: Txt;
  title: Txt;
  options: DecisionOption[];
  contenders: number[];
  facts: Record<string, FactValue>;
  /** Réponse du contrôleur local déterministe (priorité : identifiant de train ; hold/release : booléen). */
  localAnswer: string | boolean;
  localWhy: Txt;
  sent: boolean;
}

export interface DecisionRecord {
  stepApproval?: 'A' | 'B' | 'local';
  modelVote?: {
    policy: string;
    choice: string;
    options: { id: string; label: Txt; probability: number | null }[];
  };
  id: string;
  kind: DecisionKind;
  t: number;
  place: Txt;
  title: Txt;
  source: DecisionSource;
  /** Réponse effectivement appliquée. */
  applied: string | boolean;
  /** Réponse proposée par le décideur externe, quand elle a été refusée par un garde-fou. */
  proposed: string | boolean | null;
  rejected: boolean;
  reason: Txt;
  /** Phrase rédigée par l’application (pas par le modèle). */
  summary: Txt;
}

export interface Kpi {
  arrivals: number;
  onTime: number;
  delaySum: number;
  maxDelay: number;
  paxCarried: number;
  gifts: number;
  conflicts: number;
  holdKept: number;
  holdMissed: number;
  releases: number;
  bySource: Record<DecisionSource, number>;
  rejections: number;
  violations: number;
  deadlocks: number;
  nearMisses: number;
  deviations: number;
  maxWait: number;
  staleDecisions: number;
}

export interface SeriesPoint {
  t: number;
  punctuality: number;
  meanDelay: number;
  waiting: number;
  active: number;
  conflicts: number;
  /** Arrivées cumulées : tant qu’elles valent 0, ponctualité et retard n’ont pas de mesure. */
  arrivals: number;
}

export interface StationState {
  id: string;
  name: LText;
  waiting: number;
  rate: number;
  surgeUntil: number;
  acc: number;
  served: number;
}

export interface SimOptions {
  seed?: number;
  /** « local » : le contrôleur de secours tranche aussitôt ; « external » : on attend une réponse (Azure). */
  decisionMode?: 'local' | 'external';
  /** Crochet synchrone (tests) : renvoie la réponse à appliquer à une décision ouverte, ou undefined. */
  decisionHook?: (d: OpenDecision) => string | boolean | undefined;
}

export interface TrainRow {
  journey: Journey;
  departures: Departure[];
  lineId: string;
  idx: number;
  id: string;
  name: string;
  cls: TrainClass;
  clsLabel: LText;
  line: LText;
  phase: Phase;
  phaseLabel: Txt;
  here: Txt;
  goal: Txt;
  speed: number;
  load: number;
  capacity: number;
  delay: number;
  predDelay: number;
  schedArr: number;
  predArr: number;
  schedDep: number;
  wait: Txt;
  waitKind: WaitKind;
  track: Txt;
  deviation: boolean;
  punctuality: number;
  arrivals: number;
  spare: boolean;
  colors: { body: string; accent: string; roof: string };
}

export interface StationRow {
  id: string;
  name: LText;
  waiting: number;
  surge: boolean;
  served: number;
  rate: number;
}

export interface CrossingRow {
  id: string;
  name: LText;
  state: CrossingMode;
  arm: number;
}

export interface PanelSnapshot {
  lineArrivals: LineArrivals;
  lines: LineHistory[];
  manualId: string | null;
  allStopped: boolean;
  t: number;
  clock: string;
  trains: TrainRow[];
  stations: StationRow[];
  crossings: CrossingRow[];
  kpi: Kpi;
  punctuality: number;
  meanDelay: number;
  waitingTotal: number;
  activeTrains: number;
  series: SeriesPoint[];
  events: SimEvent[];
  incidents: Incident[];
  openDecisions: OpenDecision[];
  decisions: DecisionRecord[];
  pressure: number;
  pressureSource: 'local' | 'azure';
  snow: boolean;
}
