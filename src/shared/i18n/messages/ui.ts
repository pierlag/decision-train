import type { Catalog } from '../types';

/** Textes de l’interface (barre, onglets, panneaux, carte, poste humain, pas à pas). */
export const ui = {
  /* Pas à pas : erreurs internes de comparaison */
  'step.err.reference': { fr: 'Cas de référence F1 / F2 indisponible.', en: 'Reference case F1 / F2 unavailable.' },
  'step.err.question': { fr: 'Question de comparaison indisponible.', en: 'Comparison question unavailable.' },
  'step.err.replay': { fr: 'Ce choix ne peut pas être rejoué.', en: 'This choice cannot be replayed.' },
  /* Application et document */
  'app.title': { fr: 'Le Réseau de Noël — Decision Rail', en: 'The Christmas Railway — Decision Rail' },
  'app.name': { fr: 'Le Réseau de Noël', en: 'The Christmas Railway' },
  'app.description': {
    fr: 'Un réseau de trains électriques de Noël, aiguillé en direct par Azure Decision 1.1, avec un contrôleur local de secours et des garde-fous de sécurité indépendants du modèle.',
    en: 'A Christmas electric toy-train network, dispatched live by Azure Decision 1.1, with a local fallback controller and safety guards that are independent of the model.',
  },
  'app.region': { fr: 'Simulateur ferroviaire', en: 'Railway simulator' },
  'app.mapRegion': { fr: 'Carte du réseau', en: 'Network map' },
  'app.sideRegion': { fr: 'Tableaux de bord', en: 'Dashboards' },
  'lang.label': { fr: 'Langue', en: 'Language' },

  /* Barre du haut */
  'top.clockAria': { fr: 'Heure du réseau : {clock}', en: 'Network time: {clock}' },
  'top.snow': { fr: 'Neige', en: 'Snow' },
  'top.allStopped': { fr: 'Arrêt général', en: 'General stop' },
  'top.arbitrationRequired': { fr: 'Arbitrage requis', en: 'Arbitration required' },
  'top.seeDecision': { fr: 'Voir la décision', en: 'See the decision' },
  'top.pause': { fr: 'Pause', en: 'Pause' },
  'top.resume': { fr: 'Reprendre', en: 'Resume' },
  'top.speedGroup': { fr: 'Vitesse de la simulation', en: 'Simulation speed' },
  'top.speedAria': { fr: 'Vitesse ×{n}', en: 'Speed ×{n}' },
  'top.resetTitle': {
    fr: 'Remet le réseau à 17:00:00 avec la même graine : le scénario se rejoue à l’identique',
    en: 'Resets the network to 17:00:00 with the same seed: the scenario replays identically',
  },
  'top.reset': { fr: 'Recommencer', en: 'Restart' },

  /* Onglets */
  'tab.network': { fr: 'Réseau', en: 'Network' },
  'tab.trains': { fr: 'Trains', en: 'Trains' },
  'tab.board': { fr: 'Horaires', en: 'Timetable' },
  'tab.decisions': { fr: 'Décisions', en: 'Decisions' },
  'tab.technical': { fr: 'Technique', en: 'Technical' },
  'tab.incidents': { fr: 'Incidents', en: 'Incidents' },
  'tabs.aria': { fr: 'Tableaux de bord', en: 'Dashboards' },
  'tabs.countAria': { fr: '{n} en cours', en: '{n} in progress' },

  /* Carte : incidents, vue, train choisi, notifications */
  'dock.aria': { fr: 'Incidents à déclencher', en: 'Incidents to trigger' },
  'dock.active': { fr: ' (en cours)', en: ' (active)' },
  'dock.restore': { fr: 'Tout rétablir', en: 'Restore all' },
  'dock.restoreTitle': { fr: 'Termine tous les incidents en cours', en: 'Ends all current incidents' },
  'dock.hint.snow': { fr: 'Chute de neige : vitesses réduites de 35 % pendant 90 s', en: 'Snowfall: speeds reduced by 35% for 90 s' },
  'dock.hint.block': { fr: 'Ferme un tronçon aux nouvelles réservations pendant 70 s', en: 'Closes a section to new reservations for 70 s' },
  'dock.hint.crossing': {
    fr: 'Les barrières d’un passage à niveau restent baissées : le garde-barrière prend la main',
    en: 'A level crossing’s barriers stay down: the crossing keeper takes over',
  },
  'dock.hint.stall': { fr: 'Immobilise un train en marche pendant 45 à 70 s', en: 'Stops a running train for 45 to 70 s' },
  'dock.hint.surge': {
    fr: 'Marché de Noël : afflux de voyageurs dans une gare pendant 90 s',
    en: 'Christmas market: a rush of passengers at a station for 90 s',
  },
  'view.aria': { fr: 'Affichage de la carte', en: 'Map view' },
  'view.zoomIn': { fr: 'Zoom avant', en: 'Zoom in' },
  'view.zoomInTitle': { fr: 'Zoom avant (+)', en: 'Zoom in (+)' },
  'view.zoomOut': { fr: 'Zoom arrière', en: 'Zoom out' },
  'view.zoomOutTitle': { fr: 'Zoom arrière (−)', en: 'Zoom out (−)' },
  'view.fit': { fr: 'Cadrer tout le réseau', en: 'Fit the whole network' },
  'view.fitTitle': { fr: 'Tout le réseau (0)', en: 'Whole network (0)' },
  'view.follow': { fr: 'Suivre le train choisi', en: 'Follow the selected train' },
  'view.tags': { fr: 'Étiquettes des trains', en: 'Train labels' },
  'view.tagsTitle': { fr: 'Afficher ou masquer les étiquettes des trains', en: 'Show or hide train labels' },
  'sel.aria': { fr: 'Train choisi : {name}', en: 'Selected train: {name}' },
  'sel.follow': { fr: 'Suivre ce train', en: 'Follow this train' },
  'sel.center': { fr: 'Centrer sur ce train', en: 'Center on this train' },
  'sel.deselect': { fr: 'Désélectionner le train', en: 'Deselect the train' },
  'sel.deselectTitle': { fr: 'Désélectionner', en: 'Deselect' },
  'toast.dismiss': { fr: 'Masquer', en: 'Dismiss' },
  'toast.awaitChoice': {
    fr: 'Réseau en pause : confirme la décision ou repasse en mode Auto avant de modifier les incidents.',
    en: 'Network paused: confirm the decision or switch back to Auto mode before changing incidents.',
  },
  'toast.suspended': {
    fr: 'Réseau suspendu : terminez d’abord l’arbitrage au poste.',
    en: 'Network suspended: finish the arbitration at the desk first.',
  },
  'toast.restoreNeedsDesk': {
    fr: 'Le rétablissement du réseau nécessite une décision au poste.',
    en: 'Restoring the network requires a decision at the desk.',
  },
  'toast.pickTrain': {
    fr: 'Choisissez d’abord un train sur la carte ou dans l’onglet Trains.',
    en: 'First pick a train on the map or in the Trains tab.',
  },
  'toast.refused.snow': { fr: 'La neige est déjà à son maximum.', en: 'The snow is already at its maximum.' },
  'toast.refused.block': {
    fr: 'Aucun tronçon ne peut être bloqué pour l’instant : tous sont déjà fermés.',
    en: 'No section can be blocked right now: all are already closed.',
  },
  'toast.refused.crossing': {
    fr: 'Aucun passage à niveau disponible : ils sont déjà en panne ou sur le point de l’être.',
    en: 'No level crossing available: they are already out of order or about to be.',
  },
  'toast.refused.stall': {
    fr: 'Aucun train en marche à immobiliser pour l’instant. Réessayez dans un instant.',
    en: 'No running train to stop right now. Try again in a moment.',
  },
  'toast.refused.delay': {
    fr: 'Retenue impossible : choisissez un train en service, non immobilisé, et une durée de 5, 10 ou 30 min.',
    en: 'Cannot hold: pick a train in service that is not stalled, and a duration of 5, 10 or 30 min.',
  },
  'toast.refused.surge': { fr: 'Toutes les gares connaissent déjà une affluence.', en: 'Every station already has a crowd.' },
  'toast.accepted.snow': { fr: 'Chute de neige : vitesses réduites de 35 %.', en: 'Snowfall: speeds reduced by 35%.' },
  'toast.accepted.block': { fr: 'Tronçon fermé aux nouvelles réservations.', en: 'Section closed to new reservations.' },
  'toast.accepted.crossing': {
    fr: 'Barrières bloquées : le garde-barrière prend la main.',
    en: 'Barriers stuck: the crossing keeper takes over.',
  },
  'toast.accepted.stall': { fr: 'Un train est immobilisé.', en: 'A train is stalled.' },
  'toast.accepted.surge': {
    fr: 'Affluence à la gare : le marché de Noël attire du monde.',
    en: 'Crowds at the station: the Christmas market draws people.',
  },
  'toast.allClear': { fr: 'Tout est rétabli.', en: 'All clear.' },
  'toast.noIncident': { fr: 'Aucun incident en cours.', en: 'No incident in progress.' },
  'toast.noDelay': { fr: 'Aucun retard imposé en cours.', en: 'No imposed delay in progress.' },
  'toast.delaysCancelled': {
    fr: { one: 'Retard imposé annulé.', other: '{n} retards imposés annulés.' },
    en: { one: 'Imposed delay cancelled.', other: '{n} imposed delays cancelled.' },
  },
  'toast.restarted': { fr: 'Simulation relancée (graine {seed}).', en: 'Simulation restarted (seed {seed}).' },
} as const satisfies Catalog;
