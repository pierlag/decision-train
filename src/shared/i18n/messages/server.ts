import type { Catalog } from '../types';

/**
 * Messages du serveur local : erreurs HTTP renvoyées au navigateur (dans la langue de la requête), erreurs du client Azure,
 * authentification, remarques de configuration et lignes affichées dans la console au démarrage.
 */
export const server = {
  /* Réponses HTTP */
  'server.probeTooFast': { fr: 'Sondage trop fréquent : patientez quelques secondes.', en: 'Probe too frequent: wait a few seconds.' },
  'server.contentType': { fr: 'Content-Type application/json requis.', en: 'Content-Type application/json required.' },
  'server.bodyTooBig': { fr: 'Corps absent ou supérieur à {max} octets.', en: 'Body missing or larger than {max} bytes.' },
  'server.badJson': { fr: 'Corps JSON illisible.', en: 'Unreadable JSON body.' },
  'server.notConfigured': {
    fr: 'Azure n’est pas configuré : renseignez AZURE_ENDPOINT et DEPLOYMENT_NAME (voir .env.example).',
    en: 'Azure is not configured: set AZURE_ENDPOINT and DEPLOYMENT_NAME (see .env.example).',
  },
  'server.rate': { fr: 'Cadence maximale atteinte (3 requêtes par seconde).', en: 'Maximum rate reached (3 requests per second).' },
  'server.inflight': { fr: 'Trop de requêtes Azure simultanées.', en: 'Too many simultaneous Azure requests.' },
  'server.internal': { fr: 'Erreur interne du serveur.', en: 'Internal server error.' },
  'server.badOrigin': { fr: 'Origine ou en-tête de requête non autorisés.', en: 'Origin or request header not allowed.' },
  'server.postOnly': { fr: 'Méthode POST requise.', en: 'POST method required.' },
  'server.unknownRoute': { fr: 'Route inconnue.', en: 'Unknown route.' },
  'server.notBuilt': {
    fr: 'Le client n’est pas construit. Lancez « npm run build » puis « npm start ».',
    en: 'The client is not built. Run “npm run build” then “npm start”.',
  },
  'server.notFound': { fr: 'Introuvable', en: 'Not found' },
  'server.badHost': { fr: 'Hôte non autorisé : utilisez {url}', en: 'Host not allowed: use {url}' },

  /* Client Azure Decision */
  'server.azure.notConfigured': {
    fr: 'Azure n’est pas configuré (AZURE_ENDPOINT et DEPLOYMENT_NAME requis).',
    en: 'Azure is not configured (AZURE_ENDPOINT and DEPLOYMENT_NAME required).',
  },
  'server.azure.cancelled': { fr: 'Requête annulée par le client.', en: 'Request cancelled by the client.' },
  'server.azure.authFailed': { fr: 'Authentification impossible.', en: 'Authentication failed.' },
  'server.azure.notJson': { fr: 'Azure a renvoyé une réponse qui n’est pas du JSON.', en: 'Azure returned a response that is not JSON.' },
  'server.azure.invalidResponse': { fr: 'Réponse Azure invalide : {issues}', en: 'Invalid Azure response: {issues}' },
  'server.azure.unauthorized': { fr: 'Azure refuse l’authentification (401). {detail}', en: 'Azure rejected the authentication (401). {detail}' },
  'server.azure.forbidden': {
    fr: 'Accès refusé (403) : vérifiez le rôle sur la ressource. {detail}',
    en: 'Access denied (403): check the role on the resource. {detail}',
  },
  'server.azure.notFound': {
    fr: 'Point de terminaison ou déploiement introuvable (404). {detail}',
    en: 'Endpoint or deployment not found (404). {detail}',
  },
  'server.azure.refused': { fr: 'Requête refusée par Azure ({status}). {detail}', en: 'Request rejected by Azure ({status}). {detail}' },
  'server.azure.rateLimited': { fr: 'Limite de débit Azure atteinte (429).', en: 'Azure rate limit reached (429).' },
  'server.azure.unavailable': { fr: 'Service Azure indisponible ({status}). {detail}', en: 'Azure service unavailable ({status}). {detail}' },
  'server.azure.unexpected': { fr: 'Réponse inattendue d’Azure ({status}).', en: 'Unexpected response from Azure ({status}).' },
  'server.azure.timeout': { fr: 'Azure n’a pas répondu dans le délai imparti.', en: 'Azure did not respond within the time limit.' },
  'server.azure.network': { fr: 'Connexion à Azure impossible ({detail}).', en: 'Cannot connect to Azure ({detail}).' },
  'server.azure.networkUnknown': { fr: 'erreur', en: 'error' },
  'server.azure.failed': { fr: 'Échec inattendu.', en: 'Unexpected failure.' },

  /* Authentification */
  'server.auth.none': { fr: 'Aucune authentification configurée.', en: 'No authentication configured.' },
  'server.auth.noToken': { fr: 'Microsoft Entra ID n’a renvoyé aucun jeton.', en: 'Microsoft Entra ID returned no token.' },
  'server.auth.tokenUnavailable': { fr: 'Jeton Entra ID indisponible ({name}) : {detail}', en: 'Entra ID token unavailable ({name}): {detail}' },

  /* Remarques de configuration (affichées dans le badge et l’onglet Technique) */
  'server.cfg.publicHost': {
    fr: 'PUBLIC_HOSTS : « {host} » ignoré (nom d’hôte invalide).',
    en: 'PUBLIC_HOSTS: “{host}” ignored (invalid host name).',
  },
  'server.cfg.hostHosted': {
    fr: 'HOST={host} refusé en mode hébergé : 0.0.0.0 utilisé.',
    en: 'HOST={host} rejected in hosted mode: 0.0.0.0 used.',
  },
  'server.cfg.hostLoopback': {
    fr: 'HOST={host} refusé : le serveur n’écoute que sur la boucle locale (127.0.0.1).',
    en: 'HOST={host} rejected: the server only listens on the loopback interface (127.0.0.1).',
  },
  'server.cfg.port': { fr: 'PORT invalide : 4747 utilisé.', en: 'Invalid PORT: 4747 used.' },
  'server.cfg.https': { fr: 'AZURE_ENDPOINT doit utiliser https.', en: 'AZURE_ENDPOINT must use https.' },
  'server.cfg.path': {
    fr: 'AZURE_ENDPOINT : seul l’hôte de la ressource est utilisé (le chemin est ignoré).',
    en: 'AZURE_ENDPOINT: only the resource host is used (the path is ignored).',
  },
  'server.cfg.endpointUrl': { fr: 'AZURE_ENDPOINT n’est pas une URL valide.', en: 'AZURE_ENDPOINT is not a valid URL.' },
  'server.cfg.deployment': { fr: 'DEPLOYMENT_NAME contient des caractères non autorisés.', en: 'DEPLOYMENT_NAME contains disallowed characters.' },
  'server.cfg.authMode': { fr: 'AZURE_AUTH_MODE inconnu : « auto » utilisé.', en: 'Unknown AZURE_AUTH_MODE: “auto” used.' },
  'server.cfg.keyMissing': { fr: 'AZURE_AUTH_MODE=key exige AZURE_API_KEY.', en: 'AZURE_AUTH_MODE=key requires AZURE_API_KEY.' },
  'server.cfg.tenant': { fr: 'AZURE_TENANT_ID invalide : ignoré.', en: 'Invalid AZURE_TENANT_ID: ignored.' },

  /* Console au démarrage (langue : APP_LANG ou LANG, sinon français) */
  'server.console.title': { fr: 'Le Réseau de Noël / Decision Rail', en: 'The Christmas Railway / Decision Rail' },
  'server.console.address': { fr: '  Adresse locale : {url}  {mode}', en: '  Local address  : {url}  {mode}' },
  'server.console.hosted': { fr: '(hébergé : {hosts})', en: '(hosted: {hosts})' },
  'server.console.loopback': { fr: '(boucle locale uniquement)', en: '(loopback only)' },
  'server.console.provider': { fr: '  Fournisseur    : {text}', en: '  Provider       : {text}' },
  'server.console.azureOn': {
    fr: 'Azure Decision 1.1 configuré (déploiement « {deployment} », authentification {auth}) — non vérifié tant qu’aucune réponse n’est reçue',
    en: 'Azure Decision 1.1 configured (deployment “{deployment}”, authentication {auth}) — unverified until a response is received',
  },
  'server.console.azureOff': {
    fr: 'Azure non configuré → « Contrôleur local de secours » (voir .env.example)',
    en: 'Azure not configured → “Local fallback controller” (see .env.example)',
  },
  'server.console.note': { fr: '  Remarque       : {text}', en: '  Note           : {text}' },
  'server.console.portBusy': {
    fr: 'Le port {port} est déjà utilisé. Définissez PORT=… ou arrêtez l’autre processus.',
    en: 'Port {port} is already in use. Set PORT=… or stop the other process.',
  },
  'server.console.startFailed': { fr: 'Démarrage impossible : {message}', en: 'Cannot start: {message}' },
} as const satisfies Catalog;
