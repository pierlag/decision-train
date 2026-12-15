import { t } from '../i18n';
import { list } from '../i18n/format';
import type { Lang } from '../i18n/lang';
import { LANGS } from '../i18n/lang';
import type { LText } from '../i18n/types';
import { delayBalance } from './lines';
import type { LineHistory } from './lines';

export const MAX_POLICY = 480;

export type PolicyId = 'balanced' | 'freight' | 'catchUp' | 'passengers';

interface Policy {
  label: LText;
  text: LText;
}

/** Consignes d’exemple : chaque préréglage existe dans les deux langues et suit la langue choisie. */
export const POLICIES: Record<PolicyId, Policy> = {
  balanced: {
    label: { fr: 'Équilibre réseau', en: 'Network balance' },
    text: {
      fr: 'Équilibre le retard prévu, l’attente, la classe de service et le nombre de voyageurs sur tout le réseau.',
      en: 'Balance predicted lateness, waiting time, service class and passenger load across the whole network.',
    },
  },
  freight: {
    label: { fr: 'Priorité fret de Noël', en: 'Christmas freight priority' },
    text: {
      fr: 'Maximise le nombre de cadeaux de Noël livrés en gare sur tout le réseau. Donne la priorité aux trains de fret chargés, sans privilégier une ligne en particulier. Si deux convois de fret sont en concurrence, compare les caisses à bord et le temps déjà passé à attendre. Si aucun passage ne facilite une livraison, garde les priorités habituelles. Respecte la signalisation et évite de bloquer durablement les voyageurs.',
      en: 'Maximise the number of Christmas gifts delivered to stations across the whole network. Give priority to loaded freight trains, without favouring any particular line. If two freight trains compete, compare the crates on board and the time already spent waiting. If no passage helps a delivery, keep the usual priorities. Respect the signalling and avoid blocking passengers for long.',
    },
  },
  catchUp: {
    label: { fr: 'Rattrapage par ligne', en: 'Line catch-up' },
    text: {
      fr: 'Réduis les écarts de retard moyen entre lignes. Parmi les options autorisées, privilégie un train de la ligne cible si cela réduit son retard sans bloquer les autres. Sinon, équilibre retard, attente et correspondances.',
      en: 'Reduce the gaps in average delay between lines. Among the allowed options, favour a train of the target line if that reduces its delay without blocking the others. Otherwise, balance delay, waiting time and connections.',
    },
  },
  passengers: {
    label: { fr: 'Correspondances', en: 'Connections' },
    text: {
      fr: 'Privilégie les correspondances des voyageurs. Accepte un retard du fret ou un court maintien en gare si cela évite une correspondance manquée.',
      en: 'Favour passenger connections. Accept a freight delay or a short hold at the station if that avoids a missed connection.',
    },
  },
};

export const POLICY_IDS = Object.keys(POLICIES) as PolicyId[];

/** Consignes de comparaison du cas de référence F1 / F2. */
export const COMPARISON_POLICIES: Record<'first' | 'second', Policy> = {
  first: {
    label: { fr: 'Priorité à F1', en: 'Priority to F1' },
    text: {
      fr: 'Protège l’horaire de F-Hotte-1 (F1). Si F1 fait partie des options de passage, choisis F1 en premier, même si F2 arrive plus tard.',
      en: 'Protect the timetable of F-Hotte-1 (F1). If F1 is among the passage options, choose F1 first, even if F2 arrives later.',
    },
  },
  second: {
    label: { fr: 'Priorité à F2', en: 'Priority to F2' },
    text: {
      fr: 'Protège l’horaire de F-Hotte-2 (F2). Si F2 fait partie des options de passage, choisis F2 en premier, même si F1 arrive plus tard.',
      en: 'Protect the timetable of F-Hotte-2 (F2). If F2 is among the passage options, choose F2 first, even if F1 arrives later.',
    },
  },
};

export const policyText = (id: PolicyId, lang: Lang): string => POLICIES[id].text[lang];
export const policyName = (id: PolicyId, lang: Lang): string => POLICIES[id].label[lang];

const CUSTOM_LABEL: LText = { fr: 'Consigne personnalisée', en: 'Custom instruction' };

/** Préréglage dont le texte correspond exactement (dans n’importe quelle langue). */
export function matchPolicy(text: string): PolicyId | null {
  for (const id of POLICY_IDS) if (LANGS.some((lang) => POLICIES[id].text[lang] === text)) return id;
  return null;
}

/** Comme `matchPolicy`, mais reconnaît aussi la consigne de rattrapage suivie de son contexte chiffré (texte réellement envoyé). */
function matchSent(text: string): PolicyId | null {
  return matchPolicy(text) ?? (LANGS.some((lang) => text.startsWith(`${POLICIES.catchUp.text[lang]}\n`)) ? 'catchUp' : null);
}

/** Libellé d’une consigne : préréglage (dispatch ou comparaison) dans la langue demandée, sinon « personnalisée ». */
export function policyLabel(text: string, lang: Lang): string {
  const id = matchSent(text);
  if (id) return POLICIES[id].label[lang];
  for (const p of Object.values(COMPARISON_POLICIES)) if (LANGS.some((l) => p.text[l] === text)) return p.label[lang];
  return CUSTOM_LABEL[lang];
}

/** Suit la langue : un préréglage est traduit, une consigne personnalisée n’est jamais modifiée. */
export function translatePolicy(text: string, lang: Lang): string {
  const id = matchPolicy(text);
  if (id) return policyText(id, lang);
  for (const p of Object.values(COMPARISON_POLICIES)) if (LANGS.some((l) => p.text[l] === text)) return p.text[lang];
  return text;
}

/** Contexte chiffré de la consigne de rattrapage, calculé sur l’état réel et rédigé dans la langue demandée. */
export function catchUpContext(lines: readonly LineHistory[], lang: Lang = 'fr'): string {
  const { mean, targets, measured } = delayBalance(lines);
  if (measured < 2) return t(lang, 'model.catchUp.noPair');
  if (!targets.length) return t(lang, 'model.catchUp.noGap');
  const names = targets.map((l) => (l.trains.length === 1 && l.trains[0] === l.id ? l.id : `${l.id} (${l.trains.join(', ')})`));
  return t(lang, 'model.catchUp.target', { lines: list(lang, names), own: String(Math.round(targets[0].mean!)), all: String(Math.round(mean!)) });
}
