import type { DecisionFailure, DecisionOutcome, DecisionRequest, ErrorKind } from '../shared/decision/contract';
import { m, MsgError } from '../shared/i18n';
import { current, getLang } from './i18n';

export type ProviderState = 'not_configured' | 'unverified' | 'ready' | 'degraded' | 'unavailable';

export interface ProviderStatus {
  id: string;
  label: string;
  model: string;
  configured: boolean;
  state: ProviderState;
  deployment: string | null;
  endpointHost: string | null;
  auth: string;
  problems: string[];
}

export interface ServerStats {
  requests: number;
  ok: number;
  failed: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastError: { kind: ErrorKind; message: string; at: string } | null;
  consecutiveFailures: number;
}

export interface StatusPayload {
  app: string;
  version: string;
  provider: ProviderStatus;
  stats: ServerStats;
  server: { loopbackOnly: boolean; host: string; port: number; uptimeS: number; node: string };
}

/** `X-Lang` dit au serveur local dans quelle langue rédiger les messages qu’il renvoie. */
const statusHeaders = (): Record<string, string> => ({ 'X-Decision-Rail': '1', 'X-Lang': getLang() });
const jsonHeaders = (): Record<string, string> => ({ 'Content-Type': 'application/json', ...statusHeaders() });

export async function fetchStatus(signal?: AbortSignal): Promise<StatusPayload> {
  const res = await fetch('/api/status', { signal, cache: 'no-store', headers: statusHeaders() });
  if (!res.ok) throw new MsgError(m('api.statusHttp', { status: String(res.status) }));
  const data = (await res.json()) as StatusPayload;
  if (!data || typeof data !== 'object' || !data.provider) throw new MsgError(m('api.statusUnexpected'));
  return data;
}

const failure = (kind: ErrorKind, message: string, durationMs: number, status?: number): DecisionFailure => ({
  ok: false,
  error: { kind, message, retryable: kind === 'timeout' || kind === 'network' || kind === 'busy', ...(status ? { status } : {}) },
  durationMs,
});

const isOutcome = (x: unknown): x is DecisionOutcome => {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  if (o.ok === true) return typeof o.answers === 'object' && o.answers !== null;
  if (o.ok === false) {
    const e = o.error as Record<string, unknown> | undefined;
    return !!e && typeof e.kind === 'string' && typeof e.message === 'string';
  }
  return false;
};

async function post(path: string, body: unknown, signal: AbortSignal): Promise<DecisionOutcome> {
  const started = performance.now();
  try {
    const res = await fetch(path, { method: 'POST', headers: jsonHeaders(), body: body === undefined ? undefined : JSON.stringify(body), signal, cache: 'no-store' });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    const elapsed = performance.now() - started;
    if (isOutcome(data)) return data.ok ? data : { ...data, durationMs: typeof data.durationMs === 'number' ? data.durationMs : elapsed };
    return failure('invalid_response', current().t('api.invalid', { status: String(res.status) }), elapsed, res.status);
  } catch (e) {
    const elapsed = performance.now() - started;
    if (e instanceof DOMException && e.name === 'AbortError') return failure('timeout', current().t('api.timeout'), elapsed);
    return failure('network', current().t('api.unreachable'), elapsed);
  }
}

export const evaluate = (request: DecisionRequest, signal: AbortSignal): Promise<DecisionOutcome> => post('/api/decision/evaluate', request, signal);
export const probe = (signal: AbortSignal): Promise<DecisionOutcome> => post('/api/decision/probe', undefined, signal);
