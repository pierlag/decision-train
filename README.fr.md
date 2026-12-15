# Le Réseau de Noël / Decision Rail

[English](README.md) · Français

Une maquette ferroviaire de Noël qui tourne dans le navigateur : neuf petits trains électriques, cinq gares et deux dépôts dans un diorama enneigé dessiné en SVG. Les arbitrages d'exploitation (qui passe en premier, faut-il retenir une correspondance, faut-il lancer un train de renfort) sont posés à **Microsoft-Decision-1.1 sur Azure** sous forme de **questions typées** : un choix parmi des options, un score, un oui/non probabiliste. Ce n'est pas un chat : le modèle ne rédige rien.

> Le navigateur fait tourner la maquette ; Azure ne reçoit que l’état utile à chaque question. La connexion et les cinq consignes du poste ont été exercées sur un déploiement réel de Decision 1.1, en français et en anglais. Sans Azure, la démo indique explicitement quand elle utilise ses règles locales. Voir les [limites du modèle et du rejeu](docs/LIMITS.fr.md).

![La maquette ferroviaire enneigée et sa flotte de trains](docs/images/fr/01-diorama.jpg)

## Langues

L'interface est disponible en **français** et en **anglais**. Un sélecteur **FR / EN** se trouve dans la barre du haut et sur l'écran du cadeau ; le français est la langue par défaut.

- **Quelle langue est utilisée.** Dans cet ordre : `?lang=fr` ou `?lang=en` dans l'adresse, le dernier choix fait (mémorisé dans le navigateur, clé `localStorage` `reseau-de-noel.lang`), la langue du navigateur, puis le français. Un navigateur réglé sur toute autre langue obtient le français.
- **Ce qui est traduit.** Toute l'interface ; les scénarios d'incident, le journal, les résumés de décision et les notifications (ils sont conservés sous forme de messages indépendants de la langue et rendus à l'affichage : ils changent donc rétroactivement quand on change de langue) ; les noms de lieux et de lignes ; les consignes d'exemple (« métaprompts ») et les phrases du poste humain ; les messages d'erreur et d'état que le serveur renvoie au navigateur ; le titre de la page et `<html lang>`.
- **Ce qui n'est pas traduit.** Les noms de trains et les identifiants (O-Flocon, E-Comète, F-Hotte-1, R-Lutin… et les codes O / E / F / R), et les détails d'erreur techniques destinés aux développeurs.
- **Ce que reçoit Decision 1.1.** La phrase de scénario, les noms de lieux, les instructions des questions, les descriptions des options et les niveaux de score sont rédigés dans la langue choisie au moment de l'envoi. Une consigne personnalisée est envoyée exactement comme saisie. Le test de connexion est une requête technique fixe, toujours en anglais. Changer de langue n'agit que sur les appels suivants : un échange déjà fait garde la langue dans laquelle il est parti. Voir [docs/MODEL.fr.md](docs/MODEL.fr.md#langue-des-requêtes).
- **Messages du serveur.** L'interface envoie sa langue dans un en-tête `X-Lang` ; le serveur se rabat sur `Accept-Language`, puis sur le français. La console du serveur suit `APP_LANG` (`fr` ou `en`), puis le `LANG` du système, puis le français.
- **Documentation.** Ce README et les documents de `docs/` existent en anglais et en français ; chacun renvoie à son pendant en tête de page.

Sur un déploiement réel de Decision 1.1, le même conflit F1 / F2 avec des consignes opposées a donné 6 choix conformes sur 6 dans chaque langue, et les cinq phrases du poste 5 sur 5 dans chaque langue. Ce sont de petits échantillons, pas un banc d'essai (voir les [limites](docs/LIMITS.fr.md)).

## Ce que l'on voit

- Au lancement, cliquez sur le **paquet cadeau** (ou utilisez **Tab**, puis **Entrée**) : le couvercle se soulève et la simulation démarre. Si la réduction des animations est activée, le réseau apparaît directement après ce geste.
- Un **diorama** SVG : neige qui se dépose sur les voies, barrières de passage à niveau, aiguillages, trains articulés en voitures.
- Une barre de commande : lecture / pause, vitesse ×1 / ×2 / ×4 / ×8, **Recommencer** (retour à 17:00), le sélecteur de langue et la pastille du fournisseur de décision.
- Six onglets : **Réseau**, **Trains**, **Horaires**, **Décisions**, **Technique**, **Incidents**, avec des courbes en direct.
- **Horaires → Carte des dessertes** : les neuf trains sont positionnés sur les voies. Sélectionner un train sur le plan, dans le tableau ou dans la liste pour voir son trajet jusqu’au prochain arrêt (trait doré), puis la suite indicative de sa tournée (pointillés bleus). Les gares desservies sont numérotées dans l’ordre ; un renfort au dépôt n’affiche pas de départ fictif.
- Le choix de la **ligne** ou du train dans **Horaires** ne déplace pas la carte principale, même si elle suit un autre train. Après les arrêts du train choisi, le tableau affiche les cinq prochains départs estimés de la ligne, tous trains confondus. Ces projections ne sont pas des autorisations de départ et sont suspendues lors d’un arrêt général.
- **Réseau → Retard moyen par ligne** montre le retard constaté depuis le début de la simulation, pondéré par le nombre d’arrivées (une avance compte pour zéro). Une ligne sans arrivée n’a pas encore de moyenne.
- Tout en haut de **Réseau → Historique des retards par ligne**, les moyennes cumulées de toutes les lignes partagent les mêmes axes, chacune dans sa couleur. Cliquer sur une courbe, sur son repère dans la légende ou choisir la ligne dans la liste pour consulter ses arrivées sans masquer les autres courbes. Un nouveau clic sur des tracés superposés passe à la ligne suivante. Une ligne sans arrivée reste sélectionnable, sans courbe fictive. Les 40 dernières arrivées de chaque ligne sont conservées ; **Recommencer** ou recharger la page démarre un nouvel historique.
- Une barre d'incidents courants : neige, voie bloquée, passage en panne, train en panne, affluence, et **Tout rétablir**. Le scénario majeur se trouve dans l’onglet **Incidents**.
- **Incidents → Retard sur un train** : choisir un train en service puis **+5 min**, **+10 min** ou **+30 min**. La retenue dure le temps simulé choisi, sans décaler l’horaire de référence. L’estimation d’arrivée est actualisée immédiatement ; le retard constaté rejoint l’historique à l’arrivée en gare. **Annuler les retards imposés** lève toutes les retenues manuelles en cours, sans toucher aux autres incidents ni effacer les retards déjà constatés.
- L'onglet **Technique** montre chaque échange avec Azure : état envoyé, réponse du modèle, lecture par l'application. Un bouton « Tester la connexion Azure » envoie une question d'essai.
- **Technique → Compteurs → Effacer les messages d’erreur** masque les alertes de connexion déjà affichées dans cet onglet du navigateur. L’état réel de la connexion, les compteurs d’échecs et le détail des échanges restent consultables ; un nouvel échec s’affiche, même si son texte est identique.

![Tableau de bord du réseau et historique des retards](docs/images/fr/02-dashboard.jpg)

![Incidents en cours et journal des événements](docs/images/fr/04-incident.jpg)

La flotte compte 9 trains : 3 omnibus (O1-O3), 2 express (E1-E2), 2 fret « Hotte » (F1-F2) et 2 trains de renfort (R1-R2). Le nom de chaque train commence aussi par le code de sa ligne : O-Flocon, E-Comète, F-Hotte-1, R-Lutin, etc.

## Démontrer l’effet d’un métaprompt

Dans **Décisions**, choisir un exemple de métaprompt ou rédiger une consigne, puis **Appliquer au réseau**. **Priorité fret de Noël** demande à Azure de maximiser les livraisons de cadeaux sur l’ensemble du réseau, sans réserver la priorité à F1 ou F2. Le modèle peut comparer leurs chargements et leur attente. Pour suivre les livraisons effectives, regarder **Réseau → Vue d’ensemble → Cadeaux livrés**. La sécurité et le secours local ne changent pas.

![Le métaprompt de priorité au fret de Noël](docs/images/fr/c-metaprompt.jpg)

**Rattrapage par ligne → Appliquer au réseau** utilise les mêmes statistiques que l’onglet Réseau. À chaque envoi, la consigne nomme la ou les lignes ayant le retard moyen le plus élevé, les trains concernés et la moyenne du réseau. Sans deux lignes mesurées ou sans écart à la seconde près, aucune n’est privilégiée. L’historique conserve la cible envoyée à cet instant, même si elle a changé depuis.

**Décisions → Conduite du réseau → Pas à pas** suspend la maquette au prochain arbitrage réel. Compare deux consignes sur le même état, puis applique A ou B pour repartir jusqu’au choix suivant. La carte montre l’endroit du conflit (balise, trains entourés, « Décision en attente ») et **Voir sur la carte** y amène la vue. Decision 1.1 répond pour chaque consigne, puis départage A et B et prédit leur impact sur les retards : sa recommandation est mise en avant, sans projection locale. Sans Azure, le choix local permet de continuer sans inventer de vote. **Auto** rétablit la régulation habituelle.

![Arbitrage pas à pas entre deux consignes](docs/images/fr/05-step.jpg)

Les voitures miniatures suivent les routes dans les deux sens. Elles laissent passer les trains aux quatre passages à niveau : les voitures déjà engagées dégagent la voie, les suivantes attendent en file jusqu’à la réouverture complète des barrières, même en cas de panne. Elles suivent l’horloge du jeu, y compris la pause et la vitesse choisie.

Dans **Historique**, chaque décision Azure garde la consigne envoyée et le pourcentage de chaque option, même quand un garde-fou refuse le choix. Une probabilité absente reste « Non fourni ». Les décisions locales et humaines n’ont pas de distribution du modèle.

## Démontrer la reprise après une panne générale

1. Dans **Incidents**, choisir **Ouvrir le scénario majeur → Simuler la panne générale**. La panne du poste central immobilise les neuf trains et interdit toutes les réservations. **Zone vérifiée · réarmer le poste** rend possible un ordre de reprise ; aucun train ne repart encore. Un conflit courant n’appelle jamais l’humain.
2. Choisir **Entrée simultanée → Analyser et simuler → Jouer la simulation**. Decision interprète la phrase ; le poste refuse la double réservation. Survoler, toucher ou sélectionner au clavier un train pour voir sa destination, son retard et le risque encouru. Le curseur permet de revoir l’instant du contact éventuel.
3. Essayer **Ordre contradictoire**, puis **Priorité A** et **Priorité B**, ou saisir une consigne comme « Fais passer F2 avant F1 ». **Comparer les essais** conserve les derniers verdicts tant que le poste reste ouvert. Rien ne bouge sur le réseau principal avant **Confirmer sur le réseau**. Le journal **Décisions** attribue cette autorisation à l’humain ; **Technique → Ordre humain** montre l’échange Azure.
4. Pour la variante d’urgence, **avant de confirmer**, choisir **Aggraver l’incident : perdre le contact de voie**. Aucune priorité n’est alors vérifiable. **Tout arrêter** immobilise les neuf trains ; **Zone vérifiée · réarmer le poste** revient à l’arbitrage sans donner de feu vert.

![Le poste humain refuse une entrée simultanée et présente son résultat simulé](docs/images/fr/c-desk.jpg)

Le rejeu d’une priorité suit le moteur local pendant 30 secondes simulées. Pour l’entrée simultanée, on superpose deux trajectoires calculées séparément : le poste signale un contact seulement s’il observe un chevauchement de voitures. Une perte de contact de voie n’est pas, à elle seule, une preuve de collision. Aucune projection ne donne des réservations incompatibles sur la maquette en direct.

## Qui décide quoi

| Décision | Question typée posée à Azure | Repli local |
|---|---|---|
| Priorité sur un tronçon contesté | `choice` : quel train passe en premier (une option par train) | score : classe de service, retard, attente, charge |
| Retenir une correspondance | `noul` : vrai / faux, retenir au plus *N* s | seuils : au moins 10 correspondants, train amené à 20 s au plus |
| Lancer un train de renfort | `noul` : vrai / faux | seuil d'attente totale en gare |
| Pression du réseau (toutes les 15 s) | `score` : faible / moyenne / forte | attente totale ÷ 130, bornée à 0-2 |

Le modèle **propose**, l'application **dispose** : une réponse hors liste, périmée ou irréalisable est écartée au profit du contrôleur local, et une règle d'équité fait passer en premier un train qui attend depuis plus de 45 s. Indépendamment des deux contrôleurs, un **validateur de sécurité** déterministe relit l'état physique (collisions, réservations de voie, aiguillages, barrières, distance de freinage, vitesse) et déclenche un arrêt d'urgence de 5 s à la moindre violation ; les tests exigent zéro violation en fonctionnement normal. L'origine de chaque décision (Azure, contrôleur local, délai dépassé) reste visible dans la pastille, l'onglet Décisions et l'onglet Technique.

![L'onglet Technique présente la lecture d'une réponse du modèle par l'application](docs/images/fr/c-exchange.jpg)

## Démarrage rapide

Prérequis : Node.js 24 LTS ou 26 et npm.

```powershell
npm ci
npm run build
npm start
```

Ouvrez <http://127.0.0.1:4747>. Sans configuration Azure la pastille indique « Contrôleur local de secours » et la démo est entièrement jouable. Le serveur n'écoute que sur la boucle locale : un `HOST` qui n'est pas 127.0.0.1, localhost ou ::1 est refusé.

## Brancher Azure

1. Déployer **Microsoft-Decision-1.1** (version 1, éditeur Microsoft) dans une ressource Microsoft Foundry et noter le nom du **déploiement**.
2. Copier `.env.example` vers `.env`, puis renseigner `AZURE_ENDPOINT` (point de terminaison de la *ressource*) et `DEPLOYMENT_NAME`.
3. Choisir l'authentification : laisser `AZURE_API_KEY` vide pour utiliser Microsoft Entra ID (`az login`, identité managée…) ou y placer une clé d'API.
4. Relancer `npm start`, puis utiliser **Technique → Tester la connexion Azure**. La pastille nomme toujours la source réellement utilisée.

| Variable | Rôle | Défaut |
|---|---|---|
| `AZURE_ENDPOINT` | Point de terminaison de la ressource, en https (seule l'origine est utilisée) | vide |
| `DEPLOYMENT_NAME` | Nom du déploiement du modèle (lettres, chiffres, `_`, `.`, `-` ; 64 caractères au plus) | vide |
| `AZURE_API_KEY` | Clé d'API, envoyée dans l'en-tête `api-key` ; vide = Entra ID | vide |
| `AZURE_AUTH_MODE` | `auto` (clé si présente, sinon `DefaultAzureCredential`), `key`, `entra`, `cli` (`AzureCliCredential`) | `auto` |
| `AZURE_TENANT_ID` | Locataire Entra utilisé pour le jeton | vide |
| `HOST` / `PORT` | Écoute locale (boucle locale uniquement) | `127.0.0.1` / `4747` |
| `PUBLIC_HOSTS` | Mode hébergé : noms d'hôte publics acceptés (écoute alors sur `0.0.0.0`) | vide |
| `APP_LANG` | Langue des lignes de la console du serveur : `fr` ou `en` (vide = `LANG` du système, sinon français) | vide |

Les secrets ne sont lus que par le serveur : ils ne sont ni envoyés au navigateur ni journalisés. Le modèle n'est **jamais remplacé automatiquement** par un autre : après des échecs répétés, le contrôleur local prend le relais (c'est affiché), puis l'application réessaie le même déploiement.

## Déployer sur Azure

`infra/` (Bicep) crée un App Service Linux B1 (Node 24) avec une identité managée et lui donne le rôle « Foundry User » sur la ressource Foundry ; `PUBLIC_HOSTS` et `AZURE_AUTH_MODE=entra` sont réglés automatiquement.

```powershell
# Renseignez VOS valeurs : $location, $resourceGroup, $endpoint, $deploymentName,
# $foundryAccount et $foundryGroup. Vérifiez l’abonnement sélectionné.
az account show --query name -o tsv
$app = az deployment sub create -l $location -f infra/main.bicep --parameters resourceGroupName=$resourceGroup azureEndpoint=$endpoint deploymentName=$deploymentName foundryAccountName=$foundryAccount foundryResourceGroup=$foundryGroup --query properties.outputs.webAppName.value -o tsv
npm ci
npm run build
$stage = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid()))
Copy-Item dist,package.json,package-lock.json -Destination $stage -Recurse
Push-Location $stage
npm ci --omit=dev
tar -a -c -f app.zip dist package.json package-lock.json node_modules
Pop-Location
az webapp deploy -g $resourceGroup -n $app --src-path (Join-Path $stage 'app.zip') --type zip
```

Le modèle Bicep crée des ressources Azure facturables. Par défaut, l’API hébergée n’authentifie pas les visiteurs et accepte jusqu’à 3 requêtes d’inférence/s par processus serveur. Chaque inférence réussie consomme votre quota. Restreignez l’accès ou ajoutez une authentification avant de l’exposer à des visiteurs non approuvés. Après le déploiement, vérifiez `GET /api/status` et `POST /api/decision/probe` (en-tête `X-Decision-Rail: 1` requis ; si `Origin` est fourni, il doit correspondre au site).

## Développement

```powershell
npm run dev:server   # API locale avec rechargement (http://127.0.0.1:4747)
npm run dev:client   # Vite sur http://127.0.0.1:5173, proxy /api vers le port 4747
```

## Vérifications

| Commande | Ce qu'elle contrôle |
|---|---|
| `npm run typecheck` | TypeScript : client, serveur et configuration |
| `npm test` | Vitest (100 tests) : contrat et serveur (faux Azure), décisions, réseau, moteur de simulation, poste humain, couche de langues |
| `npm run smoke` | Parcours navigateur de bout en bout (Playwright + Microsoft Edge installé), en français et en anglais. Le serveur doit déjà tourner. `--url` change l'adresse, `--shots <dossier>` enregistre des captures. Compter deux minutes au moins. Face à Azure en direct, il peut échouer pour des raisons étrangères au code (réponses attendues, erreurs réseau passagères) : pour une exécution déterministe, démarrer le serveur avec un `AZURE_ENDPOINT` vide. |
| `npm run e2e:azure` | Parcours navigateur contre un **faux Azure** lancé par le script, sur des ports aléatoires de la boucle locale (n'utilise ni le serveur déjà lancé ni `.env`) : réponses valides, pannes, lenteurs, bascule manuelle, absence de fuite de la clé. Environ 4 minutes. Ne remplace pas un essai réel. |
| `npm run e2e:policy` | Deux consignes sur le même réseau en pause, via le vrai serveur et un Azure de test local. Écrit `e2e-detail.png` et `e2e-verdict.png` dans le dossier courant, sauf si `E2E_DETAIL_SHOT` et `E2E_SHOT` pointent ailleurs. |
| `npm run e2e:human` | Le poste humain (panne générale, ordres, priorité A/B, confirmation, tout arrêter). Le serveur doit tourner sur 127.0.0.1:4747 ; `--azure` utilise le déploiement configuré, `RAIL_SHOTS=<dossier>` enregistre des captures. |

Les parcours navigateur fixent la langue française (l'`en-US` par défaut de Playwright passerait l'interface en anglais), sauf le bloc anglais du test de fumée.

## Organisation du dépôt

```text
src/shared/    code commun client/serveur : contrat de décision, réseau, moteur déterministe, langues
  decision/    types et validation stricte du contrat typé
  i18n/        catalogue français et anglais, résolution de la langue, formatage des nombres
  network/     graphe, tracé, routage
  sim/         moteur (pas fixe de 0,1 s), questions, décisions, validateur de sécurité
src/server/    serveur Node local : relais Azure, authentification, garde-fous
src/client/    React + SVG : orchestrateur, boucle de simulation, carte, panneaux, magasin de la langue
tests/         Vitest et faux Azure
scripts/       compilation du serveur (esbuild), test de fumée et parcours contre un faux Azure
infra/         Bicep : mode hébergé sur Azure App Service
docs/          architecture, modèle, sécurité, limites (en anglais et en français)
```

## Pour aller plus loin

- [docs/ARCHITECTURE.fr.md](docs/ARCHITECTURE.fr.md) : où tourne quoi, cycle de vie d'une décision, la couche de langues.
- [docs/MODEL.fr.md](docs/MODEL.fr.md) : questions typées, formes des requêtes et des réponses, ce que le modèle ne fait pas, langue des requêtes.
- [docs/SECURITY.fr.md](docs/SECURITY.fr.md) : garde-fous, secrets, mode hébergé, risques résiduels.
- [docs/LIMITS.fr.md](docs/LIMITS.fr.md) : ce qui est simplifié, supposé ou non vérifié.
- [Licence](LICENSE) et [mentions des tiers](THIRD-PARTY-NOTICES.md). Cette démonstration indépendante n’est pas un produit officiel de Microsoft. La licence ne confère aucun accès ni droit sur le service Azure ou le modèle.
- English version: [README.md](README.md).