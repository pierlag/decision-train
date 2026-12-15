# Le modèle : des questions typées, pas un chat

[English](MODEL.md) · Français

Ce document explique ce que l'application demande à **Microsoft-Decision-1.1**, ce que le modèle renvoie, et ce que l'application en fait. Source de référence pour l'API : la [documentation Learn de Microsoft Decision dans Foundry Models](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision).

> Les extraits JSON ci-dessous sont des **requêtes produites par le moteur** de la maquette (graine 1, interface en français). Le contrat est testé hors ligne avec un faux Azure ; la connexion, les consignes du poste et les exemples de consignes ont aussi été exercés sur un déploiement réel, dans les deux langues (voir [Langue des requêtes](#langue-des-requêtes)).

## Langue des requêtes

La langue de l’interface (français par défaut, ou anglais ; voir le [README](../README.fr.md#langues)) décide de la langue de tout ce que l’application rédige **pour le modèle** : la phrase de scénario et les noms de lieux dans `state`, les `instructions` de chaque question, les descriptions des `criteria`, les niveaux de score (`faible` / `moyenne` / `forte` ou `low` / `medium` / `high`) et les consignes d’exemple (« métaprompts »). La requête est construite à l’envoi, dans la langue choisie à cet instant.

Ce qui n’est **pas** traduit : les identifiants (`d0001`, `F1`, codes de ligne), les noms de trains (`O-Flocon`, `E-Comète`, `F-Hotte-1`, `R-Lutin`…), les clés des réponses (`choice`, `true` / `false`, `first` / `second` / `together` / `unclear` / `stop`) et tous les nombres. L’application lit un `choice` par son identifiant et un `score` par son **indice** dans la liste de niveaux : traduire une description ou un libellé de niveau ne peut donc jamais changer la façon dont une réponse est interprétée.

- Une consigne **personnalisée** est envoyée exactement comme saisie, quelle que soit la langue de l’interface. Une consigne **d’exemple** est envoyée dans la langue courante.
- Changer de langue n’agit que sur les requêtes *suivantes*. Un échange déjà envoyé garde la langue dans laquelle il est parti ; l’onglet Technique le montre tel qu’il a quitté le navigateur.
- Les règles de sécurité, les réservations et les validateurs sont déterministes et ne dépendent d’aucune langue.

Ce qui a été vérifié sur le déploiement réel (le même déploiement de démonstration pour les deux langues ; petits échantillons, pas un banc d’essai) :

| Contrôle | Français | Anglais |
|---|---|---|
| Conflit de référence F1 / F2 avec des consignes opposées (« Priorité à F1 » puis « Priorité à F2 »), 3 appels chacune | 6/6 choix conformes à la consigne | 6/6 choix conformes à la consigne |
| Phrases du poste (`intent` : premier, second, ensemble, contradictoire, arrêt) | 5/5 | 5/5 |
| Troisième appel (`verdict` + `impact_A` / `impact_B`) | réponse valide | réponse valide |

Une autre formulation, une consigne en langues mêlées ou un autre déploiement peuvent se comporter autrement : l’application ne s’appuie jamais sur le seul modèle (voir [Comment l'application lit les réponses](#comment-lapplication-lit-les-réponses)).

## Consigne de l’aiguilleur

Les arbitrages ordinaires restent automatiques. Seule la panne générale du poste central ouvre un dossier de reprise humaine.

Le poste envoie la phrase telle que saisie (en français ou en anglais), les deux trains et la zone commune. La question `intent` demande ce que l’opérateur a voulu dire, pas ce qui est sûr : `first`, `second`, `together`, `unclear` ou `stop`. Par exemple, « Fais entrer F1 et F2 en même temps » (ou « Let F1 and F2 in at the same time ») a donné `together` sur le déploiement réel. C’est une bonne interprétation **et un ordre de passage refusé** : les deux trains réclament la même réservation. Le pourcentage à l’écran porte sur l’interprétation du texte, pas sur la probabilité d’un accident.

Le simulateur fournit séparément le motif, la trajectoire et, si elle est observée, l’heure du contact virtuel. Une contradiction ou un désaccord sur la priorité ne donne pas de feu vert. Sans lecture explicite, une probabilité absente ou inférieure à 70 % nécessite une reformulation. En secours, seules les consignes reconnues localement sont interprétées. Même un ordre admissible nécessite une confirmation humaine et une nouvelle vérification de la réservation.

## Métaprompt et historique

Une politique personnalisée complète les instructions `choice` ou `noul` des prochains arbitrages d’exploitation ; elle n’est pas appliquée au score de pression, aux ordres de reprise humaine ni aux contrôles de sécurité. Une question déjà envoyée conserve sa consigne. Le journal garde le choix brut, la distribution et l’action effectivement appliquée. En binaire, « non » vaut `1 − noul` ; pour un `choice`, une option sans probabilité reste non renseignée, sans conversion de la confiance en probabilité.

Le préréglage **Rattrapage par ligne** complète la consigne à chaque requête avec les lignes les plus en retard, leurs trains et le retard moyen du réseau. `state.lineHistory` donne pour chaque `lineId` le nombre d’arrivées et le retard moyen cumulé depuis l’ouverture (`null` s’il n’y a pas d’arrivée). Quand au moins deux lignes sont mesurées et que leurs moyennes diffèrent, les plus élevées à la seconde près sont ciblées. Le modèle reste libre de choisir parmi les options réalisables ; l’objectif ne garantit pas une baisse du retard et ne remplace jamais la règle d’équité. La consigne conservée dans l’historique est celle de l’envoi, pas celle des statistiques actuelles.

En mode **Pas à pas**, la simulation se fige dès l’ouverture d’une décision de priorité, de correspondance ou de renfort. Le comparateur garde l’état réel, les options et le déploiement identiques ; seule la consigne varie. Decision 1.1 est appelé automatiquement trois fois : une fois par consigne (A et B, en parallèle), puis une troisième fois avec la question `verdict` pour départager A et B, accompagnée de deux questions de score `impact_A` / `impact_B` qui prédisent l’effet de chaque consigne sur les retards du réseau. Aucune projection locale n’est utilisée. Sur la carte, une balise signale le tronçon ou l’aiguillage disputé, entoure les trains concernés et affiche « Décision en attente ». Confirmer A ou B applique une seule réponse au réseau via ses garde-fous. Choisir le contrôleur local ne produit pas de probabilités. Le score de pression seul ne déclenche pas de pause.

Chaque consigne est toujours jointe aux instructions de la question, même la consigne « Équilibrée » qui reste implicite en mode Auto. Modifier une consigne annule l’essai en cours ; le résultat affiché correspond donc toujours au texte visible. Le volet **Détail des appels Decision 1.1** montre, pour A, B et le départage, les instructions envoyées (la consigne saisie y est surlignée), les critères, l’état JSON, la réponse brute et les probabilités de chaque option en pourcentage.

## Ce que fait ce modèle

On envoie un **état** (un objet JSON ou un texte) et un jeu de **questions nommées**. Pour chaque question, le modèle renvoie une réponse **typée**. Il ne génère aucun texte : il n'y a ni explication, ni justification, ni dialogue. Trois types :

| Type | Ce que l'on envoie dans `criteria` | Ce que le modèle répond |
|---|---|---|
| `choice` | Un objet `{ identifiant_d_option: description }` | L'option retenue (`choice`), avec ses probabilités quand elles sont fournies |
| `score` | Une liste ordonnée de niveaux, du plus bas au plus haut | Un `score` (moyenne des indices de niveau pondérée par les probabilités), les probabilités par niveau, une légende |
| `noul` | Facultatif : `{ "true": "…", "false": "…" }` | `noul` : la probabilité que l'énoncé soit **vrai** |

Ce que la maquette utilise des réponses : l'option retenue (`choice`), le score attendu (`score`) et `noul` comparé au seuil de 0,5. Les probabilités et la confiance sont lues, vérifiées et **affichées** (onglet Technique), mais elles ne servent pas à classer les options.

## L'appel HTTP

```http
POST {AZURE_ENDPOINT}/providers/microsoft/v1/systemone
api-key: <clé>                      # ou : Authorization: Bearer <jeton Entra>
Content-Type: application/json

{
  "model": "<DEPLOYMENT_NAME>",
  "state": { … },
  "questions": {
    "<nom>": { "type": "choice" | "score" | "noul", "instructions": "…", "criteria": … }
  }
}
```

- Authentification : en-tête `api-key`, ou jeton Microsoft Entra ID d'étendue `https://cognitiveservices.azure.com/.default`.
- `model` est le **nom du déploiement**. Il est ajouté **par le serveur** ; le navigateur n'envoie que `state` et `questions` à `POST /api/decision/evaluate`.
- La réponse contient un objet `answers`, une entrée par question posée.

## Ce que l'application envoie

L'état (`state`) résume le réseau à l'instant de la requête : `scenario`, `clock`, `snow`, `trains` (identifiant, classe, phase, position, charge, retard, attente…), `stations` (voyageurs en attente, affluence), `incidents`, `kpi` et `decisions` (les décisions soumises, avec leurs faits). Il pèse environ 2,7 à 2,8 Ko pour neuf trains ; le plafond est de 12 288 octets (au-delà, `stations` et `incidents` sont retirés).

Chaque décision ouverte du moteur devient **une question dont le nom est l'identifiant de la décision** (`d0009`…). Les consignes sont rédigées dans la langue de l'interface (les extraits ci-dessous sont la version française ; la version anglaise a la même structure et les mêmes identifiants). Quatre sortes de questions existent.

**Priorité** (`choice`) : un conflit de voie entre plusieurs trains, instant simulé 343 s.

```json
{
  "type": "choice",
  "instructions": "Plusieurs trains veulent le même tronçon de voie près de Aiguillage sud-ouest. Choisis le seul train qui doit passer en premier ; les autres attendent leur tour. Pondère le retard prévu, le temps déjà passé à attendre, la classe de service (express avant omnibus avant fret), la charge de voyageurs et l’état général du réseau. Réponds uniquement par l’un des identifiants de train listés.",
  "criteria": {
    "E1": "E-Comète (E1) : service express sur Express Nord–Sud ; retard prévu 8 s ; attend déjà depuis 15 s l’autorisation de passer ; transporte 40/90 voyageurs ; se dirige vers Houx-Vert.",
    "F1": "F-Hotte-1 (F1) : service fret sur Fret cadeaux ; retard prévu 26 s ; attend déjà depuis 8 s l’autorisation de passer ; transporte 20 caisses de cadeaux ; se dirige vers Houx-Vert.",
    "F2": "F-Hotte-2 (F2) : service fret sur Fret cadeaux ; retard prévu 0 s ; attend déjà depuis 7 s l’autorisation de passer ; transporte 29 caisses de cadeaux ; se dirige vers Étoile-du-Nord."
  }
}
```

**Correspondance** (`noul`) : retenir un train à quai pour un correspondant, instant 114 s.

```json
{
  "type": "noul",
  "instructions": "Le train O2 est à quai à Étoile-du-Nord. Environ 10 voyageurs de E1 pourraient y monter en correspondance, mais E1 est encore à 10 s. Retenir O2 le retarde (déjà 0 s après son heure de départ) ainsi que les circulations qui le suivent. Faut-il retenir O2 au plus 18 s ? Vrai signifie retenir pour la correspondance ; faux signifie partir à l’heure.",
  "criteria": {
    "true": "Retenir le train à quai jusqu’à l’arrivée du train de correspondance (attente bornée).",
    "false": "Partir à l’heure sans attendre la correspondance."
  }
}
```

**Renfort** (`noul`) : engager le train de réserve, instant 25 s.

```json
{
  "type": "noul",
  "instructions": "Le train de réserve R1 est garé au dépôt. 106 voyageurs attendent sur l’ensemble du réseau (24 à Étoile-du-Nord). Doit-il entrer en service maintenant pour ajouter de la capacité ? Vrai signifie le sortir ; faux signifie le laisser garé.",
  "criteria": {
    "true": "Mettre le train de réserve en service maintenant.",
    "false": "Laisser le train de réserve garé au dépôt."
  }
}
```

**Pression du réseau** (`score`, nom `pressure`) : posée toutes les 15 s de fonctionnement.

```json
{
  "type": "score",
  "instructions": "Évalue la tension globale actuelle sur le réseau à partir de l’état : voyageurs en attente dans les gares, retard des trains, incidents et neige. Faible : réseau calme ; moyenne : chargé mais gérable ; forte : gares bondées ou perturbation grave.",
  "criteria": ["faible", "moyenne", "forte"]
}
```

Limites du contrat côté application (`LIMITS` dans `src/shared/decision/contract.ts`) : 8 questions au plus par requête, 8 options par choix, 2 à 10 niveaux par score, consignes de 1 200 caractères au plus, critères de 400, état de 12 288 octets, libellés de niveau de 80. Un nom de question respecte `^[A-Za-z0-9_-]{1,64}$`, un identifiant d'option `^[A-Za-z0-9_.:-]{1,64}$`. Le serveur revalide tout, même ce qui vient de son propre navigateur. Une consigne personnalisée est limitée à 480 caractères ; un test vérifie que chaque consigne d'exemple, la requête de verdict et une consigne de 480 caractères passent cette validation dans les deux langues.

## Comment l'application lit les réponses

1. **Normalisation stricte** (`normalizeResponse`). Chaque question posée doit avoir une réponse du bon type ; un `choice` doit appartenir aux options proposées ; les probabilités doivent être dans [0, 1] ; le score reste dans l'échelle ; `noul` est une probabilité. À la moindre entorse, **toute la réponse est refusée** (`invalid_response`), le contrôleur local prend le relais et la raison est affichée. L'application ne « corrige » pas une réponse douteuse.
2. **Interprétation** (`interpret`). `choice` → identifiant du train ; `noul ≥ 0,5` → vrai ; `score` → valeur attendue. Pour la pression, le score est borné à 0-2 et reste attribué à Azure 30 s, puis l'application recalcule la pression localement tant qu'aucune nouvelle réponse n'arrive.
3. **Gardes propres à chaque décision** (`decisions.ts`), qui ont le dernier mot :
   - *priorité* : la réponse doit désigner un train en conflit, sinon rejet et repli local ; un train qui attend depuis plus de 45 s passe en premier quoi que réponde le modèle (la décision est alors marquée « rejetée », avec la raison) ; si le train choisi n'a plus de tronçon réalisable, le meilleur candidat suivant est servi (« périmée ») ;
   - *correspondance* : réponse booléenne exigée ; elle est écartée si le train attendu n'est plus dans la fenêtre (arrivée dans la durée d'attente plus 6 s) ;
   - *renfort* : réponse booléenne exigée ; écartée si le train de réserve n'est plus au dépôt.
4. **Résumés écrits par l'application.** Le texte « Priorité à… », « … attend la correspondance de… » est produit par la maquette à partir de la décision appliquée. **Ce n'est pas une explication du modèle**, qui n'en fournit aucune. L'onglet Technique sépare « État envoyé », « Réponse du modèle » (réponse brute, probabilités, identifiant de requête, durées) et « Lecture par l'application ». Ces résumés sont conservés sans langue et rendus dans la langue courante de l'interface : ils changent donc avec le sélecteur de langue, pas l'échange brut.

## Qui répond, et comment on le sait

| Source | Quand | Ce que l'on voit |
|---|---|---|
| Azure Decision 1.1 | Azure choisi, configuré, réponse valide et à temps | Pastille « Azure Decision 1.1 », décisions marquées « Azure » |
| Contrôleur local de secours | Choix de l'utilisateur, Azure non configuré, panne, disjoncteur ouvert, réponse refusée | Pastille « Contrôleur local de secours », décisions marquées « Secours » |
| Délai dépassé | La réponse n'est pas arrivée avant l'échéance simulée | Décisions marquées « Délai » ; le journal dit « Contrôleur local de secours (délai dépassé) » |

Le contrôleur local est une règle simple (scores et seuils décrits dans le [README](../README.fr.md)), pas un modèle d'IA. Il n'est jamais présenté comme tel, y compris dans les journaux et les indicateurs par source.

## Ce qui reste à confirmer sur un déploiement réel

- La forme des probabilités `choice` observées sur le déploiement de démonstration est compatible avec [0, 1]. Vérifier les réponses lors d’un changement de déploiement ou de version.
- La **latence réelle** et le comportement sous limitation de débit : les délais (9 s par tentative, 15 s au total, 8 s côté navigateur) sont des choix prudents, pas des mesures.
- Le test « Tester la connexion Azure » envoie une seule question `choice` minimale ; c'est le moyen le plus simple de vérifier le déploiement avant de laisser la simulation l'utiliser.
- La comparaison entre langues ci-dessus porte sur deux langues et une poignée d'appels. Elle montre que les consignes fonctionnent dans les deux ; elle ne montre pas que le modèle raisonne de la même façon en français et en anglais.
