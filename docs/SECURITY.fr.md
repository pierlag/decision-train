# Sécurité

[English](SECURITY.md) · Français

Périmètre : une démo qui tourne **en local, sur un poste personnel**, par défaut. Un mode hébergé existe pour la démo publique (voir [Mode hébergé](#mode-hébergé)) ; cela reste une démonstration, pas un service sur lequel s'appuyer. Ce document dit ce qui est protégé, comment, et ce qui ne l'est pas.

## Ce que l'on protège, et contre quoi

| Bien | Menace considérée |
|---|---|
| Clé d'API ou identité Entra de l'utilisateur | Fuite vers le navigateur, les journaux ou un autre hôte |
| Quota et coût du déploiement Azure | Appels déclenchés par une page web tierce ou en rafale |
| Cohérence de la simulation | Réponse d'Azure incorrecte, hors liste ou périmée |
| Navigateur | Contenu injecté, requêtes venues d'une autre origine, reliaison DNS |

Hors périmètre : un processus local malveillant ou un autre utilisateur de la même machine (voir « Risques résiduels »).

## Garde-fous du serveur local (`src/server/app.ts`, `config.ts`)

| Garde-fou | Effet |
|---|---|
| Écoute sur la boucle locale uniquement | Un `HOST` autre que 127.0.0.1, localhost ou ::1 est refusé au démarrage, avec une remarque affichée |
| Liste d'hôtes : `127.0.0.1`, `localhost`, `[::1]`, avec le bon port | Toute autre valeur de l'en-tête `Host` reçoit **421** : bloque la reliaison DNS |
| `POST` : `Origin` (s'il est présent) du même hôte que `Host`, en-tête `X-Decision-Rail: 1`, pas de `Sec-Fetch-Site: cross-site` | Sinon **403** `bad_origin` : une page tierce ne peut pas déclencher d'appel. Aucun en-tête CORS n'est émis |
| `Content-Type: application/json`, corps de 64 Ko au plus, validation stricte (`validateRequest`) | Requêtes mal formées ou démesurées refusées |
| Limitation de débit des appels qui atteindraient Azure : jeton de 3 requêtes par seconde (rafale de 4), 2 appels simultanés, sonde au plus toutes les 4 s | **429** `busy`, avant tout envoi à Azure |
| Délais du serveur HTTP : requête 30 s, en-têtes 10 s | Connexions lentes coupées |
| Fichiers statiques : `GET` et `HEAD` seulement ; chemin décodé puis résolu sous `dist/client` | **400** (encodage invalide ou octet NUL), **403** (chemin sortant du dossier), **404** (fichier absent), **405** (autre méthode) : aucune lecture hors du dossier servi. Un chemin sans extension inconnu renvoie `index.html` |
| En-têtes de réponse | `Content-Security-Policy` (ci-dessous), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`, `Cache-Control: no-store` sur l'API |
| En-tête de requête `X-Lang` (`fr` ou `en`), puis `Accept-Language` | Choisit seulement la langue des messages renvoyés par le serveur (erreurs, textes d'état). Lu par `parseLang` : seuls `fr` et `en` sont acceptés (un suffixe de région comme `en-GB` est ignoré), toute autre valeur est ignorée. Il n'est jamais transmis à Azure ni recopié dans une réponse |

Politique de contenu : `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`. Aucune ressource tierce n'est chargée : les polices sont servies localement. Le code source n'emploie ni `eval`, ni `new Function`, ni `innerHTML`, ni `dangerouslySetInnerHTML`.

Le choix de langue ne vit que dans le navigateur : clé `localStorage` `reseau-de-noel.lang` (valeur `fr` ou `en`) et paramètre d'adresse facultatif `?lang=`, qui passe par la même lecture stricte : seule la valeur lue (`fr` ou `en`) est utilisée, et c'est la seule chose réécrite dans l'adresse.

## Secrets et identité (`auth.ts`, `config.ts`)

- Les secrets ne sont lus que par le serveur (`.env` ou variables d'environnement). `.env` est ignoré par git ; `.env.example` ne contient aucune valeur secrète.
- Ils ne partent jamais vers le navigateur : `GET /api/status` n'expose que l'hôte du point de terminaison, le nom du déploiement, le mode d'authentification, l'état, des remarques non secrètes et des compteurs.
- Jetons Microsoft Entra : gardés **en mémoire** (cache avec cinq minutes de marge, appels simultanés fusionnés) ; l'application n'en écrit aucun sur disque (le cache propre à `az login` reste géré par Azure CLI). Un 401 déclenche un seul renouvellement.
- `redact()` retire jetons JWT, `Bearer …` et la clé d'API configurée des messages d'erreur (Azure ou Entra) avant qu'ils n'atteignent l'interface.
- Journalisation : le serveur n'écrit dans la console que sa bannière de démarrage et ses erreurs de démarrage. Aucune requête, aucun état, aucun corps de réponse n'est journalisé.
- Recommandation : préférer Microsoft Entra ID (`az login`) à une clé d'API. `AZURE_AUTH_MODE=cli` utilise l'identité d'`az login` sans parcourir toute la chaîne `DefaultAzureCredential`, qui pourrait retenir une autre identité ; `AZURE_TENANT_ID` fixe le répertoire. L'identité ne devrait avoir que le droit d'appeler le modèle sur cette ressource.

## Sortie vers Azure (`azure.ts`)

- **Une seule destination** : l'origine de `AZURE_ENDPOINT` (https obligatoire ; http toléré seulement vers la boucle locale, pour les tests) et le chemin fixe `/providers/microsoft/v1/systemone`. Le navigateur ne choisit ni l'adresse, ni le modèle, ni les en-têtes.
- `redirect: 'error'` : aucune redirection n'est suivie, les identifiants ne peuvent donc pas être renvoyés vers un autre hôte.
- 9 s par tentative, 3 tentatives, 15 s au total ; reprises seulement sur 429, 5xx et erreurs réseau, avec une attente bornée (`Retry-After` respecté dans cette limite).
- Le modèle appelé est toujours le **déploiement configuré**. Il n'existe aucune bascule automatique vers un autre modèle ou un autre déploiement ; après des échecs, c'est le contrôleur local qui prend le relais, puis le même déploiement est retenté.

## Entrées non fiables, des deux côtés

- **Serveur** : l'état et les questions venant du navigateur sont revalidés et bornés (8 questions, 12 288 octets d'état, tailles de texte plafonnées) avant tout envoi.
- **Client** : ce qui vient d'Azure est normalisé strictement, puis passe les gardes de décision (liste blanche, équité, faisabilité, péremption). Une réponse n'exécute rien : elle choisit parmi des options que l'application a elle-même proposées.
- **Texte libre limité.** Deux zones de saisie alimentent le modèle : la consigne personnalisée (480 caractères au plus, ajoutée aux `instructions` des prochaines questions) et la phrase du poste (420 caractères au plus, envoyée dans `state.order`). En dehors d'elles, l'état ne contient que des noms issus du simulateur (trains, gares, incidents, phrase de scénario), dans la langue de l'interface. Les deux zones sont limitées en longueur dans le navigateur, et le serveur revalide chaque requête (consignes de 1 200 caractères, état de 12 288 octets). Decision 1.1 n'a aucun outil et ne renvoie que des réponses typées : une consigne hostile peut au pire faire pencher un choix parmi des options que l'application a elle-même proposées ; la réponse passe ensuite les gardes de décision, et le validateur de sécurité ne lit jamais la consigne. Un état forgé par un appel direct à l'API ne peut pas non plus faire produire au modèle autre chose qu'une réponse typée.

## Sécurité de la simulation

Le validateur de sécurité (`safety.ts`) ne consulte jamais le contrôleur de décision : il relit l'état physique et déclenche un arrêt d'urgence de 5 s en cas de collision, de réservation manquante, d'aiguillage mal positionné, de barrière relevée, de dépassement d'autorité ou de vitesse. Les tests exigent zéro violation en fonctionnement normal, y compris avec un décideur adverse. Cela vaut **pour la simulation** : ce n'est pas un système de sécurité ferroviaire. La langue de l'interface n'a aucune influence dessus (un test vérifie que construire une requête laisse la simulation dans le même état dans les deux langues).

## Mode hébergé

Avec `PUBLIC_HOSTS` renseigné (liste de noms DNS séparés par des virgules ; un nom invalide est signalé comme problème de configuration non secret), le serveur écoute par défaut sur `0.0.0.0` et accepte ces noms dans l'en-tête `Host` (sur n'importe quel port), en plus des noms de la boucle locale. Tout le reste est inchangé : contrôle d'origine et en-tête `X-Decision-Rail`, limites de corps et d'état, limitation de débit globale, politique de contenu et en-têtes de réponse.

`infra/` (Bicep) crée un App Service Linux (HTTPS uniquement, TLS 1.2 au minimum, FTPS désactivé) avec une identité managée attribuée par le système et `AZURE_AUTH_MODE=entra`, et donne à cette identité le rôle « Foundry User » sur la ressource Foundry : aucune clé n'est stockée. Ce qui reste vrai sur une instance publique :

- L'API est **anonyme**. La limitation de débit (3 requêtes par seconde, rafale de 4, 2 appels simultanés) est globale, partagée par tous les visiteurs : un seul visiteur peut tout consommer, et chaque appel consomme de l'inférence sur le déploiement.
- Il n'y a ni authentification ni quota par visiteur.

## Risques résiduels

1. **Pas d'authentification de l'API locale** au-delà de la boucle locale, de la liste d'hôtes et de l'en-tête dédié. Tout processus local, et tout autre utilisateur d'une machine partagée, peut appeler `/api/decision/*` et consommer le quota ou l'identité configurés, dans les bornes de débit et de taille ci-dessus. À éviter : redirection de port, tunnel ou toute exposition du port 4747. En mode hébergé, cela vaut pour tout Internet (voir plus haut).
2. **`style-src 'unsafe-inline'`** : nécessaire aux styles en ligne du SVG et de React. Les scripts restent limités à `'self'`.
3. **Dépendances non auditées** : `npm audit` n'a pas été exécuté. `package-lock.json` est versionné ; `@azure/identity` est la dépendance sensible.
4. **Clé d'API en clair** dans `.env` (ignoré par git) si ce mode est choisi.
5. **HTTP sans TLS** sur la boucle locale, ce qui est usuel pour un poste local. Le mode hébergé n'accepte que HTTPS.
6. **Les appels Azure réels n'ont été faits qu'avec l'authentification Entra** (l'identité d'Azure CLI en local, l'identité managée sur la démo hébergée). Le mode de l'en-tête `api-key` n'a été exercé que contre le faux Azure des tests de ce dépôt.
