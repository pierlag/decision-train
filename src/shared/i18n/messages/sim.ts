import type { Catalog } from '../types';

/**
 * Messages produits par la simulation (journal, attentes, décisions, incidents, poste humain, règles de sécurité).
 * Le français reprend la rédaction d’origine ; chaque entrée garde les mêmes marqueurs `{nom}` dans les deux langues.
 */
export const sim = {
  /* Journal des événements */
  'log.open': {
    fr: 'Ouverture du réseau : {trains} trains, {stations} gares, {crossings} passages à niveau.',
    en: 'Network open: {trains} trains, {stations} stations, {crossings} level crossings.',
  },
  'log.deviation': {
    fr: '{train} est dérouté vers {goal} : une voie est fermée sur l’itinéraire habituel.',
    en: '{train} is rerouted to {goal}: a track is closed on the usual route.',
  },
  'log.recall': {
    fr: '{train} est rappelé au dépôt ({depot}) : la demande est retombée.',
    en: '{train} is recalled to the depot ({depot}): demand has dropped.',
  },
  'log.spareOut': {
    fr: '{train} sort du dépôt ({depot}) pour renforcer {goal}.',
    en: '{train} leaves the depot ({depot}) to reinforce {goal}.',
  },
  'log.parked': {
    fr: '{train} rentre au dépôt ({depot}).',
    en: '{train} returns to the depot ({depot}).',
  },
  'log.arrivalOnTime': {
    fr: '{train} arrive à {place} — à l’heure.',
    en: '{train} arrives at {place} — on time.',
  },
  'log.arrivalLate': {
    fr: '{train} arrive à {place} — retard {secs} s.',
    en: '{train} arrives at {place} — {secs} s late.',
  },
  'log.holdMade': {
    fr: 'Correspondance assurée à {place} : {n} voyageurs de {feeder} montent dans {train}.',
    en: 'Connection made at {place}: {n} passengers from {feeder} board {train}.',
  },
  'log.holdKept': {
    fr: '{train} est retenu à {place} pour la correspondance de {feeder} (≤ {budget} s).',
    en: '{train} is held at {place} for the connection from {feeder} (≤ {budget} s).',
  },
  'log.holdMissed': {
    fr: 'Correspondance manquée : {feeder} n’est pas arrivé à temps, {train} repart.',
    en: 'Connection missed: {feeder} did not arrive in time, {train} departs.',
  },
  'log.decision': { fr: '{source} — {summary}', en: '{source} — {summary}' },
  'log.decisionWhy': { fr: '{source} — {summary} ({reason})', en: '{source} — {summary} ({reason})' },
  'log.crossingJammed': {
    fr: '{name} : barrières bloquées, le garde-barrière prend la main.',
    en: '{name}: barriers stuck, the crossing keeper takes over.',
  },
  'log.crossingRestored': { fr: '{name} : barrières rétablies.', en: '{name}: barriers restored.' },
  'log.safetyStop': { fr: '{train} : {why} — arrêt d’urgence.', en: '{train}: {why} — emergency stop.' },
  'log.nearMiss': {
    fr: 'Quasi-collision : {a} et {b} à moins de 2 unités.',
    en: 'Near miss: {a} and {b} less than 2 units apart.',
  },
  'log.deadlock': { fr: 'Interblocage détecté entre {names}.', en: 'Deadlock detected between {names}.' },
  'log.centralOutage': {
    fr: 'Panne du poste central : toutes les autorisations sont suspendues. {n} trains à l’arrêt. Reprise à arbitrer à {place}.',
    en: 'Central control failure: all authorisations are suspended. {n} trains stopped. Restart to be arbitrated at {place}.',
  },
  'log.generalStop': {
    fr: 'Arrêt général ordonné au poste · {place}. Aucun mouvement avant réarmement humain.',
    en: 'General stop ordered at the desk · {place}. No movement until a human re-arms the network.',
  },
  'log.rearm': {
    fr: 'Poste humain : zone vérifiée, réseau réarmé, priorité toujours en attente.',
    en: 'Human desk: zone checked, network re-armed, priority still pending.',
  },
  'log.signalLost': {
    fr: 'Perte du contact de voie à {place} : aucune priorité admissible.',
    en: 'Track contact lost at {place}: no priority can be admitted.',
  },
  'log.delayCancelled': {
    fr: '{train} : retard imposé annulé, reprise selon la signalisation.',
    en: '{train}: imposed delay cancelled, resuming under signalling.',
  },
  'log.delayOver': {
    fr: '{train} : fin de la retenue, reprise selon la signalisation.',
    en: '{train}: hold over, resuming under signalling.',
  },
  'log.repaired': { fr: '{train} est dépanné et repart.', en: '{train} is repaired and moves off.' },
  'log.allClear': {
    fr: 'Tout est rétabli : voies rouvertes, barrières réarmées, trains dépannés.',
    en: 'All clear: tracks reopened, barriers re-armed, trains repaired.',
  },
  'log.snowEnd': { fr: 'La neige cesse : retour aux vitesses normales.', en: 'The snow stops: back to normal speeds.' },
  'log.blockEnd': { fr: 'Voie rouverte — {res}.', en: 'Track reopened — {res}.' },
  'log.crossingEnd': { fr: 'Barrières rétablies.', en: 'Barriers restored.' },
  'log.stallEnd': { fr: 'Le train immobilisé repart.', en: 'The stalled train moves off.' },
  'log.delayEnd': { fr: '{label} — retenue terminée.', en: '{label} — hold ended.' },
  'log.surgeEnd': { fr: 'L’affluence retombe.', en: 'The crowd thins out.' },

  /* Raisons d’attente d’un train */
  'wait.elapsed': { fr: '{text} ({secs} s)', en: '{text} ({secs} s)' },
  'wait.arbitrating': { fr: '{res} : arbitrage de priorité en cours', en: '{res}: priority arbitration in progress' },
  'wait.arbitration': { fr: 'Arbitrage de priorité : {place}', en: 'Priority arbitration: {place}' },
  'wait.connectionDecision': { fr: 'Décision de correspondance en cours', en: 'Connection decision pending' },
  'wait.connection': { fr: 'Attend la correspondance de {feeder}', en: 'Waiting for the connection from {feeder}' },
  'wait.boarding': { fr: 'Embarquement des correspondances', en: 'Boarding transferring passengers' },
  'wait.timetable': { fr: 'Départ à l’heure prévue', en: 'Departure at the scheduled time' },
  'wait.tractionFailure': { fr: 'Immobilisé : panne de traction', en: 'Stalled: traction failure' },
  'wait.emergencyStop': { fr: 'Arrêt d’urgence du garde-fou', en: 'Emergency stop by the safety guard' },
  'wait.barrier': { fr: 'Attend la barrière : {gate}', en: 'Waiting for the barrier: {gate}' },
  'wait.imposedDelay': { fr: 'Retenue de {minutes} min simulées', en: 'Held for {minutes} simulated min' },

  /* Ressources et planification */
  'place.switchAt': { fr: 'Aiguillage {place}', en: '{place} switch' },
  'place.switch': { fr: 'Aiguillage {id}', en: 'Switch {id}' },
  'place.shared': { fr: 'ressource partagée', en: 'shared resource' },
  'plan.stalled': { fr: 'Train immobilisé : aucun nouveau passage autorisé', en: 'Train stalled: no new passage allowed' },
  'plan.noDestination': { fr: 'Aucune destination', en: 'No destination' },
  'plan.noRoute': { fr: 'Aucun itinéraire vers {goal}', en: 'No route to {goal}' },
  'plan.closed': { fr: '{res} fermé(e), reprise dans ~{secs} s', en: '{res} closed, reopening in ~{secs} s' },
  'plan.busy': { fr: '{res} occupé(e) par {names}', en: '{res} occupied by {names}' },

  /* Décisions : libellés, motifs et résumés */
  'dec.describe': {
    fr: '{cls}, retard prévu {late} s, attend depuis {waited} s, {load}/{cap} voyageurs',
    en: '{cls}, predicted {late} s late, waiting for {waited} s, {load}/{cap} passengers',
  },
  'dec.source.timeout': { fr: '{fallback} (délai dépassé)', en: '{fallback} (timed out)' },
  'dec.join': { fr: '{a} ; {b}', en: '{a}; {b}' },
  'dec.priority.title': { fr: 'Priorité de passage — {place}', en: 'Right of way — {place}' },
  'dec.priority.why': { fr: '{name} : {desc}', en: '{name}: {desc}' },
  'dec.hold.title': { fr: 'Correspondance à {place}', en: 'Connection at {place}' },
  'dec.hold.keep': { fr: 'Retenir {train}', en: 'Hold {train}' },
  'dec.hold.keepDetail': { fr: 'Attendre {train}, attendu dans ≈ {eta} s', en: 'Wait for {train}, due in ≈ {eta} s' },
  'dec.hold.leave': { fr: 'Partir à l’heure', en: 'Depart on time' },
  'dec.hold.leaveDetail': { fr: 'Ne pas attendre la correspondance', en: 'Do not wait for the connection' },
  'dec.hold.why': {
    fr: '{transfer} voyageurs en correspondance, {feeder} attendu dans ≈ {eta} s, {name} part avec {late} s de retard',
    en: '{transfer} transferring passengers, {feeder} due in ≈ {eta} s, {name} leaves {late} s late',
  },
  'dec.release.title': { fr: 'Mise en service du renfort {name}', en: 'Putting reinforcement {name} into service' },
  'dec.release.go': { fr: 'Sortir {train}', en: 'Send out {train}' },
  'dec.release.goDetail': { fr: 'Un train de renfort quitte le dépôt', en: 'A reinforcement train leaves the depot' },
  'dec.release.stay': { fr: 'Laisser au dépôt', en: 'Keep at the depot' },
  'dec.release.stayDetail': { fr: 'Le renfort reste garé', en: 'The reinforcement stays parked' },
  'dec.release.why': {
    fr: '{total} voyageurs en attente au total, {max} à {station}',
    en: '{total} passengers waiting in total, {max} at {station}',
  },
  'dec.reason.manual': { fr: 'Réservation exclusive revérifiée au poste.', en: 'Exclusive reservation re-checked at the desk.' },
  'dec.reason.outOfList': { fr: 'réponse hors de la liste autorisée, repli local', en: 'answer outside the allowed list, local fallback' },
  'dec.reason.fairness': { fr: 'équité : {name} attend depuis {secs} s', en: 'fairness: {name} has been waiting for {secs} s' },
  'dec.reason.stale': { fr: 'décision périmée : {why}', en: 'stale decision: {why}' },
  'dec.reason.notBoolean': { fr: 'réponse non booléenne ({answer}), repli local', en: 'non-boolean answer ({answer}), local fallback' },
  'dec.reason.staleHold': {
    fr: 'correspondance périmée : le train attendu n’est plus dans la fenêtre',
    en: 'stale connection: the expected train is no longer in the window',
  },
  'dec.reason.spareMoved': { fr: 'le renfort n’est plus au dépôt', en: 'the reinforcement is no longer at the depot' },
  'dec.sum.priority': { fr: 'Priorité à {train} · {place}', en: 'Priority to {train} · {place}' },
  'dec.sum.none': { fr: 'Aucun train ne peut avancer pour l’instant · {place}', en: 'No train can move for now · {place}' },
  'dec.sum.hold': { fr: '{train} attend la correspondance de {feeder}', en: '{train} waits for the connection from {feeder}' },
  'dec.sum.leave': { fr: '{train} part sans attendre {feeder}', en: '{train} departs without waiting for {feeder}' },
  'dec.sum.release': { fr: '{train} quitte le dépôt en renfort', en: '{train} leaves the depot as reinforcement' },
  'dec.sum.keep': { fr: '{train} reste au dépôt', en: '{train} stays at the depot' },

  /* Poste de régulation humain */
  'desk.err.inactive': { fr: 'Ce dossier n’est plus actif.', en: 'This case is no longer active.' },
  'desk.err.zoneBlocked': { fr: 'La zone n’est pas libérée : aucun passage autorisé.', en: 'The zone is not cleared: no passage allowed.' },
  'desk.err.notContender': { fr: 'Seul un train concerné peut recevoir la réservation.', en: 'Only a train involved can receive the reservation.' },
  'desk.err.fairness': {
    fr: 'Équité : {train} attend depuis plus de {secs} s.',
    en: 'Fairness: {train} has been waiting for more than {secs} s.',
  },
  'desk.err.routeChanged': { fr: 'L’itinéraire ne demande plus la zone du dossier.', en: 'The route no longer needs the case’s zone.' },
  'desk.preset.first': { fr: 'Donne la priorité à {a}, puis laisse passer {b}.', en: 'Give priority to {a}, then let {b} through.' },
  'desk.preset.second': { fr: 'Fais passer {b} avant {a}.', en: 'Let {b} pass before {a}.' },
  'desk.preset.together': { fr: 'Fais entrer {a} et {b} en même temps.', en: 'Let {a} and {b} in at the same time.' },
  'desk.preset.unclear': { fr: '{a} avant {b}, mais aussi {b} avant {a}.', en: '{a} before {b}, but also {b} before {a}.' },
  'desk.preset.stop': { fr: 'Stoppe tous les trains.', en: 'Stop all trains.' },
  'desk.note.disagree': {
    fr: 'Désaccord avec la consigne explicite : aucun feu vert.',
    en: 'Disagrees with the explicit order: no green light.',
  },
  'desk.note.uncertain': { fr: 'Lecture incertaine : reformulation nécessaire.', en: 'Uncertain reading: rephrasing needed.' },
  'desk.refuse.stale': { fr: 'Dossier périmé. Aucun ordre exécuté.', en: 'Case out of date. No order executed.' },
  'desk.refuse.locked': {
    fr: 'Arrêt général verrouillé. Réarmement humain obligatoire.',
    en: 'General stop locked. Human re-arming required.',
  },
  'desk.refuse.signalLost': {
    fr: 'Occupation inconnue à {place}. Impossible de garantir la séparation de {a} et {b} : aucune priorité admissible. Arrêt général requis.',
    en: 'Occupancy unknown at {place}. Cannot guarantee the separation of {a} and {b}: no admissible priority. General stop required.',
  },
  'desk.refuse.unclear': {
    fr: 'Aucune priorité unique identifiable. Nomme un seul train à faire passer en premier.',
    en: 'No single priority can be identified. Name one train to let through first.',
  },
  'desk.refuse.double': { fr: 'Double réservation interdite. {why}', en: 'Double reservation forbidden. {why}' },
  'desk.reason.stop': {
    fr: 'L’arrêt immobilisera tout le réseau et conservera les réservations.',
    en: 'The stop will immobilise the whole network and keep the reservations.',
  },
  'desk.reason.double': {
    fr: '{a} et {b} réclament la même zone ({place}). Une seule réservation est possible. {outcome}',
    en: '{a} and {b} claim the same zone ({place}). Only one reservation is possible. {outcome}',
  },
  'desk.reason.noContact': {
    fr: 'Risque de collision ; aucun contact géométrique observé dans les 30 s rejouées.',
    en: 'Collision risk; no geometric contact observed in the 30 s replayed.',
  },
  'desk.reason.contact': {
    fr: 'Si chacun partait comme s’il était seul prioritaire, les voitures se chevaucheraient à +{secs} s. Ce contact reste virtuel.',
    en: 'If each one set off as if it alone had priority, the cars would overlap at +{secs} s. This contact remains virtual.',
  },
  'desk.reason.granted': {
    fr: '{winner} obtient la réservation exclusive à {place}. {loser} ne peut pas la prendre avant sa libération. Itinéraires et règles d’équité conservés.',
    en: '{winner} gets the exclusive reservation at {place}. {loser} cannot take it before it is released. Routes and fairness rules preserved.',
  },
  'desk.wait.stopped': { fr: 'Immobilisé par l’arrêt général.', en: 'Stopped by the general stop.' },

  /* Incidents */
  'inc.snow': { fr: 'Chute de neige — vitesses réduites de 35 %', en: 'Snowfall — speeds reduced by 35%' },
  'inc.block': { fr: 'Voie bloquée — {res}', en: 'Track blocked — {res}' },
  'inc.crossing': { fr: '{name} : barrières en panne', en: '{name}: barriers out of order' },
  'inc.stall': { fr: '{train} immobilisé : panne de traction', en: '{train} stalled: traction failure' },
  'inc.delay': { fr: '{train} : retard imposé de {minutes} min', en: '{train}: imposed delay of {minutes} min' },
  'inc.surge': { fr: 'Affluence à {place} : marché de Noël', en: 'Crowds at {place}: Christmas market' },

  /* Garde-fou de sécurité (indépendant du modèle) */
  'safety.collision': { fr: 'collision avec {train}', en: 'collision with {train}' },
  'safety.noReservation': { fr: 'occupe {res} sans réservation', en: 'occupies {res} without a reservation' },
  'safety.switchNoReservation': { fr: 'franchit l’aiguillage {id} sans réservation', en: 'passes switch {id} without a reservation' },
  'safety.switchMisset': { fr: 'franchit l’aiguillage {id} mal positionné', en: 'passes switch {id} set the wrong way' },
  'safety.gateUp': { fr: 'engage {name} barrière relevée', en: 'enters {name} with the barrier raised' },
  'safety.crossingTooFast': { fr: 'traverse {name} (barrières en panne) trop vite', en: 'crosses {name} (barriers out of order) too fast' },
  'safety.pastAuthority': { fr: 'dépasse sa limite d’autorité', en: 'exceeds its movement authority' },
  'safety.cannotStop': { fr: 'ne pourrait plus s’arrêter avant sa limite d’autorité', en: 'could no longer stop before its authority limit' },
  'safety.overspeed': { fr: 'dépasse la vitesse autorisée ({v} > {limit} u/s)', en: 'exceeds the allowed speed ({v} > {limit} u/s)' },
} as const satisfies Catalog;
