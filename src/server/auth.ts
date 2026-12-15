import { m, MsgError } from '../shared/i18n';
import type { Msg } from '../shared/i18n';
import { effectiveAuth, type ServerConfig } from './config';

export const TOKEN_SCOPE = 'https://cognitiveservices.azure.com/.default';

export interface TokenCredentialLike {
  getToken(scope: string): Promise<{ token: string; expiresOnTimestamp: number } | null>;
}

/** Erreur d’authentification à message structuré : le serveur la rend dans la langue de la requête. */
export class AuthError extends MsgError {
  constructor(msg: Msg) {
    super(msg);
    this.name = 'AuthError';
  }
}

/** Retire tout ce qui ressemble à un secret (jeton JWT, en-tête Bearer, clé) avant d'afficher un message. */
export function redact(text: string, secrets: Array<string | null | undefined> = []): string {
  let out = text.replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, '[REDACTED]').replace(/Bearer\s+[\w.~+/=-]{12,}/gi, 'Bearer [REDACTED]');
  for (const s of secrets) if (s && s.length >= 6) out = out.split(s).join('[REDACTED]');
  return out;
}

export interface AuthProvider {
  readonly mode: ReturnType<typeof effectiveAuth>;
  headers(opts?: { forceRefresh?: boolean }): Promise<Record<string, string>>;
}

export interface AuthDeps {
  /** Injectable pour les tests ; par défaut, @azure/identity chargé à la demande. */
  credentialFactory?: (mode: 'entra-default' | 'entra-cli', tenantId: string | null) => Promise<TokenCredentialLike>;
  now?: () => number;
}

const SKEW_MS = 5 * 60_000;

async function defaultFactory(mode: 'entra-default' | 'entra-cli', tenantId: string | null): Promise<TokenCredentialLike> {
  const identity = await import('@azure/identity');
  const options = tenantId ? { tenantId } : {};
  return mode === 'entra-cli' ? new identity.AzureCliCredential(options) : new identity.DefaultAzureCredential(options);
}

export function createAuthProvider(cfg: ServerConfig, deps: AuthDeps = {}): AuthProvider {
  const mode = effectiveAuth(cfg);
  const now = deps.now ?? Date.now;

  if (mode === 'api-key') {
    const key = cfg.apiKey as string;
    return { mode, headers: async () => ({ 'api-key': key }) };
  }
  if (mode === 'none') {
    return {
      mode,
      headers: async () => {
        throw new AuthError(m('server.auth.none'));
      },
    };
  }

  let credential: Promise<TokenCredentialLike> | null = null;
  let cached: { token: string; expires: number } | null = null;
  let inflight: Promise<string> | null = null;

  const fetchToken = async (): Promise<string> => {
    try {
      credential ??= (deps.credentialFactory ?? defaultFactory)(mode, cfg.tenantId);
      const cred = await credential;
      const result = await cred.getToken(TOKEN_SCOPE);
      if (!result?.token) throw new AuthError(m('server.auth.noToken'));
      cached = { token: result.token, expires: result.expiresOnTimestamp };
      return result.token;
    } catch (e) {
      credential = null;
      if (e instanceof AuthError) throw e;
      const name = e instanceof Error ? e.name : 'Error';
      const msg = e instanceof Error ? e.message : String(e);
      throw new AuthError(m('server.auth.tokenUnavailable', { name, detail: redact(msg).replace(/\s+/g, ' ').slice(0, 220) }));
    }
  };

  return {
    mode,
    async headers(opts = {}) {
      if (!opts.forceRefresh && cached && now() < cached.expires - SKEW_MS) return { Authorization: `Bearer ${cached.token}` };
      inflight ??= fetchToken().finally(() => {
        inflight = null;
      });
      return { Authorization: `Bearer ${await inflight}` };
    },
  };
}
