/**
 * Contrat « Decision » partagé entre navigateur, serveur et moteur.
 *
 * Microsoft-Decision-1.1 n'est PAS un modèle de conversation : on lui envoie un état et des
 * questions typées (choice / score / noul) et il répond par des choix, des scores et des
 * probabilités. Il ne génère aucune justification en texte libre.
 *
 * Référence : https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision
 */

import { t } from '../i18n';
import type { Lang } from '../i18n';
import type { LText } from '../i18n/types';

export const MODEL_NAME = 'Microsoft-Decision-1.1';
export const PROVIDER_ID = 'azure-decision';
export const AZURE_LABEL = 'Azure Decision 1.1';
export const FALLBACK_LABEL: LText = { fr: 'Contrôleur local de secours', en: 'Local fallback controller' };

export const LIMITS = {
  maxQuestions: 8,
  maxOptions: 8,
  minScoreLevels: 2,
  maxScoreLevels: 10,
  maxInstructions: 1200,
  maxCriterion: 400,
  maxLevelLabel: 80,
  maxStateBytes: 12_288,
  questionName: /^[A-Za-z0-9_-]{1,64}$/,
  optionId: /^[A-Za-z0-9_.:-]{1,64}$/,
} as const;

export interface ChoiceQuestion {
  type: 'choice';
  instructions: string;
  criteria: Record<string, string>;
}
export interface ScoreQuestion {
  type: 'score';
  instructions: string;
  /** Niveaux ordonnés du plus bas au plus haut. */
  criteria: string[];
}
export interface NoulQuestion {
  type: 'noul';
  instructions: string;
  criteria?: { true: string; false: string };
}
export type Question = ChoiceQuestion | ScoreQuestion | NoulQuestion;

export interface DecisionRequest {
  state: string | Record<string, unknown>;
  questions: Record<string, Question>;
}

export interface ChoiceAnswer {
  type: 'choice';
  choice: string;
  confidence: number | null;
  probabilities: Record<string, number>;
}
export interface ScoreAnswer {
  type: 'score';
  /** Indice de niveau moyen pondéré par les probabilités (valeur attendue). */
  score: number;
  /** Niveau le plus probable (maximum des probabilités ; à défaut, niveau le plus proche du score). */
  mode: number;
  label: string;
  confidence: number | null;
  probabilities: Record<string, number>;
  legend: string[];
}
export interface NoulAnswer {
  type: 'noul';
  /** Probabilité que l'énoncé soit vrai. */
  noul: number;
}
export type Answer = ChoiceAnswer | ScoreAnswer | NoulAnswer;

export type ErrorKind =
  | 'not_configured'
  | 'invalid_request'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout'
  | 'network'
  | 'invalid_response'
  | 'busy'
  | 'bad_origin'
  | 'internal';

export interface DecisionSuccess {
  ok: true;
  requestId: string | null;
  model: string | null;
  deployment: string | null;
  durationMs: number;
  evaluationTimeMs: number | null;
  usage: { inputTokens: number | null; outputTokens: number | null } | null;
  answers: Record<string, Answer>;
  /** Corps JSON brut renvoyé par Azure, tel quel (aucun secret n'y figure). */
  raw: unknown;
  attempts: number;
}

export interface DecisionFailure {
  ok: false;
  error: { kind: ErrorKind; message: string; retryable: boolean; status?: number };
  durationMs: number;
  attempts?: number;
}
export type DecisionOutcome = DecisionSuccess | DecisionFailure;

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

type Valid<T> = { ok: true; value: T } | { ok: false; message: string };

export function validateRequest(input: unknown, lang: Lang = 'fr'): Valid<DecisionRequest> {
  if (!isRecord(input)) return { ok: false, message: t(lang, 'contract.body') };
  const { state, questions } = input;
  if (typeof state !== 'string' && !isRecord(state)) return { ok: false, message: t(lang, 'contract.stateType') };
  let size = 0;
  try {
    size = utf8Bytes(JSON.stringify(state));
  } catch {
    return { ok: false, message: t(lang, 'contract.stateJson') };
  }
  if (size > LIMITS.maxStateBytes) return { ok: false, message: t(lang, 'contract.stateSize', { max: LIMITS.maxStateBytes, size }) };
  if (!isRecord(questions)) return { ok: false, message: t(lang, 'contract.questionsType') };
  const names = Object.keys(questions);
  if (names.length < 1 || names.length > LIMITS.maxQuestions) return { ok: false, message: t(lang, 'contract.questionCount', { max: LIMITS.maxQuestions }) };
  const out: Record<string, Question> = {};
  for (const name of names) {
    if (!LIMITS.questionName.test(name)) return { ok: false, message: t(lang, 'contract.questionName', { name: name.slice(0, 40) }) };
    const q = questions[name];
    if (!isRecord(q)) return { ok: false, message: t(lang, 'contract.questionObject', { name }) };
    if (typeof q.instructions !== 'string' || q.instructions.length < 1 || q.instructions.length > LIMITS.maxInstructions) {
      return { ok: false, message: t(lang, 'contract.instructions', { name, max: LIMITS.maxInstructions }) };
    }
    if (q.instructions.includes('\u0000')) return { ok: false, message: t(lang, 'contract.nul', { name }) };
    if (q.type === 'choice') {
      if (!isRecord(q.criteria)) return { ok: false, message: t(lang, 'contract.criteriaMap', { name }) };
      const ids = Object.keys(q.criteria);
      if (ids.length < 1 || ids.length > LIMITS.maxOptions) return { ok: false, message: t(lang, 'contract.optionCount', { name, max: LIMITS.maxOptions }) };
      const criteria: Record<string, string> = {};
      for (const id of ids) {
        const d = q.criteria[id];
        if (!LIMITS.optionId.test(id)) return { ok: false, message: t(lang, 'contract.optionId', { name, id: id.slice(0, 40) }) };
        if (typeof d !== 'string' || d.length > LIMITS.maxCriterion) return { ok: false, message: t(lang, 'contract.optionDesc', { name, id }) };
        criteria[id] = d;
      }
      out[name] = { type: 'choice', instructions: q.instructions, criteria };
    } else if (q.type === 'score') {
      if (!Array.isArray(q.criteria) || q.criteria.length < LIMITS.minScoreLevels || q.criteria.length > LIMITS.maxScoreLevels) {
        return { ok: false, message: t(lang, 'contract.levelCount', { name, min: LIMITS.minScoreLevels, max: LIMITS.maxScoreLevels }) };
      }
      const levels: string[] = [];
      for (const l of q.criteria) {
        if (typeof l !== 'string' || l.length < 1 || l.length > LIMITS.maxLevelLabel) return { ok: false, message: t(lang, 'contract.levelLabel', { name }) };
        levels.push(l);
      }
      out[name] = { type: 'score', instructions: q.instructions, criteria: levels };
    } else if (q.type === 'noul') {
      let criteria: NoulQuestion['criteria'];
      if (q.criteria !== undefined) {
        if (!isRecord(q.criteria) || typeof q.criteria.true !== 'string' || typeof q.criteria.false !== 'string' || q.criteria.true.length > LIMITS.maxCriterion || q.criteria.false.length > LIMITS.maxCriterion) {
          return { ok: false, message: t(lang, 'contract.noulCriteria', { name }) };
        }
        criteria = { true: q.criteria.true, false: q.criteria.false };
      }
      out[name] = criteria ? { type: 'noul', instructions: q.instructions, criteria } : { type: 'noul', instructions: q.instructions };
    } else {
      return { ok: false, message: t(lang, 'contract.unknownType', { name }) };
    }
  }
  return { ok: true, value: { state: state as DecisionRequest['state'], questions: out } };
}

function utf8Bytes(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

const inUnit = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= -1e-9 && x <= 1 + 1e-6;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * Analyse tolérante, mais stricte sur ce qui compte : chaque question posée doit avoir une réponse du
 * bon type, un choix doit appartenir aux options proposées, les probabilités sont dans [0, 1], le score
 * reste dans l'échelle, `noul` est une probabilité.
 */
export function normalizeResponse(raw: unknown, request: DecisionRequest, lang: Lang = 'fr'): { ok: true; answers: Record<string, Answer> } | { ok: false; issues: string[] } {
  if (!isRecord(raw) || !isRecord(raw.answers)) return { ok: false, issues: [t(lang, 'contract.noAnswers')] };
  const issues: string[] = [];
  const answers: Record<string, Answer> = {};
  for (const [name, q] of Object.entries(request.questions)) {
    const a = (raw.answers as Record<string, unknown>)[name];
    if (!isRecord(a)) {
      issues.push(t(lang, 'contract.missing', { name }));
      continue;
    }
    if (a.type !== q.type) {
      issues.push(t(lang, 'contract.typeMismatch', { name, got: String(a.type), expected: q.type }));
      continue;
    }
    const confidence = inUnit(a.confidence) ? clamp01(a.confidence) : null;
    if (q.type === 'choice') {
      const options = Object.keys(q.criteria);
      if (typeof a.choice !== 'string' || !options.includes(a.choice)) {
        issues.push(t(lang, 'contract.choiceOut', { name, choice: String(a.choice).slice(0, 40) }));
        continue;
      }
      const probabilities: Record<string, number> = {};
      let bad = false;
      if (isRecord(a.probabilities)) {
        for (const [k, v] of Object.entries(a.probabilities)) {
          if (!options.includes(k) || !inUnit(v)) {
            issues.push(t(lang, 'contract.probInvalid', { name, key: k.slice(0, 40) }));
            bad = true;
            break;
          }
          probabilities[k] = clamp01(v);
        }
      }
      if (bad) continue;
      answers[name] = { type: 'choice', choice: a.choice, confidence, probabilities };
    } else if (q.type === 'score') {
      const n = q.criteria.length;
      if (typeof a.score !== 'number' || !Number.isFinite(a.score) || a.score < -1e-6 || a.score > n - 1 + 1e-6) {
        issues.push(t(lang, 'contract.scoreRange', { name, max: n - 1 }));
        continue;
      }
      const probabilities: Record<string, number> = {};
      let bad = false;
      if (isRecord(a.probabilities)) {
        for (const [k, v] of Object.entries(a.probabilities)) {
          const idx = Number(k);
          if (!Number.isInteger(idx) || idx < 0 || idx >= n || !inUnit(v)) {
            issues.push(t(lang, 'contract.levelProbInvalid', { name, key: k.slice(0, 20) }));
            bad = true;
            break;
          }
          probabilities[String(idx)] = clamp01(v);
        }
      }
      if (bad) continue;
      let mode = Math.min(n - 1, Math.max(0, Math.round(a.score)));
      let best = -1;
      for (const [k, v] of Object.entries(probabilities)) {
        if (v > best) {
          best = v;
          mode = Number(k);
        }
      }
      const legend = Array.isArray(a.legend) && a.legend.every((s) => typeof s === 'string') && a.legend.length === n ? (a.legend as string[]) : q.criteria;
      answers[name] = { type: 'score', score: Math.min(n - 1, Math.max(0, a.score)), mode, label: legend[mode], confidence, probabilities, legend };
    } else {
      if (!inUnit(a.noul)) {
        issues.push(t(lang, 'contract.noulRange', { name }));
        continue;
      }
      answers[name] = { type: 'noul', noul: clamp01(a.noul) };
    }
  }
  return issues.length ? { ok: false, issues } : { ok: true, answers };
}

/** Sondage de disponibilité : requête technique fixe, volontairement indépendante de la langue de l’interface. */
export function probeRequest(): DecisionRequest {
  return {
    state: { check: 'connectivity', note: 'Minimal availability probe of the deployment.' },
    questions: {
      probe: {
        type: 'choice',
        instructions: 'The state is a connectivity check. Pick the option that matches it.',
        criteria: { connectivity_check: 'The state is a connectivity check.', other: 'The state is anything else.' },
      },
    },
  };
}
