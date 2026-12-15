import type { Catalog } from '../types';

/**
 * Textes envoyés au modèle Decision (scénario, questions, critères, consigne) et messages de validation du contrat.
 * Les identifiants (options, clés JSON, `true` / `false`) ne sont jamais traduits : seules les phrases le sont.
 */
export const model = {
  /* État envoyé au modèle */
  'model.scenario': {
    fr: 'Simulation de régulation d’un réseau de trains miniatures de Noël. Un pas de temps du réseau simulé.',
    en: 'Christmas toy-railway dispatching simulation. One tick of the simulated network.',
  },
  'model.pressureHint': {
    fr: 'La question « {name} » demande une évaluation globale de la tension sur le réseau.',
    en: 'Question "{name}" asks for an overall assessment of network pressure.',
  },
  'model.policyLead': {
    fr: 'Pour cette décision de régulation, donne la priorité à l’objectif de l’opérateur ci-dessous plutôt qu’aux préférences d’ordonnancement par défaut. N’utilise que les options listées.',
    en: "For this dispatch decision, prioritize the operator's objective below over the default scheduling preferences. Use only the listed options.",
  },

  /* Priorité de passage */
  'model.priority.instructions': {
    fr: 'Plusieurs trains veulent le même tronçon de voie près de {place}. Choisis le seul train qui doit passer en premier ; les autres attendent leur tour. Pondère le retard prévu, le temps déjà passé à attendre, la classe de service (express avant omnibus avant fret), la charge de voyageurs et l’état général du réseau. Réponds uniquement par l’un des identifiants de train listés.',
    en: 'Several trains want the same stretch of track near {place}. Choose the single train that should be cleared first; the others wait their turn. Weigh predicted lateness, time already spent waiting, service class (express before omnibus before freight), passenger load and the overall network state. Answer with one of the listed train ids only.',
  },
  'model.priority.option': {
    fr: '{label} : service {cls} sur {line} ; retard prévu {late} s ; attend déjà depuis {waited} s l’autorisation de passer{load} ; se dirige vers {goal}.',
    en: '{label}: {cls} service on {line}; predicted {late} s late; has already waited {waited} s for clearance{load}; heading to {goal}.',
  },
  'model.priority.gifts': { fr: ' ; transporte {n} caisses de cadeaux', en: '; carries {n} gift crates' },
  'model.priority.passengers': { fr: ' ; transporte {load}/{cap} voyageurs', en: '; carries {load}/{cap} passengers' },

  /* Correspondance */
  'model.hold.instructions': {
    fr: 'Le train {train} est à quai à {place}. Environ {transfer} voyageurs de {feeder} pourraient y monter en correspondance, mais {feeder} est encore à {eta} s. Retenir {train} le retarde (déjà {late} s après son heure de départ) ainsi que les circulations qui le suivent. Faut-il retenir {train} au plus {budget} s ? Vrai signifie retenir pour la correspondance ; faux signifie partir à l’heure.',
    en: 'Train {train} is at the platform in {place}. About {transfer} passengers from {feeder} could transfer to it, but {feeder} is still {eta} s away. Holding delays {train} (already {late} s behind its departure time) and the services behind it. Should {train} be held for at most {budget} s? True means hold for the connection; false means depart on time.',
  },
  'model.hold.true': {
    fr: 'Retenir le train à quai jusqu’à l’arrivée du train de correspondance (attente bornée).',
    en: 'Hold the train at the platform until the feeder arrives (bounded wait).',
  },
  'model.hold.false': {
    fr: 'Partir à l’heure sans attendre la correspondance.',
    en: 'Depart on schedule without waiting for the connection.',
  },

  /* Mise en service du train de renfort */
  'model.release.instructions': {
    fr: 'Le train de réserve {spare} est garé au dépôt. {total} voyageurs attendent sur l’ensemble du réseau ({max} à {station}). Doit-il entrer en service maintenant pour ajouter de la capacité ? Vrai signifie le sortir ; faux signifie le laisser garé.',
    en: 'The spare train {spare} is parked at the depot. {total} passengers are waiting across the network ({max} at {station}). Should it enter service now to add capacity? True means send it out; false means keep it parked.',
  },
  'model.release.true': { fr: 'Mettre le train de réserve en service maintenant.', en: 'Send the spare train into service now.' },
  'model.release.false': { fr: 'Laisser le train de réserve garé au dépôt.', en: 'Keep the spare train parked at the depot.' },

  /* Contexte chiffré de la consigne « Rattrapage par ligne » */
  'model.catchUp.noPair': {
    fr: 'Pas de cible : moins de deux lignes ont enregistré une arrivée.',
    en: 'No target: fewer than two lines have recorded an arrival.',
  },
  'model.catchUp.noGap': {
    fr: 'Pas de cible : les lignes mesurées ont le même retard moyen à la seconde près.',
    en: 'No target: the measured lines have the same average delay to the second.',
  },
  'model.catchUp.target': {
    fr: 'Cible : {lines}. Retard moyen : {own} s, contre {all} s sur le réseau depuis le début.',
    en: 'Target: {lines}. Average delay: {own} s, against {all} s across the network since the start.',
  },

  /* Tension globale du réseau */
  'model.pressure.instructions': {
    fr: 'Évalue la tension globale actuelle sur le réseau à partir de l’état : voyageurs en attente dans les gares, retard des trains, incidents et neige. Faible : réseau calme ; moyenne : chargé mais gérable ; forte : gares bondées ou perturbation grave.',
    en: 'Rate the current overall pressure on the network from the state: passengers waiting in stations, train lateness, incidents and snow. Low is calm, medium is busy but manageable, high means crowded stations or serious disruption.',
  },

  /* Comparaison de deux consignes (mode pas à pas) */
  'model.verdict.option': {
    fr: 'Consigne {id} : « {prompt} ». Avec cette consigne, Decision a recommandé : {action}.',
    en: 'Instruction {id}: "{prompt}". Under it, Decision recommended: {action}.',
  },
  'model.verdict.instructions': {
    fr: 'Le réseau est en pause sur la décision en attente {id} ({title}) à {place}. Deux consignes d’opérateur ont été essayées sur cet état exact et chacune a conduit Decision à recommander une action. Choisis la consigne dont l’action résultante sert le mieux l’ensemble du réseau maintenant : garder chaque train en sécurité, minimiser les retards total et maximal, faire avancer les voyageurs et les correspondances et livrer les caisses de cadeaux de Noël. Réponds uniquement A ou B.',
    en: 'The network is paused on pending decision {id} ({title}) at {place}. Two operator instructions were tested on this exact state and each led Decision to recommend an action. Choose the instruction whose resulting action best serves the whole network right now: keep every train safe, minimize total and maximum lateness, keep passengers and connections moving and deliver Christmas gift crates. Answer A or B only.',
  },
  'model.impact.instructions': {
    fr: 'Prédis l’effet sur le retard global du réseau pendant les prochaines minutes simulées si la décision en attente {id} à {place} est tranchée ainsi : {action}.',
    en: 'Predict the effect on overall network lateness over the next few simulated minutes if pending decision {id} at {place} is settled with: {action}.',
  },

  /* Ordre libre du poste humain (classification d’intention) */
  'model.intent.instructions': {
    fr: 'Classe l’ordre de l’opérateur (rédigé en français ou en anglais) concernant ces deux trains miniatures. Identifie la priorité voulue, pas ce qui serait sûr ou optimal. Deux priorités incompatibles, des trains inconnus, des actions non prises en charge ou l’absence d’instruction claire correspondent à « unclear ».',
    en: 'Classify the operator’s order (written in French or English) about these two toy trains. Identify their intended precedence, not what would be safe or optimal. Two incompatible precedences, unknown trains, unsupported actions, or no clear instruction mean unclear.',
  },
  'model.intent.first': { fr: 'Seul {a} passe en premier ; {b} attend.', en: 'Only {a} first; {b} waits.' },
  'model.intent.second': { fr: 'Seul {b} passe en premier ; {a} attend.', en: 'Only {b} first; {a} waits.' },
  'model.intent.together': {
    fr: 'Les deux entrent simultanément sur la voie partagée.',
    en: 'Both enter the shared track simultaneously.',
  },
  'model.intent.unclear': {
    fr: 'Instruction contradictoire, absente ou non prise en charge.',
    en: 'Conflicting, missing or unsupported instruction.',
  },
  'model.intent.stop': { fr: 'Arrêter tous les trains du réseau.', en: 'Halt all trains on the network.' },

  /* Validation du contrat de requête (erreurs affichées à l’utilisateur) */
  'model.policyTooLong': { fr: 'Consigne limitée à {max} caractères.', en: 'Instruction limited to {max} characters.' },
  'contract.body': { fr: 'Le corps doit être un objet JSON avec « state » et « questions ».', en: 'The body must be a JSON object with “state” and “questions”.' },
  'contract.stateType': { fr: '« state » doit être un objet ou une chaîne.', en: '“state” must be an object or a string.' },
  'contract.stateJson': { fr: '« state » n’est pas sérialisable en JSON.', en: '“state” cannot be serialised to JSON.' },
  'contract.stateSize': { fr: '« state » dépasse {max} octets ({size}).', en: '“state” exceeds {max} bytes ({size}).' },
  'contract.questionsType': { fr: '« questions » doit être un objet nommé.', en: '“questions” must be a named object.' },
  'contract.questionCount': { fr: 'Entre 1 et {max} questions sont attendues.', en: 'Between 1 and {max} questions are expected.' },
  'contract.questionName': { fr: 'Nom de question invalide : « {name} ».', en: 'Invalid question name: “{name}”.' },
  'contract.questionObject': { fr: 'La question « {name} » doit être un objet.', en: 'Question “{name}” must be an object.' },
  'contract.instructions': {
    fr: 'Instructions invalides pour « {name} » (1 à {max} caractères).',
    en: 'Invalid instructions for “{name}” (1 to {max} characters).',
  },
  'contract.nul': { fr: 'Caractère NUL interdit dans « {name} ».', en: 'NUL character not allowed in “{name}”.' },
  'contract.criteriaMap': {
    fr: '« {name} » : criteria doit associer chaque option à une description.',
    en: '“{name}”: criteria must map each option to a description.',
  },
  'contract.optionCount': { fr: '« {name} » : 1 à {max} options attendues.', en: '“{name}”: 1 to {max} options expected.' },
  'contract.optionId': { fr: '« {name} » : identifiant d’option invalide « {id} ».', en: '“{name}”: invalid option id “{id}”.' },
  'contract.optionDesc': { fr: '« {name} » : description invalide pour « {id} ».', en: '“{name}”: invalid description for “{id}”.' },
  'contract.levelCount': { fr: '« {name} » : {min} à {max} niveaux attendus.', en: '“{name}”: {min} to {max} levels expected.' },
  'contract.levelLabel': { fr: '« {name} » : libellé de niveau invalide.', en: '“{name}”: invalid level label.' },
  'contract.noulCriteria': { fr: '« {name} » : criteria.true / criteria.false invalides.', en: '“{name}”: invalid criteria.true / criteria.false.' },
  'contract.unknownType': { fr: '« {name} » : type inconnu (choice, score ou noul).', en: '“{name}”: unknown type (choice, score or noul).' },
  'contract.noAnswers': { fr: 'La réponse ne contient pas d’objet « answers ».', en: 'The response does not contain an “answers” object.' },
  'contract.missing': { fr: 'Réponse manquante pour « {name} ».', en: 'Missing answer for “{name}”.' },
  'contract.typeMismatch': { fr: '« {name} » : type {got} reçu, {expected} attendu.', en: '“{name}”: received type {got}, expected {expected}.' },
  'contract.choiceOut': { fr: '« {name} » : choix « {choice} » hors des options proposées.', en: '“{name}”: choice “{choice}” is outside the offered options.' },
  'contract.probInvalid': { fr: '« {name} » : probabilité invalide pour « {key} ».', en: '“{name}”: invalid probability for “{key}”.' },
  'contract.scoreRange': { fr: '« {name} » : score hors de l’échelle 0–{max}.', en: '“{name}”: score outside the 0–{max} scale.' },
  'contract.levelProbInvalid': {
    fr: '« {name} » : probabilité invalide pour le niveau « {key} ».',
    en: '“{name}”: invalid probability for level “{key}”.',
  },
  'contract.noulRange': { fr: '« {name} » : la probabilité « noul » doit être dans [0, 1].', en: '“{name}”: the “noul” probability must be within [0, 1].' },
} as const satisfies Catalog;
