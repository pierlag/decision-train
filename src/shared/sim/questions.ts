import { LIMITS } from '../decision/contract';
import type { Answer, ChoiceQuestion, DecisionRequest, NoulQuestion, Question, ScoreQuestion } from '../decision/contract';
import { t, tx } from '../i18n';
import type { Lang } from '../i18n';
import { clockString } from './clock';
import { catchUpContext, matchPolicy, MAX_POLICY, POLICIES, translatePolicy } from './policy';
import { lineHistory } from './lines';
import type { Sim } from './engine';
import { CLASS_LABEL } from './types';
import type { DecisionKind, DecisionRecord, FactValue, OpenDecision, Train, TrainClass } from './types';

/**
 * Traduction de l’état du simulateur en questions typées pour Microsoft Decision 1.1.
 * Le modèle ne génère pas de texte : il répond par un choix, un score ou une probabilité.
 * Les phrases (scénario, instructions, descriptions des options, consigne) sont rédigées dans la langue choisie
 * dans l’interface ; les identifiants et les clés JSON restent identiques dans les deux langues.
 */
export const PRESSURE_QUESTION = 'pressure';
/** Niveaux de la question de tension, du plus calme au plus tendu (la réponse est lue par indice). */
export const PRESSURE_LEVELS: Record<Lang, readonly string[]> = {
  en: ['low', 'medium', 'high'],
  fr: ['faible', 'moyenne', 'forte'],
};

export interface BuildOptions {
  policy?: string;
  maxDecisions?: number;
  includePressure?: boolean;
  /** Joint la consigne même lorsqu’elle est la consigne équilibrée par défaut (comparaison pas à pas). */
  alwaysPolicy?: boolean;
  /** Langue des textes envoyés au modèle ; une consigne issue d’un préréglage est rendue dans cette langue. */
  lang?: Lang;
}

export interface BuiltRequest {
  policy: string;
  lang: Lang;
  request: DecisionRequest;
  /** Identifiants des décisions envoyées ; le nom de la question est l’identifiant de la décision. */
  decisionIds: string[];
  kinds: Record<string, DecisionKind>;
  includesPressure: boolean;
  /** Instant simulé et numéro de pas à l’émission (garde d’état périmé). */
  t: number;
  tick: number;
  arbitrationEpoch: number;
}

const clip = (s: string, n: number): string => (s.length <= n ? s : `${s.slice(0, n - 3)}...`);
const secs = (x: unknown): number => Math.round(Number(x) || 0);
/** Nombre entier en chiffres bruts : le modèle ne doit jamais voir de séparateur de milliers propre à une langue. */
const digits = (x: unknown): string => String(secs(x));
const utf8Length = (s: string): number => new TextEncoder().encode(s).length;

function trainState(sim: Sim, tr: Train): Record<string, unknown> {
  return {
    id: tr.spec.id,
    name: tr.spec.name,
    class: tr.spec.cls,
    lineId: tr.spec.lineId,
    phase: tr.phase,
    at: tr.here,
    goal: tr.goal,
    speed: Math.round(tr.v),
    load: tr.load,
    capacity: tr.spec.capacity,
    ...(tr.spec.cls === 'cargo' ? { giftCrates: tr.gifts } : {}),
    lateSec: secs(Math.max(0, tr.delay)),
    predictedLateSec: secs(Math.max(0, tr.predDelay)),
    wait: tr.wait.kind === 'none' ? null : { kind: tr.wait.kind, sec: secs(sim.t - tr.wait.since) },
  };
}

function incidentTarget(sim: Sim, i: { kind: string; edge?: number; crossing?: number; train?: number; facility?: string }): string | null {
  if (i.kind === 'block' && i.edge !== undefined) return sim.net.edges[i.edge].id;
  if (i.kind === 'crossing' && i.crossing !== undefined) return sim.crossings[i.crossing].def.id;
  if ((i.kind === 'stall' || i.kind === 'delay') && i.train !== undefined) return sim.trains[i.train].spec.id;
  return i.facility ?? null;
}

/** Les faits de la simulation sont neutres (identifiants) : le nom de la gare la plus chargée est rendu dans la langue de la requête. */
function modelFacts(sim: Sim, d: OpenDecision, lang: Lang): Record<string, FactValue> {
  const facts = { ...d.facts };
  if (typeof facts.maxStation === 'string') facts.maxStation = tx(lang, sim.facName(facts.maxStation));
  return facts;
}

function stateOf(sim: Sim, open: OpenDecision[], pressure: boolean, lang: Lang): Record<string, unknown> {
  const state: Record<string, unknown> = {
    scenario: t(lang, 'model.scenario'),
    clock: clockString(sim.t),
    snow: sim.snow,
    trains: sim.trains.map((tr) => trainState(sim, tr)),
    stations: sim.stations.map((s) => ({ id: s.id, name: tx(lang, s.name), waiting: s.waiting, surge: sim.t < s.surgeUntil })),
    incidents: sim.incidents.map((i) => ({ kind: i.kind, remainingSec: secs(Math.max(0, i.end - sim.t)), target: incidentTarget(sim, i) })),
    kpi: {
      onTimePct: Math.round(sim.punctuality()),
      meanDelaySec: secs(sim.meanDelay()),
      waitingPassengers: sim.waitingTotal(),
      runningTrains: sim.trains.filter((tr) => tr.phase === 'running').length,
    },
    decisions: open.map((d) => ({
      id: d.id,
      kind: d.kind,
      place: tx(lang, d.place),
      facts: modelFacts(sim, d, lang),
      options: d.kind === 'priority' ? d.options.map((o) => o.id) : undefined,
    })),
  };
  if (pressure) state.questionHint = t(lang, 'model.pressureHint', { name: PRESSURE_QUESTION });
  return state;
}

function priorityQuestion(sim: Sim, d: OpenDecision, lang: Lang): ChoiceQuestion {
  const criteria: Record<string, string> = {};
  for (const o of d.options) {
    const f = o.facts;
    const train = sim.trains.find((tr) => tr.spec.id === o.id);
    const load = f.class === 'cargo' ? t(lang, 'model.priority.gifts', { n: digits(f.gifts) }) : t(lang, 'model.priority.passengers', { load: digits(f.load), cap: digits(f.capacity) });
    criteria[o.id] = clip(
      t(lang, 'model.priority.option', {
        label: tx(lang, o.label),
        cls: CLASS_LABEL[f.class as TrainClass][lang].toLowerCase(),
        line: train ? tx(lang, train.spec.lineLabel) : String(f.lineId),
        late: digits(f.lateSec),
        waited: digits(f.waitedSec),
        load,
        goal: tx(lang, sim.facName(String(f.goal) || null)),
      }),
      LIMITS.maxCriterion,
    );
  }
  return {
    type: 'choice',
    instructions: clip(t(lang, 'model.priority.instructions', { place: tx(lang, d.place) }), LIMITS.maxInstructions),
    criteria,
  };
}

function holdQuestion(d: OpenDecision, lang: Lang): NoulQuestion {
  const f = d.facts;
  return {
    type: 'noul',
    instructions: clip(
      t(lang, 'model.hold.instructions', {
        train: String(f.train),
        place: tx(lang, d.place),
        transfer: digits(f.transfer),
        feeder: String(f.feeder),
        eta: digits(f.etaSec),
        late: digits(f.departureLateSec),
        budget: digits(f.budget),
      }),
      LIMITS.maxInstructions,
    ),
    criteria: { true: t(lang, 'model.hold.true'), false: t(lang, 'model.hold.false') },
  };
}

function releaseQuestion(sim: Sim, d: OpenDecision, lang: Lang): NoulQuestion {
  const f = d.facts;
  return {
    type: 'noul',
    instructions: clip(
      t(lang, 'model.release.instructions', {
        spare: String(f.spare),
        total: digits(f.waitingTotal),
        max: digits(f.maxWaiting),
        station: tx(lang, sim.facName(String(f.maxStation))),
      }),
      LIMITS.maxInstructions,
    ),
    criteria: { true: t(lang, 'model.release.true'), false: t(lang, 'model.release.false') },
  };
}

function pressureQuestion(lang: Lang): ScoreQuestion {
  return {
    type: 'score',
    instructions: t(lang, 'model.pressure.instructions'),
    criteria: [...PRESSURE_LEVELS[lang]],
  };
}

function questionFor(sim: Sim, d: OpenDecision, lang: Lang): Question | null {
  if (d.kind === 'priority') return d.options.length >= 2 && d.options.length <= LIMITS.maxOptions ? priorityQuestion(sim, d, lang) : null;
  return d.kind === 'hold' ? holdQuestion(d, lang) : releaseQuestion(sim, d, lang);
}

/** Construit la requête pour les décisions ouvertes non encore envoyées (les plus anciennes d’abord). */
export function buildRequest(sim: Sim, opts: BuildOptions = {}): BuiltRequest | null {
  if (sim.manualId || sim.allStopped) return null;
  const lang = opts.lang ?? 'fr';
  const includePressure = opts.includePressure ?? false;
  const requested = opts.policy?.trim() || POLICIES.balanced.text[lang];
  if (requested.length > MAX_POLICY) throw new RangeError(t(lang, 'model.policyTooLong', { max: MAX_POLICY }));
  if (!includePressure && !sim.openDecisions.some(d=>!d.sent)) return null;
  const history = lineHistory(sim.trains);
  /* Un préréglage suit la langue de la requête ; une consigne personnalisée part telle que l’opérateur l’a écrite. */
  const template = translatePolicy(requested, lang);
  const preset = matchPolicy(template);
  const policy = preset === 'catchUp' ? `${template}\n${catchUpContext(history, lang)}` : template;
  const room = Math.max(0, Math.min(opts.maxDecisions ?? 6, LIMITS.maxQuestions - (includePressure ? 1 : 0)));
  const questions: Record<string, Question> = {};
  const picked: OpenDecision[] = [];
  const kinds: Record<string, DecisionKind> = {};
  for (const d of sim.openDecisions) {
    if (d.sent || picked.length >= room) continue;
    const q = questionFor(sim, d, lang);
    if (!q) continue;
    if (opts.alwaysPolicy || preset !== 'balanced') {
      q.instructions += `\n${t(lang, 'model.policyLead')}\n${policy}`;
    }
    questions[d.id] = q;
    kinds[d.id] = d.kind;
    picked.push(d);
  }
  if (picked.length === 0 && !includePressure) return null;
  if (includePressure) questions[PRESSURE_QUESTION] = pressureQuestion(lang);

  let state = stateOf(sim, picked, includePressure, lang);
  state.lineHistory = history.map(l => ({ lineId:l.id, arrivals:l.arrivals, meanDelaySec:l.mean === null ? null : secs(l.mean) }));
  if (utf8Length(JSON.stringify(state)) > LIMITS.maxStateBytes - 400) {
    state = { ...state, stations: undefined, incidents: undefined };
  }
  for (const d of picked) d.sent = true;
  return { policy, lang, request: { state, questions }, decisionIds: picked.map((d) => d.id), kinds, includesPressure: includePressure, t: sim.t, tick: sim.tick, arbitrationEpoch: sim.arbitrationEpoch };
}

export interface AppliedAnswer {
  name: string;
  kind: DecisionKind | 'pressure';
  value: string | boolean | number;
  /** `null` : la décision avait déjà été tranchée localement (délai dépassé) ; la réponse arrive trop tard. */
  record: DecisionRecord | null;
}

/** Applique les réponses du modèle ; les garde-fous du simulateur gardent le dernier mot. */
export function interpret(sim: Sim, built: BuiltRequest, answers: Record<string, Answer>): AppliedAnswer[] {
  if (built.arbitrationEpoch !== sim.arbitrationEpoch || sim.manualId || sim.allStopped) return [];
  const out: AppliedAnswer[] = [];
  for (const id of built.decisionIds) {
    const a = answers[id];
    if (!a) continue;
    const value = a.type === 'choice' ? a.choice : a.type === 'noul' ? a.noul >= 0.5 : a.score;
    const ticket = sim.openDecisions.find(d => d.id === id);
    const record = sim.applyDecision(id, value, 'azure');
    if (record && ticket && a.type !== 'score') {
      record.modelVote = {
        policy: built.policy,
        choice: String(value),
        options: ticket.options.map(o => ({
          id:o.id, label:o.label,
          probability:a.type==='noul' ? (o.id==='true' ? a.noul : 1-a.noul) : a.probabilities[o.id] ?? null,
        })),
      };
    }
    out.push({ name: id, kind: built.kinds[id], value, record });
  }
  const p = answers[PRESSURE_QUESTION];
  if (built.includesPressure && p && p.type === 'score') {
    sim.setPressure(p.score, 'azure');
    out.push({ name: PRESSURE_QUESTION, kind: 'pressure', value: p.score, record: null });
  }
  return out;
}

/** Tranche les décisions ouvertes avec le contrôleur local de secours. */
export function resolveOpenLocally(sim: Sim, source: 'local' | 'timeout' = 'local', onlyIds?: readonly string[]): number {
  let n = 0;
  for (const d of [...sim.openDecisions]) {
    if (onlyIds && !onlyIds.includes(d.id)) continue;
    if (sim.applyDecision(d.id, d.localAnswer, source)) n++;
  }
  return n;
}
