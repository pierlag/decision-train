import { normalizeResponse, isRecord, type DecisionOutcome, type DecisionRequest, type ErrorKind } from '../shared/decision/contract';
import { DEFAULT_LANG, m, tx } from '../shared/i18n';
import type { Lang, Msg } from '../shared/i18n';
import { AuthError, redact, type AuthProvider } from './auth';
import { isConfigured, type ServerConfig } from './config';

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface EvaluateOptions {
  timeoutMs?: number;
  /** Échéance globale (toutes tentatives comprises). */
  deadlineMs?: number;
  signal?: AbortSignal;
  /** Langue des messages d’erreur renvoyés au navigateur (celle de l’interface). */
  lang?: Lang;
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((res) => {
    const t = setTimeout(res, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      res();
    }, { once: true });
  });

function retryAfterMs(h: string | null): number | null {
  if (!h) return null;
  const s = Number(h);
  if (Number.isFinite(s)) return Math.max(0, s * 1000);
  const d = Date.parse(h);
  return Number.isFinite(d) ? Math.max(0, d - Date.now()) : null;
}

export class AzureDecisionClient {
  constructor(
    private readonly cfg: ServerConfig,
    private readonly auth: AuthProvider,
    private readonly fetchImpl: FetchLike = (u, i) => fetch(u, i),
  ) {}

  get url(): string {
    return `${this.cfg.endpoint}/providers/microsoft/v1/systemone`;
  }

  private scrub(text: string): string {
    return redact(text, [this.cfg.apiKey]).replace(/\s+/g, ' ').trim();
  }

  /**
   * POST {ressource}/providers/microsoft/v1/systemone avec { model: <déploiement>, state, questions }.
   * Réessaie (idempotent) sur 429 / 5xx / réseau avec attente bornée ; un 401 Entra déclenche un seul
   * rafraîchissement du jeton. Ne journalise ni ne renvoie jamais de clé ni de jeton.
   */
  async evaluate(request: DecisionRequest, opts: EvaluateOptions = {}): Promise<DecisionOutcome> {
    const started = Date.now();
    const lang = opts.lang ?? DEFAULT_LANG;
    const fail = (kind: ErrorKind, msg: Msg, retryable: boolean, attempts: number, status?: number): DecisionOutcome => ({
      ok: false,
      error: { kind, message: tx(lang, msg).trim(), retryable, ...(status ? { status } : {}) },
      durationMs: Date.now() - started,
      attempts,
    });
    if (!isConfigured(this.cfg)) return fail('not_configured', m('server.azure.notConfigured'), false, 0);

    const deadline = started + (opts.deadlineMs ?? 15_000);
    const body = JSON.stringify({ model: this.cfg.deployment, state: request.state, questions: request.questions });
    let refreshed = false;
    let last: DecisionOutcome | null = null;

    for (let attempt = 1; attempt <= this.cfg.maxAttempts; attempt++) {
      if (opts.signal?.aborted) return fail('network', m('server.azure.cancelled'), false, attempt - 1);
      let headers: Record<string, string>;
      try {
        headers = await this.auth.headers({ forceRefresh: refreshed });
      } catch (e) {
        return fail('unauthorized', e instanceof AuthError ? e.msg : m('server.azure.authFailed'), false, attempt);
      }

      const ctl = new AbortController();
      const remaining = Math.max(500, deadline - Date.now());
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        ctl.abort();
      }, Math.min(opts.timeoutMs ?? this.cfg.timeoutMs, remaining));
      const onAbort = (): void => ctl.abort();
      opts.signal?.addEventListener('abort', onAbort, { once: true });

      let retryDelay: number | null = null;
      try {
        const res = await this.fetchImpl(this.url, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' },
          body,
          signal: ctl.signal,
          redirect: 'error',
        });
        const text = await res.text();
        let json: unknown = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }

        if (res.ok) {
          if (json === null) {
            return fail('invalid_response', m('server.azure.notJson'), false, attempt, res.status);
          }
          const norm = normalizeResponse(json, request, lang);
          if (!norm.ok) return fail('invalid_response', m('server.azure.invalidResponse', { issues: norm.issues.slice(0, 3).join(' ') }), false, attempt, res.status);
          const r = isRecord(json) ? json : {};
          const usage = isRecord(r.usage)
            ? { inputTokens: typeof r.usage.input_tokens === 'number' ? r.usage.input_tokens : null, outputTokens: typeof r.usage.output_tokens === 'number' ? r.usage.output_tokens : null }
            : null;
          return {
            ok: true,
            requestId: typeof r.request_id === 'string' ? r.request_id : res.headers.get('x-request-id'),
            model: typeof r.model === 'string' ? r.model : null,
            deployment: this.cfg.deployment,
            durationMs: Date.now() - started,
            evaluationTimeMs: typeof r.evaluation_time_ms === 'number' ? r.evaluation_time_ms : null,
            usage,
            answers: norm.answers,
            raw: json,
            attempts: attempt,
          };
        }

        const detail = this.errorDetail(json, text);
        const status = res.status;
        if (status === 401) {
          last = fail('unauthorized', m('server.azure.unauthorized', { detail }), false, attempt, status);
          if (this.auth.mode.startsWith('entra') && !refreshed) {
            refreshed = true;
            continue;
          }
          return last;
        }
        if (status === 403) return fail('forbidden', m('server.azure.forbidden', { detail }), false, attempt, status);
        if (status === 404) return fail('not_found', m('server.azure.notFound', { detail }), false, attempt, status);
        if (status === 400 || status === 422) return fail('invalid_request', m('server.azure.refused', { status: String(status), detail }), false, attempt, status);
        if (status === 429) {
          last = fail('rate_limited', m('server.azure.rateLimited'), true, attempt, status);
          retryDelay = retryAfterMs(res.headers.get('retry-after')) ?? 800 * attempt;
        } else if (status >= 500) {
          last = fail('unavailable', m('server.azure.unavailable', { status: String(status), detail }), true, attempt, status);
          retryDelay = retryAfterMs(res.headers.get('retry-after')) ?? 600 * attempt;
        } else {
          return fail('internal', m('server.azure.unexpected', { status: String(status) }), false, attempt, status);
        }
      } catch (e) {
        if (opts.signal?.aborted && !timedOut) return fail('network', m('server.azure.cancelled'), false, attempt);
        last = timedOut
          ? fail('timeout', m('server.azure.timeout'), true, attempt)
          : fail('network', m('server.azure.network', { detail: e instanceof Error ? this.scrub(e.name + ' ' + (e.cause instanceof Error ? e.cause.message : e.message)).slice(0, 160) : m('server.azure.networkUnknown') }), true, attempt);
        retryDelay = 500 * attempt;
      } finally {
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', onAbort);
      }

      if (attempt >= this.cfg.maxAttempts || retryDelay === null) break;
      const wait = Math.min(retryDelay, 3000);
      if (Date.now() + wait >= deadline) break;
      await sleep(wait, opts.signal);
    }
    const f = last ?? fail('internal', m('server.azure.failed'), false, 0);
    if (!f.ok) f.durationMs = Date.now() - started;
    return f;
  }

  private errorDetail(json: unknown, text: string): string {
    if (isRecord(json)) {
      const e = isRecord(json.error) ? json.error : json;
      const code = typeof e.code === 'string' ? e.code : '';
      const message = typeof e.message === 'string' ? e.message : typeof e.detail === 'string' ? e.detail : '';
      const issues = isRecord(e.detail) && Array.isArray(e.detail.issues) ? e.detail.issues.slice(0, 2).map((i) => (isRecord(i) ? `${String(i.path)} : ${String(i.message)}` : '')).join(' ; ') : '';
      return this.scrub(`${code} ${message} ${issues}`).slice(0, 240);
    }
    return this.scrub(text).slice(0, 160);
  }
}
