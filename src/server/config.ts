import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { m } from '../shared/i18n';
import type { Msg } from '../shared/i18n';

export type AuthMode = 'auto' | 'key' | 'entra' | 'cli';

export interface ServerConfig {
  host: string;
  port: number;
  /** Mode hébergé (Azure App Service) : noms d'hôte publics acceptés. Vide = boucle locale uniquement. */
  publicHosts: string[];
  /** Origine de la RESSOURCE Foundry (jamais l'URL du projet), sans barre finale. */
  endpoint: string | null;
  deployment: string | null;
  apiKey: string | null;
  authMode: AuthMode;
  tenantId: string | null;
  /** Délai maximal d'une tentative vers Azure. */
  timeoutMs: number;
  maxAttempts: number;
  staticDir: string;
  /** Remarques non secrètes sur la configuration (affichées dans l'onglet Technique), rendues dans la langue de la requête. */
  problems: Msg[];
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
const isLoopbackHost = (h: string): boolean => LOOPBACK.has(h.toLowerCase().replace(/^\[|\]$/g, ''));

export function loadEnvFileIfPresent(path = '.env'): void {
  try {
    if (existsSync(path)) process.loadEnvFile(path);
  } catch {
    /* un .env illisible ne doit pas empêcher le démarrage en mode secours */
  }
}

export function loadConfig(env: Record<string, string | undefined> = process.env, overrides: Partial<ServerConfig> = {}): ServerConfig {
  const problems: Msg[] = [];
  const text = (k: string): string | null => {
    const v = env[k]?.trim();
    return v ? v : null;
  };

  const publicHosts: string[] = [];
  for (const h of (text('PUBLIC_HOSTS') ?? '').split(',')) {
    const v = h.trim().toLowerCase();
    if (!v) continue;
    if (/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(v)) publicHosts.push(v);
    else problems.push(m('server.cfg.publicHost', { host: v }));
  }

  let host = text('HOST') ?? (publicHosts.length ? '0.0.0.0' : '127.0.0.1');
  if (publicHosts.length) {
    if (host !== '0.0.0.0' && !isLoopbackHost(host)) {
      problems.push(m('server.cfg.hostHosted', { host }));
      host = '0.0.0.0';
    }
  } else if (!isLoopbackHost(host)) {
    problems.push(m('server.cfg.hostLoopback', { host }));
    host = '127.0.0.1';
  }
  let port = Number(text('PORT') ?? 4747);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    problems.push(m('server.cfg.port'));
    port = 4747;
  }

  let endpoint: string | null = null;
  const rawEndpoint = text('AZURE_ENDPOINT');
  if (rawEndpoint && !rawEndpoint.includes('<')) {
    try {
      const u = new URL(rawEndpoint);
      if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopbackHost(u.hostname))) {
        problems.push(m('server.cfg.https'));
      } else {
        if (u.pathname.replace(/\/+$/, '') !== '') problems.push(m('server.cfg.path'));
        endpoint = u.origin;
      }
    } catch {
      problems.push(m('server.cfg.endpointUrl'));
    }
  }

  let deployment = text('DEPLOYMENT_NAME');
  if (deployment && !/^[\w.-]{1,64}$/.test(deployment)) {
    problems.push(m('server.cfg.deployment'));
    deployment = null;
  }

  const apiKey = text('AZURE_API_KEY');
  const modeRaw = (text('AZURE_AUTH_MODE') ?? 'auto').toLowerCase();
  const authMode: AuthMode = modeRaw === 'key' || modeRaw === 'entra' || modeRaw === 'cli' ? modeRaw : 'auto';
  if (modeRaw !== authMode) problems.push(m('server.cfg.authMode'));
  if (authMode === 'key' && !apiKey) problems.push(m('server.cfg.keyMissing'));

  let tenantId = text('AZURE_TENANT_ID');
  if (tenantId && !/^[A-Za-z0-9._-]{1,128}$/.test(tenantId)) {
    problems.push(m('server.cfg.tenant'));
    tenantId = null;
  }

  return {
    host,
    port,
    publicHosts,
    endpoint,
    deployment,
    apiKey,
    authMode,
    tenantId,
    timeoutMs: 9000,
    maxAttempts: 3,
    staticDir: resolve(process.cwd(), 'dist', 'client'),
    problems,
    ...overrides,
  };
}

export function isConfigured(cfg: ServerConfig): boolean {
  if (!cfg.endpoint || !cfg.deployment) return false;
  if (cfg.authMode === 'key' && !cfg.apiKey) return false;
  return true;
}

export type EffectiveAuth = 'api-key' | 'entra-default' | 'entra-cli' | 'none';

export function effectiveAuth(cfg: ServerConfig): EffectiveAuth {
  if (!isConfigured(cfg)) return 'none';
  if (cfg.authMode === 'cli') return 'entra-cli';
  if (cfg.authMode === 'entra') return 'entra-default';
  if (cfg.authMode === 'key') return 'api-key';
  return cfg.apiKey ? 'api-key' : 'entra-default';
}
