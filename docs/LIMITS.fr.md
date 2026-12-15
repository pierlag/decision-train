# Limites et points à confirmer

[English](LIMITS.md) · Français

Ce document sépare ce qui a été **vérifié** de ce qui reste **simplifié, supposé ou non mesuré**. À lire avant de tirer une conclusion sur Microsoft-Decision-1.1 à partir de cette démo.

## 1. Portée des essais Azure

- Le raccordement (`POST {point de terminaison}/providers/microsoft/v1/systemone`, clé ou Microsoft Entra ID, questions typées) est écrit d'après la [documentation officielle](https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-microsoft-decision).
- La sonde du serveur et les cinq consignes du poste ont obtenu des réponses sur un déploiement réel avec authentification Entra CLI. Les mêmes cinq phrases, et le conflit de priorité F1 / F2 avec des consignes opposées, ont aussi été essayés en anglais (voir [MODEL.fr.md](MODEL.fr.md#langue-des-requêtes)) : petits échantillons, pas un banc d'essai. Les tests de panne, de délai et de réponse invalide utilisent un **faux Azure** (`tests/fakeAzure.ts`), pas des perturbations du service réel.
- La lecture des réponses est **stricte** : une réponse hors contrat (échelle de probabilités différente, option inconnue, champ manquant) est refusée en bloc (`invalid_response`, affichée « Réponse Azure invalide ») et le contrôleur de secours prend la main, visiblement. L'application ne corrige pas silencieusement. Si l'échelle réelle diffère de l'hypothèse 0-1, la démo restera donc en secours jusqu'à ajustement du lecteur.
- L’authentification par clé en production, les rôles minimaux, les quotas et la latence sous charge ne sont pas caractérisés. Les délais et plafonds du code ne sont pas des garanties de service.

## 2. Ce que le modèle décide, et ce qu'il ne décide pas

- Il tranche quatre questions posées par l'application : **priorité** entre trains en conflit (choix), **maintien** d'un train pour une correspondance (vrai ou faux), **mise en service** du train de réserve (vrai ou faux), **pression** du réseau (faible, moyenne, élevée, posée toutes les 15 s).
- Il ne conduit rien. Le moteur déterministe réserve les voies, positionne les aiguillages, commande les barrières et freine ; le validateur de sécurité surveille la simulation sans consulter le contrôleur de décision.
- Une réponse valide peut encore être écartée par les gardes : choix hors liste, équité (un train qui attend depuis plus de 45 s passe en premier), tronçon plus réalisable, fenêtre de correspondance dépassée, train de réserve parti. Chaque rejet est consigné et signalé.
- **Pas d'explication du modèle.** Les résumés de décision sont écrits par l'application. Les probabilités et la confiance renvoyées sont affichées dans Technique mais ne servent pas à classer les options : seuls le choix, `noul ≥ 0,5` et le score moyen (pression) sont utilisés.
- **Rien ne démontre qu'Azure décide mieux** que le contrôleur local. Il faudrait comparer les deux modes sur les mêmes graines et incidents, avec des mesures de ponctualité et d’attente.
- Au poste humain, le modèle **interprète** une cinquième question, sans commander les trains. La réservation est contrôlée par le moteur puis confirmée par l’opérateur. Les explications viennent du simulateur, jamais d’un raisonnement privé du modèle.
- Un contact projeté est un chevauchement dans la superposition de deux branches locales, échantillonnées toutes les 0,5 s pendant au plus 30 s. L’absence de contact observé dans cette fenêtre ne rend pas une double réservation admissible. L’arrêt général est instantané dans ce jeu, pas un modèle de distance de freinage d’urgence.

## 3. Quand Azure est lent

- Une décision ouverte garde Azure comme source jusqu'à son échéance : `max(12, 6 × vitesse)` secondes simulées, soit environ **12 s réelles à ×1 et 6 s réelles à ×2, ×4 et ×8**. Passé ce délai, le secours tranche (marque « Délai »).
- Une réponse qui arrive après coup n'est pas appliquée : elle est comptée « Tardive » (déjà tranchée en secours) ou « Périmée » (état trop changé, au-delà de 1,5 fois l'échéance).
- Les délais réseau sont plus longs que cette échéance : 8 s par requête côté navigateur, 9 s par tentative et 15 s au total côté serveur. Une réponse lente peut donc arriver et ne plus servir à rien.
- Au plus une requête à la fois, espacées de 0,7 s, jusqu'à 6 décisions regroupées. Après 3 échecs de suite, ou une erreur d'authentification, d'autorisation, de déploiement, de configuration ou de requête, le disjoncteur laisse le secours aux commandes 20 s (échecs répétés) ou 60 s (erreur fatale), puis réessaie **le même déploiement**, jamais un autre modèle.
- À vitesse élevée, une latence de quelques secondes suffit donc à faire basculer une part des décisions. Les pastilles « Azure », « Secours », « Délai » et les compteurs de l'onglet Technique donnent la proportion réelle ; rien n'est masqué.

## 4. Le réseau est un jouet

- 5 gares, 2 dépôts, 9 trains (34 voitures), un plan de voies fictif, des secondes simulées et des unités arbitraires. Aucune donnée d'exploitation réelle, aucune prétention de représentativité.
- Horaires : durée du trajet × 1,08 + 7 s, **recalés au premier arrêt de la liste** (le terminus absorbe le retard accumulé). Les retards ne se propagent donc pas indéfiniment : la ponctualité observée (environ 95 % sur une heure simulée, graine 1, contrôleur local) est plus flatteuse que sur un réseau réel.
- Demande de voyageurs synthétique, tirée d'un générateur à graine fixe.
- Déroutage uniquement quand une voie est fermée et que le plan offre une alternative ; sinon le train attend la réouverture. Un passage à niveau en panne reste franchissable à vitesse réduite.
- Règles du contrôleur local, écrites à la main et jamais optimisées. **Maintien** d'un train : au moins 10 voyageurs en correspondance, train attendu sous 20 s et départ pas déjà en retard de plus de 60 s ; l'attente dure de 15 à 30 s selon la pression. **Mise en service** du renfort : environ 260 voyageurs en attente au total, seuil ajusté par la pression (260 × (1,1 − 0,15 × pression)), ou 110 dans une seule gare. Ce sont des hypothèses de jeu, ni des mesures ni des optimums.
- **Pas un système de sécurité ferroviaire.** Le validateur contrôle la cohérence de la simulation (collisions, réservations, aiguillages, barrières, vitesses, autorité de mouvement) ; aucun test n'établit quoi que ce soit pour un réseau réel.
- Reproductibilité : en mode local, une graine fixe rejoue la même partie (« Recommencer » garde la graine courante ; seuls les incidents déclenchés à la main diffèrent). Avec Azure, latence et réponses varient d'une partie à l'autre. La neige décorative est le seul usage de `Math.random` et n'influence pas la simulation.

## 5. Interface et mesures

- **Langues** : français et anglais seulement ; toute autre langue du navigateur retombe sur le français ; il n'y a pas de mise en page de droite à gauche. Les textes anglais ont été écrits en même temps que les textes français par les auteurs de l'application, pas par un service de traduction, et n'ont pas été relus par un anglophone natif. Les noms de trains et les identifiants ne sont jamais traduits, et les détails d'erreur techniques destinés aux développeurs restent en français. Les appels déjà faits gardent la langue dans laquelle ils sont partis : changer de langue en pleine partie laisse donc les deux dans l'onglet Technique.
- **Langue et modèle** : les textes destinés au modèle existent dans les deux langues et ont été vérifiés en direct sur de petits échantillons (voir [MODEL.fr.md](MODEL.fr.md#langue-des-requêtes)). Les choix et les probabilités peuvent différer d'une langue à l'autre pour un même état : une comparaison entre langues n'est pas un banc d'essai. Une consigne personnalisée saisie dans une autre langue que celle de l'interface n'a pas été mesurée.
- **Fluidité** : la seule mesure vient d'Edge sans GPU (rendu logiciel), 5 à 6 images par seconde. Elle n'est pas représentative d'un poste normal et aucune mesure sur GPU n'a été faite. Sous environ 10 images par seconde, le temps simulé avance moins vite que la vitesse affichée (l'écart entre deux images est plafonné à 0,1 s). Le calcul de la simulation n'est pas en cause : 0,012 à 0,034 ms par pas mesurés hors navigateur.
- **Onglet masqué** : le navigateur suspend ou ralentit l'animation et la simulation ne rattrape pas son retard au retour.
- **Mobile** : la carte est volontairement petite (environ 322 × 232 px CSS sur l'émulation testée), lisible mais réduite ; les panneaux passent dessous, et la barre du haut se replie sur trois lignes sous 640 px. Testé en émulation d'écran, pas sur un appareil réel.
- **Historiques bornés** : courbes sur 240 points (un point toutes les 5 s simulées, soit 20 minutes simulées), 240 événements de journal au plus, 40 échanges Azure dans Technique.
- **Pression du réseau** : échelle de 0 à 2 (« 0,4 sur 2 · faible »), pas un pourcentage.
- **Accessibilité** : contraste du texte calculé à 6,37:1 au minimum ; les bordures structurelles sont discrètes par choix de design (environ 1,82:1). Aucun test avec un lecteur d'écran.
- **Navigateurs** : seul Edge (Chromium) a été exercé. Firefox et Safari ne l'ont pas été.

## 6. Méthode

- **Tests Vitest (100, répartis en 11 fichiers)** : contrat de décision et lecture stricte, transport Azure contre le faux point de terminaison (clé, jeton Entra, reprises, délais, secrets), configuration, simulation (déterminisme, sécurité sur longue durée, incidents, validateur indépendant, décisions externes : échéance, réponse tardive, réponses invalides), poste humain et revue pas à pas, serveur local (non configuré et faux Azure), réseau, et la couche de langues (parité des catalogues entre les deux langues, ordre de résolution, requêtes construites dans les deux langues dans les limites du contrat, messages du serveur). L'orchestrateur du navigateur n'a pas de test unitaire propre : seuls les parcours navigateur ci-dessous l'exercent.
- **`npm run smoke`** (Playwright + Edge, Azure non configuré) : 46 contrôles sur 46, aucune erreur de console. Il couvre l'écran du cadeau, les mises en page bureau et téléphone, les six onglets et le sélecteur de langue (détection de l'anglais d'après la langue du navigateur, bascule en direct, mémorisation, priorité de `?lang=`, traduction rétroactive du journal, messages du serveur dans la langue choisie). Le script compte 43 éléments `[data-train]` (34 voitures et 9 étiquettes) pour 9 trains.
- **`npm run e2e:azure`** (même outillage, faux Azure) : 35 contrôles sur 35, environ 4 minutes. Il pilote l'interface sur un serveur de l'application relié au faux Azure et vérifie : réponses valides (pastille, compteurs, en-tête `api-key`, état compact, questions typées, échanges du plus récent au plus ancien), pannes 503 (repli visible, pause sans nouvelle requête, reprise sur Azure), bascule manuelle pendant une requête en vol (réponse comptée « Tardive » et ignorée), requête plus lente que le délai du navigateur (« Sans réponse à temps »), zéro violation de sécurité, aucune fuite de la clé factice. Il a révélé un défaut réel, corrigé : l'onglet Technique ouvrait par défaut l'échange le plus ancien.
- `npm run e2e:policy` (deux consignes sur le même réseau en pause, via le vrai serveur et un Azure de test local) et `npm run e2e:human` (le poste humain : panne générale, entrée simultanée, ordre contradictoire, priorité A/B, confirmation, tout arrêter ; sur le contrôleur de secours, ou sur le déploiement configuré avec `--azure`) passent. Tous les parcours navigateur fixent la langue française, sauf le bloc anglais du test de fumée.
- Face à Azure en direct, les parcours navigateur peuvent échouer pour des raisons qui ne viennent pas de l'application : l'horloge de simulation est suspendue pendant qu'une réponse est attendue, et une erreur DNS passagère sur l'hôte Azure est rapportée comme un 502. Pour une exécution déterministe, démarrer le serveur avec une variable d'environnement `AZURE_ENDPOINT` vide.
- Ce qui n'a pas été exercé en navigateur : l'échéance naturelle d'une décision (environ 6 s réelles à ×2). Sous le rendu logiciel d'Edge sans GPU, la simulation avance trop lentement pour l'atteindre en moins de 12 s ; l'échéance et la réponse tardive sont couvertes par les tests de simulation, la lenteur côté navigateur par le dépassement du délai de 8 s.
- Tout cela se déroule contre un faux Azure ou sans Azure : cela ne remplace pas un essai réel.
- Sécurité : voir [SECURITY.fr.md](SECURITY.fr.md) (pas d'authentification de l'API locale au-delà de la boucle locale, dépendances non auditées).

## 7. Premier essai réel : quoi contrôler

1. Renseigner `.env` (voir le [README](../README.fr.md)), relancer `npm start`, ouvrir **Technique → Tester la connexion Azure**.
2. Lire la réponse brute et comparer la forme des probabilités avec [MODEL.fr.md](MODEL.fr.md).
3. Laisser tourner la simulation et observer la latence moyenne et la part de décisions « Azure », « Secours » et « Délai ». Si Azure est trop lent pour l'échéance, baisser la vitesse.
4. Vérifier côté Azure l'identité utilisée, les droits et les quotas du déploiement.
