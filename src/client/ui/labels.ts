import type { ErrorKind, ScoreAnswer } from '../../shared/decision/contract';
import type { Lang, LText } from '../../shared/i18n';
import { IMPACT_LABEL, isImpactLegend } from '../../shared/sim/comparison';
import { PRESSURE_LEVELS } from '../../shared/sim/questions';
import type { ProviderState } from '../api';
import type { DecisionKind, DecisionSource, EventKind, IncidentKind, Phase } from '../../shared/sim/types';
import type { Tone } from './common';

const lt = (fr: string, en: string): LText => ({ fr, en });

export const ERROR_LABEL: Record<ErrorKind, LText> = {
  not_configured: lt('Azure non configuré', 'Azure not configured'),
  invalid_request: lt('Requête refusée par le serveur local', 'Request rejected by the local server'),
  unauthorized: lt('Identifiants refusés (401)', 'Credentials rejected (401)'),
  forbidden: lt('Accès refusé (403)', 'Access denied (403)'),
  not_found: lt('Déploiement introuvable (404)', 'Deployment not found (404)'),
  rate_limited: lt('Quota atteint (429)', 'Quota reached (429)'),
  unavailable: lt('Service Azure indisponible', 'Azure service unavailable'),
  timeout: lt('Délai dépassé', 'Timed out'),
  network: lt('Réseau injoignable', 'Network unreachable'),
  invalid_response: lt('Réponse inexploitable', 'Unusable response'),
  busy: lt('Serveur local occupé', 'Local server busy'),
  bad_origin: lt('Origine refusée', 'Origin rejected'),
  internal: lt('Erreur interne du serveur local', 'Local server internal error'),
};

/** Que faire ensuite : chaque erreur affichée dit comment s’en sortir. */
export const ERROR_HINT: Record<ErrorKind, LText> = {
  not_configured: lt(
    'Renseignez AZURE_ENDPOINT et DEPLOYMENT_NAME dans le fichier .env, puis redémarrez le serveur (voir le README).',
    'Set AZURE_ENDPOINT and DEPLOYMENT_NAME in the .env file, then restart the server (see the README).',
  ),
  invalid_request: lt(
    'Le serveur local a refusé la requête avant tout envoi : consultez l’onglet Technique pour le détail.',
    'The local server rejected the request before sending anything: see the Technical tab for details.',
  ),
  unauthorized: lt(
    'Vérifiez la clé d’API, ou reconnectez-vous avec « az login » si l’authentification passe par Microsoft Entra ID.',
    'Check the API key, or sign in again with “az login” if authentication goes through Microsoft Entra ID.',
  ),
  forbidden: lt(
    'Le compte n’a pas accès à la ressource : le rôle « Cognitive Services User » est requis.',
    'The account has no access to the resource: the “Cognitive Services User” role is required.',
  ),
  not_found: lt(
    'Vérifiez DEPLOYMENT_NAME et l’hôte de la ressource : le déploiement Microsoft-Decision-1.1 doit exister.',
    'Check DEPLOYMENT_NAME and the resource host: the Microsoft-Decision-1.1 deployment must exist.',
  ),
  rate_limited: lt(
    'Quota atteint : le contrôleur local prend le relais et Azure sera retenté après une courte pause.',
    'Quota reached: the local controller takes over and Azure will be retried after a short pause.',
  ),
  unavailable: lt(
    'Azure ne répond pas correctement : le contrôleur local tranche en attendant, Azure sera retenté.',
    'Azure is not responding properly: the local controller decides in the meantime, Azure will be retried.',
  ),
  timeout: lt('Azure a mis trop de temps : le contrôleur local a tranché à sa place.', 'Azure took too long: the local controller decided in its place.'),
  network: lt(
    'Le serveur local n’a pas pu joindre Azure : vérifiez la connexion réseau et le proxy.',
    'The local server could not reach Azure: check the network connection and the proxy.',
  ),
  invalid_response: lt(
    'La réponse d’Azure ne respecte pas le format attendu : elle n’a pas été utilisée.',
    'Azure’s response does not match the expected format: it was not used.',
  ),
  busy: lt('Trop de requêtes simultanées : la prochaine partira dès que possible.', 'Too many simultaneous requests: the next one will go out as soon as possible.'),
  bad_origin: lt(
    'Le serveur local n’accepte que les requêtes de cette page, ouverte depuis 127.0.0.1.',
    'The local server only accepts requests from this page, opened from 127.0.0.1.',
  ),
  internal: lt('Consultez la console du serveur local pour le détail.', 'See the local server console for details.'),
};

export const PROVIDER_STATE: Record<ProviderState, { text: LText; tone: Tone }> = {
  not_configured: { text: lt('Non configuré', 'Not configured'), tone: 'warn' },
  unverified: { text: lt('Configuré, pas encore vérifié', 'Configured, not yet verified'), tone: 'neutral' },
  ready: { text: lt('Opérationnel', 'Operational'), tone: 'good' },
  degraded: { text: lt('Dégradé', 'Degraded'), tone: 'warn' },
  unavailable: { text: lt('Indisponible', 'Unavailable'), tone: 'bad' },
};

export const AUTH_LABEL: Record<string, LText> = {
  'api-key': lt('Clé d’API (gardée côté serveur)', 'API key (kept server-side)'),
  'entra-default': lt('Microsoft Entra ID (identifiants par défaut)', 'Microsoft Entra ID (default credentials)'),
  'entra-cli': lt('Microsoft Entra ID (Azure CLI)', 'Microsoft Entra ID (Azure CLI)'),
  none: lt('Aucune', 'None'),
};

export const SOURCE_LABEL: Record<DecisionSource, LText> = {
  azure: lt('Azure', 'Azure'),
  local: lt('Secours', 'Fallback'),
  timeout: lt('Délai', 'Timeout'),
  human: lt('Humain', 'Human'),
};
export const SOURCE_TONE: Record<DecisionSource, Tone> = { azure: 'azure', local: 'fallback', timeout: 'warn', human: 'brass' };

export const DECISION_KIND: Record<DecisionKind | 'pressure', LText> = {
  priority: lt('Priorité de passage', 'Right of way'),
  hold: lt('Correspondance', 'Connection'),
  release: lt('Train de renfort', 'Reinforcement train'),
  pressure: lt('Pression du réseau', 'Network pressure'),
};

export const INCIDENT_LABEL: Record<IncidentKind, LText> = {
  snow: lt('Neige', 'Snow'),
  block: lt('Voie bloquée', 'Blocked track'),
  crossing: lt('Passage en panne', 'Crossing failure'),
  stall: lt('Train en panne', 'Train breakdown'),
  delay: lt('Retard imposé', 'Imposed delay'),
  surge: lt('Affluence', 'Crowds'),
};

export const EVENT_LABEL: Record<EventKind, LText> = {
  info: lt('Info', 'Info'),
  arrival: lt('Arrivée', 'Arrival'),
  decision: lt('Décision', 'Decision'),
  incident: lt('Incident', 'Incident'),
  deviation: lt('Déviation', 'Diversion'),
  safety: lt('Sécurité', 'Safety'),
  hold: lt('Attente', 'Wait'),
};

export const EVENT_TONE: Record<EventKind, Tone> = {
  info: 'neutral',
  arrival: 'good',
  decision: 'ice',
  incident: 'bad',
  deviation: 'warn',
  safety: 'brass',
  hold: 'ice',
};

export const PHASE_TONE: Record<Phase, Tone> = {
  parked: 'neutral',
  dwell: 'ice',
  ready: 'ice',
  waiting: 'warn',
  running: 'good',
  stalled: 'bad',
};

/** Niveau `index` d’une échelle de score, dans la langue de l’interface : les échelles connues (pression, impact) sont traduites par indice. */
export function levelAt(legend: readonly string[], index: number, lang: Lang): string {
  const same = (levels: readonly string[]): boolean => levels.length === legend.length && levels.every((l, i) => l === legend[i]);
  if (Object.values(PRESSURE_LEVELS).some(same)) return PRESSURE_LEVELS[lang][index] ?? legend[index] ?? String(index);
  if (isImpactLegend(legend)) return IMPACT_LABEL[index]?.[lang] ?? legend[index] ?? String(index);
  return legend[index] ?? String(index);
}

/** Niveau le plus probable d’une réponse de score, dans la langue de l’interface. */
export const levelLabel = (answer: ScoreAnswer, lang: Lang): string => levelAt(answer.legend, answer.mode, lang);
