# Architecture

[English](ARCHITECTURE.md) · Français

En une phrase : **la simulation tourne dans le navigateur ; le serveur Node local ne sert qu'à garder les identifiants Azure côté serveur et à relayer des questions typées vers Microsoft-Decision-1.1.**

## Vue d'ensemble

```text
 NAVIGATEUR (React + SVG)                                  SERVEUR NODE LOCAL              AZURE
 ------------------------                                  (127.0.0.1:4747)                -----
 Runner ---- pas fixe 0,1 s ---> Sim (moteur déterministe)
   |                               |  ouvre des décisions
   |                               v
   |                          Orchestrateur --- POST /api/decision/evaluate ---> app.ts
   |                               ^   buildRequest / interpret                    | garde-fous, validateRequest
   |                               |                                               v
   |                               +---- réponses typées <--- azure.ts ---- POST {ressource}/providers/microsoft/v1/systemone
   |                                                          auth.ts (clé ou jeton Entra)     (Microsoft-Decision-1.1)
   +--> Magasin (instantané toutes les 250 ms) --> Diorama SVG + six panneaux
```

Sans Azure (ou en cas de panne), le moteur résout lui-même ses décisions avec le contrôleur local, et l'interface le dit.

## Trois couches

| Dossier | Rôle | Dépend de |
|---|---|---|
| `src/shared` | Code commun, sans React ni Node : contrat de décision, réseau, moteur de simulation, catalogue des langues (`i18n/`) | rien |
| `src/server` | Serveur HTTP local : configuration, authentification, client Azure, garde-fous, fichiers statiques | `shared` |
| `src/client` | Interface : boucle de simulation, orchestrateur, carte SVG, panneaux | `shared` |

Le contrat typé (`shared/decision/contract.ts`) est le point de couture : le client construit les questions, le serveur les valide à nouveau (`validateRequest`) et normalise les réponses d'Azure (`normalizeResponse`), le client les relit.

## Langues (`src/shared/i18n`, `src/client/i18n.ts`)

Le français et l'anglais partagent un seul catalogue et un seul chemin de rendu, dans les trois couches.

- **Un catalogue.** `src/shared/i18n/messages/` (`sim`, `model`, `server`, `ui`, `panels`, `desk`) contient une entrée par clé, avec un texte français et un texte anglais, des marqueurs `{nom}` identiques et, au besoin, des variantes de pluriel choisies par l'`Intl.PluralRules` de la langue. Les paramètres d'une clé sont vérifiés à la compilation (`ParamNames`). Un test vérifie que chaque clé a les deux textes, les mêmes marqueurs et les mêmes variantes de pluriel.
- **Trois sortes de textes.** Les chaînes simples, jamais traduites (noms de trains `O-Flocon`, `E-Comète`, `F-Hotte-1`, `R-Lutin`…, identifiants) ; `LText { fr, en }` pour les données bilingues statiques comme les noms de lieux ; et `Msg { k, p }`, un message structuré sérialisable en JSON, dont les paramètres peuvent eux-mêmes être des nombres, des textes bilingues ou des messages imbriqués. `tx(lang, valeur)` rend n'importe lequel d'entre eux, `t(lang, clé, paramètres)` rend une clé du catalogue.
- **La simulation conserve des messages, pas des phrases.** Le journal, les résumés de décision, les notifications et l'historique gardent des valeurs `Msg` et sont rendus à l'affichage : ils suivent donc rétroactivement un changement de langue. Le moteur se comporte de la même façon dans les deux langues (un test compare l'état de deux simulations après la construction d'une requête dans chaque langue).
- **Client** (`src/client/i18n.ts`). `langStore` résout la langue dans cet ordre : `?lang=` dans l'adresse, le choix mémorisé dans `localStorage` (clé `reseau-de-noel.lang`), `navigator.languages`, puis le français. `setLang` mémorise le choix, tient à jour un `?lang=` déjà présent (sinon un rechargement annulerait le choix) et met à jour `<html lang>`, le titre de l'onglet et la méta-description. `useI18n()` redessine un composant quand la langue change ; `current()` sert le code hors React (notifications, messages d'erreur). `ui/LangSwitch.tsx` est le sélecteur, dans la barre du haut et sur l'écran du cadeau.
- **Requêtes vers le modèle.** `buildRequest`, `comparisonInput`, `verdictRequest` et `intentRequest` reçoivent une `lang` et rédigent dans cette langue la phrase de scénario, les noms de lieux, les `instructions`, les `criteria` et les niveaux de score ; la requête construite porte sa `lang`, et chaque échange enregistré la conserve. Une consigne personnalisée est envoyée telle que saisie (`translatePolicy` ne traduit que les consignes d'exemple). La sonde de connexion (`probeRequest`) est une requête technique fixe, en anglais, indépendante de la langue de l'interface. Voir [MODEL.fr.md](MODEL.fr.md#langue-des-requêtes).
- **Serveur.** Le client envoie `X-Lang` à chaque appel. `requestLang` (dans `app.ts`) prend `X-Lang`, puis `Accept-Language`, puis le français, et ne décide que de la langue des messages renvoyés au navigateur (erreurs, textes d'état, problèmes de configuration, qui sont des messages structurés rendus à chaque requête). Les lignes de la console (bannière, erreurs de démarrage) suivent `APP_LANG`, puis le `LANG` du système, puis le français. Les erreurs d'invariant internes destinées aux développeurs gardent leur texte français, tout comme le `message` brut d'une `MsgError` (utilisé par les traces et les tests) : l'interface rend le `msg` structuré d'une `MsgError` dans la langue courante.

## Le moteur de simulation (`src/shared/sim`)

- **Déterministe.** Générateur pseudo-aléatoire à graine (`rng.ts`), pas fixe `DT = 0,1 s` (`kinematics.ts`), réseau immuable partagé. Le temps est en secondes simulées ; les vitesses ×1 à ×8 ne changent que le nombre de pas par image (48 au plus).
- **Mouvement.** Chaque train suit une « bande » d'éléments de voie (`tape.ts`) et ne peut pas dépasser sa limite d'autorité de mouvement ; le freinage est planifié à 85 % de la décélération nominale (`BRAKE_FACTOR`). Les voitures suivent la tête (`CAR_GAP`).
- **Réservations.** `arbitrate.ts` s'exécute toutes les 0,3 s : les demandes de tronçon (arêtes et aiguillages, clés de ressource communes) sans conflit sont accordées dans l'ordre d'arrivée. Quand plusieurs trains réclament les mêmes ressources, **une décision de priorité est ouverte** : c'est la question `choice` posée au modèle.
- **Arrêts et correspondances.** `dwell.ts` et `stations.ts` gèrent l'arrêt à quai, la montée des voyageurs, les correspondances et la question « retenir ou non ». Le livret horaire laisse 8 % + 7 s par parcours (`sched` dans `trains.ts`).
- **Perturbations.** `incidents.ts` (neige, voie bloquée, passage en panne, train en panne, affluence) et `crossings.ts` (barrières, passage en panne franchissable à vitesse réduite).
- **Consignes, poste et revue.** `policy.ts` (les consignes d'exemple et la cible de rattrapage), `questions.ts` (construction des requêtes), `comparison.ts` (les essais A/B et le verdict du mode Pas à pas) et `human.ts` (la reprise au poste central : phrases, lecteur littéral, projection du contact).
- **Sécurité.** `safety.ts` : validateur indépendant du contrôleur de décision (voir plus bas).
- **Instantané.** `snapshot.ts` produit le `PanelSnapshot` lu par les panneaux ; `clock.ts` formate l'heure (la journée commence à 17:00).

## Cycle de vie d'une décision

1. **Ouverture** (`decisions.ts`, `create`) : identifiant `d0001…`, réponse du contrôleur local toujours calculée (`localAnswer`, `localWhy`) et échéance `deadline = t + max(12, 6 × vitesse)` secondes simulées.
2. **Mode `local`** (contrôleur local choisi, Azure non configuré, serveur injoignable ou disjoncteur ouvert) : la décision est résolue aussitôt avec `localAnswer`, source `local`.
3. **Mode `external`** (Azure choisi, configuré, disjoncteur fermé) : la décision reste ouverte, le train concerné attend (« décision »). L'orchestrateur (boucle de 200 ms, un seul appel à la fois, 700 ms au moins entre deux envois) appelle `buildRequest` : au plus six décisions, plus la question de pression toutes les 15 s, avec un état résumé borné (12 288 octets au plus).
4. **Appel** : `POST /api/decision/evaluate` → garde-fous du serveur → Azure.
5. **Lecture** (`interpret`) : chaque réponse typée est transmise à `applyDecision`, qui applique les gardes propres à la décision (liste blanche, équité, faisabilité, péremption). Une réponse rejetée est remplacée par un choix local sûr (réponse du contrôleur local ou meilleur candidat réalisable) et marquée comme rejetée.
6. **Échéance** (`expireDecisions`) : sans réponse à temps, la réponse locale s'applique, source `timeout`.
7. **Réponses tardives ou périmées** : une réponse qui arrive après le règlement de la décision est affichée « Trop tard » sans effet ; celle d'une génération antérieure (après *Recommencer*) ou arrivée plus de 1,5 fois l'échéance plus tard est ignorée.
8. **Trace** : chaque décision laisse un `DecisionRecord` (source, réponse appliquée, proposée, rejetée, raison, résumé écrit par l'application) et alimente les indicateurs par source.

Panne d'Azure : sur erreur, les décisions ouvertes passent tout de suite au contrôleur local (`resolveOpenLocally`). Après trois échecs consécutifs ou une erreur fatale (non autorisé, interdit, introuvable, non configuré, requête invalide), un **disjoncteur** garde le contrôleur local aux commandes 20 s (60 s si fatale), puis l'application retente **le même déploiement** : elle ne bascule jamais vers un autre modèle.

## Le serveur (`src/server`)

| Fichier | Rôle |
|---|---|
| `index.ts` | Point d'entrée : charge la configuration, écoute sur la boucle locale, affiche l'adresse et le fournisseur (dans la langue de la console, voir ci-dessus) |
| `config.ts` | Lecture et validation de l'environnement (`.env` via `process.loadEnvFile`) ; problèmes non secrets exposés à l'interface sous forme de messages structurés |
| `auth.ts` | Clé d'API ou jetons Entra (`DefaultAzureCredential` / `AzureCliCredential`), cache avec 5 minutes de marge, `redact()` |
| `azure.ts` | `AzureDecisionClient` : appel unique vers `/providers/microsoft/v1/systemone`, délais, reprises bornées, normalisation de la réponse |
| `app.ts` | Routes `GET /api/health`, `GET /api/status`, `POST /api/decision/evaluate`, `POST /api/decision/probe`, garde-fous, `requestLang` et fichiers statiques |

Le détail des protections est dans [SECURITY.fr.md](SECURITY.fr.md).

## Le client (`src/client`)

| Élément | Rôle |
|---|---|
| `runner.ts` | Boucle `requestAnimationFrame`, pas fixe, interpolation des poses entre les deux derniers pas, instantané des panneaux toutes les 250 ms |
| `orchestrator.ts` | Préférence de fournisseur (mémorisée dans `localStorage`), envois, disjoncteur, journal des échanges (40 au plus), consignes et échanges suivant la langue |
| `stepReview.ts` | Mode Pas à pas : les essais A/B, le verdict et la confirmation, dans la langue choisie |
| `api.ts`, `store.ts`, `app.ts` | Appels vers `/api` (avec `X-Decision-Rail` et `X-Lang`), petit magasin observable (`useSyncExternalStore`), instances partagées |
| `i18n.ts` | Magasin de la langue, résolution, `useI18n()` (voir [Langues](#langues-srcsharedi18n-srcclienti18nts)) |
| `map/` | Diorama SVG : décor statique, trains, barrières, voitures sur les routes, neige ; gestes et caméra (`controller.ts`) |
| `ui/` | Coque, barre du haut, sélecteur de langue, onglets, pastille du fournisseur, graphiques, écran du cadeau, poste humain, panneaux (`ui/panels/`) |

Deux particularités à connaître : le diorama construit son DOM de façon impérative (ne pas l'envelopper dans `React.StrictMode`), et la simulation est pilotée par `requestAnimationFrame`, que le navigateur ralentit dans un onglet masqué.

## Construction et tests

- `npm run build:client` : Vite → `dist/client` (ressources à empreinte ; polices émises comme fichiers pour tenir sous `font-src 'self'`).
- `npm run build:server` : esbuild (`scripts/build-server.mjs`) → `dist/server/index.mjs`. Les dépendances (dont `@azure/identity`) restent dans `node_modules` : `npm install` est nécessaire avant `npm start`.
- `tests/` (Vitest, 100 tests dans 11 fichiers) : `network.test.ts` (graphe et routage), `engine.test.ts` (simulation, sécurité, incidents, décisions externes), `decision.test.ts` (contrat, transport Azure contre le faux point de terminaison, configuration), `server.test.ts` (serveur local non configuré, mode hébergé, serveur local avec un faux Azure), `human.test.ts` (poste central), `policy.test.ts` (consignes d'exemple et cible de rattrapage), `itinerary.test.ts` (carte des horaires), `traffic.test.ts` (circulation routière), `i18n.test.ts` (parité du catalogue, résolution de la langue, textes du réseau, requêtes vers Decision dans les deux langues), `client/i18n.test.ts` (détection et repli sur le français, choix mémorisé, priorité de `?lang=`, attributs du document, abonnements), `client/stepReview.test.ts` (confirmation en pas à pas, dans les deux langues) et `fakeAzure.ts`, un faux point de terminaison Azure **réservé aux tests**.
- `scripts/smoke.mjs` : parcours navigateur de bout en bout, sans Azure réel ni configuré ; il comprend les contrôles en anglais (détection de la langue, bascule, mémorisation) et la mise en page téléphone.
- `scripts/e2e-azure.mjs` (`npm run e2e:azure`) : démarre `FakeAzure` et une instance du serveur de l'application sur des ports aléatoires, puis pilote le vrai client dans Edge : réponses valides, pannes 503 et reprise, bascule manuelle (réponse « Tardive »), requête trop lente (« Sans réponse à temps »), zéro violation de sécurité, aucune fuite de la clé. C'est la seule vérification automatique de `orchestrator.ts`, qui n'a pas de test unitaire.
- `scripts/e2e-policy.mjs` (`npm run e2e:policy`) et `scripts/e2e-human.mjs` (`npm run e2e:human`) : les deux consignes sur le même réseau en pause, et le poste humain. Tous les parcours navigateur fixent la langue française (l'`en-US` par défaut de Playwright passerait l'interface en anglais), sauf le bloc anglais du test de fumée.
