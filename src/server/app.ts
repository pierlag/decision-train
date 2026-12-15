import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import type { AddressInfo } from 'node:net';
import manifest from '../../package.json' with { type: 'json' };
import { AZURE_LABEL, MODEL_NAME, PROVIDER_ID, probeRequest, validateRequest, type DecisionOutcome, type ErrorKind } from '../shared/decision/contract';
import { DEFAULT_LANG, langFromAcceptLanguage, parseLang, t, tx } from '../shared/i18n';
import type { Lang } from '../shared/i18n';
import { AzureDecisionClient } from './azure';
import { createAuthProvider, type AuthProvider } from './auth';
import { effectiveAuth, isConfigured, type ServerConfig } from './config';

const MAX_BODY = 64 * 1024;
const MAX_INFLIGHT = 2;

/** Langue des messages renvoyés au navigateur : en-tête `X-Lang` de l’interface, sinon `Accept-Language`, sinon français. */
const requestLang = (req: http.IncomingMessage): Lang => {
  const explicit = req.headers['x-lang'];
  return parseLang(Array.isArray(explicit) ? explicit[0] : explicit) ?? langFromAcceptLanguage(req.headers['accept-language']) ?? DEFAULT_LANG;
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const STATUS_BY_KIND: Record<ErrorKind, number> = {
  invalid_request: 400,
  not_configured: 503,
  busy: 429,
  rate_limited: 429,
  unauthorized: 502,
  forbidden: 502,
  not_found: 502,
  unavailable: 502,
  invalid_response: 502,
  network: 502,
  timeout: 504,
  bad_origin: 403,
  internal: 500,
};

export interface ProviderStats {
  requests: number;
  ok: number;
  failed: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastError: { kind: ErrorKind; message: string; at: string } | null;
  consecutiveFailures: number;
}

export interface App {
  server: http.Server;
  stats: ProviderStats;
  listen(): Promise<AddressInfo>;
  close(): Promise<void>;
}

export interface AppDeps {
  client?: AzureDecisionClient;
  auth?: AuthProvider;
}

export function createApp(cfg: ServerConfig, deps: AppDeps = {}): App {
  const auth = deps.auth ?? createAuthProvider(cfg);
  const client = deps.client ?? new AzureDecisionClient(cfg, auth);
  const startedAt = Date.now();
  const stats: ProviderStats = { requests: 0, ok: 0, failed: 0, lastLatencyMs: null, avgLatencyMs: null, lastSuccessAt: null, lastError: null, consecutiveFailures: 0 };
  let actualPort = cfg.port;
  let inflight = 0;
  const bucket = { tokens: 4, at: Date.now() };
  let lastProbeAt = 0;

  const takeToken = (): boolean => {
    const now = Date.now();
    bucket.tokens = Math.min(4, bucket.tokens + ((now - bucket.at) / 1000) * 3);
    bucket.at = now;
    if (bucket.tokens < 1) return false;
    bucket.tokens -= 1;
    return true;
  };

  const providerState = (): 'not_configured' | 'unverified' | 'ready' | 'degraded' | 'unavailable' => {
    if (!isConfigured(cfg)) return 'not_configured';
    if (stats.requests === 0) return 'unverified';
    const k = stats.lastError?.kind;
    if (stats.consecutiveFailures >= 3 || (stats.consecutiveFailures > 0 && (k === 'unauthorized' || k === 'forbidden' || k === 'not_found'))) return 'unavailable';
    return stats.consecutiveFailures > 0 ? 'degraded' : 'ready';
  };

  const record = (o: DecisionOutcome): void => {
    stats.requests++;
    stats.lastLatencyMs = Math.round(o.durationMs);
    stats.avgLatencyMs = stats.avgLatencyMs === null ? Math.round(o.durationMs) : Math.round(stats.avgLatencyMs * 0.7 + o.durationMs * 0.3);
    if (o.ok) {
      stats.ok++;
      stats.consecutiveFailures = 0;
      stats.lastSuccessAt = new Date().toISOString();
    } else {
      stats.failed++;
      stats.consecutiveFailures++;
      stats.lastError = { kind: o.error.kind, message: o.error.message, at: new Date().toISOString() };
    }
  };

  const hostOk = (h: string | undefined): boolean => {
    if (!h) return false;
    const pub = /^([a-z0-9.-]+)(?::\d+)?$/i.exec(h);
    if (pub && cfg.publicHosts.includes(pub[1].toLowerCase())) return true;
    const m = /^(127\.0\.0\.1|localhost|\[::1\])(?::(\d+))?$/i.exec(h);
    if (!m) return false;
    return Number(m[2] ?? 80) === actualPort;
  };

  const baseHeaders = (): Record<string, string> => ({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
  });

  const sendJson = (res: http.ServerResponse, status: number, body: unknown): void => {
    const data = JSON.stringify(body);
    res.writeHead(status, { ...baseHeaders(), 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(data) });
    res.end(data);
  };
  const sendError = (res: http.ServerResponse, kind: ErrorKind, message: string, retryable = false): void =>
    sendJson(res, STATUS_BY_KIND[kind], { ok: false, error: { kind, message, retryable }, durationMs: 0 });

  const readBody = (req: http.IncomingMessage): Promise<string | null> =>
    new Promise((resolveBody) => {
      let size = 0;
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BODY) {
          resolveBody(null);
          req.destroy();
          return;
        }
        chunks.push(c);
      });
      req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => resolveBody(null));
    });

  const status = (lang: Lang): unknown => ({
    app: 'decision-rail',
    version: manifest.version,
    provider: {
      id: PROVIDER_ID,
      label: AZURE_LABEL,
      model: MODEL_NAME,
      configured: isConfigured(cfg),
      state: providerState(),
      deployment: cfg.deployment,
      endpointHost: cfg.endpoint ? new URL(cfg.endpoint).host : null,
      auth: effectiveAuth(cfg),
      problems: cfg.problems.map((p) => tx(lang, p)),
    },
    stats,
    server: { loopbackOnly: cfg.publicHosts.length === 0, host: cfg.host, port: actualPort, uptimeS: Math.round((Date.now() - startedAt) / 1000), node: process.version },
  });

  async function evaluate(req: http.IncomingMessage, res: http.ServerResponse, probe: boolean): Promise<void> {
    const lang = requestLang(req);
    let request;
    if (probe) {
      if (Date.now() - lastProbeAt < 4000) return sendError(res, 'busy', t(lang, 'server.probeTooFast'), true);
      lastProbeAt = Date.now();
      request = probeRequest();
    } else {
      if (!/^application\/json/i.test(req.headers['content-type'] ?? '')) return sendError(res, 'invalid_request', t(lang, 'server.contentType'));
      const text = await readBody(req);
      if (text === null) return sendError(res, 'invalid_request', t(lang, 'server.bodyTooBig', { max: MAX_BODY }));
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return sendError(res, 'invalid_request', t(lang, 'server.badJson'));
      }
      const v = validateRequest(parsed, lang);
      if (!v.ok) return sendError(res, 'invalid_request', v.message);
      request = v.value;
    }
    if (!isConfigured(cfg)) return sendError(res, 'not_configured', t(lang, 'server.notConfigured'));
    if (!takeToken()) return sendError(res, 'busy', t(lang, 'server.rate'), true);
    if (inflight >= MAX_INFLIGHT) return sendError(res, 'busy', t(lang, 'server.inflight'), true);

    inflight++;
    const ctl = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) ctl.abort();
    });
    try {
      const outcome = await client.evaluate(request, { signal: ctl.signal, lang });
      record(outcome);
      if (res.writableEnded || res.destroyed) return;
      if (outcome.ok) sendJson(res, 200, outcome);
      else sendJson(res, STATUS_BY_KIND[outcome.error.kind] ?? 502, outcome);
    } catch {
      if (!res.writableEnded && !res.destroyed) sendError(res, 'internal', t(lang, 'server.internal'));
    } finally {
      inflight--;
    }
  }

  function serveStatic(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): void {
    const root = resolve(cfg.staticDir);
    if (!existsSync(join(root, 'index.html'))) {
      res.writeHead(503, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(t(requestLang(req), 'server.notBuilt'));
      return;
    }
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, baseHeaders());
      res.end();
      return;
    }
    if (rel.includes('\0')) {
      res.writeHead(400, baseHeaders());
      res.end();
      return;
    }
    let file = resolve(root, '.' + (rel.startsWith('/') ? rel : '/' + rel));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403, baseHeaders());
      res.end();
      return;
    }
    let isFile = false;
    try {
      isFile = statSync(file).isFile();
    } catch {
      isFile = false;
    }
    if (!isFile) {
      if (extname(rel) !== '') {
        res.writeHead(404, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(t(requestLang(req), 'server.notFound'));
        return;
      }
      file = join(root, 'index.html');
    }
    const ext = extname(file).toLowerCase();
    const headers: Record<string, string | number> = { ...baseHeaders(), 'Content-Type': MIME[ext] ?? 'application/octet-stream' };
    if (ext === '.html') {
      headers['Content-Security-Policy'] = CSP;
      headers['Cache-Control'] = 'no-cache';
    } else if (rel.startsWith('/assets/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    else headers['Cache-Control'] = 'no-cache';
    headers['Content-Length'] = statSync(file).size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (!hostOk(req.headers.host)) {
      res.writeHead(421, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(t(requestLang(req), 'server.badHost', { url: `http://127.0.0.1:${actualPort}` }));
      return;
    }
    const method = req.method ?? 'GET';
    if (method === 'POST') {
      const origin = req.headers.origin;
      let originOk = true;
      if (origin !== undefined) {
        try {
          originOk = new URL(origin).host.toLowerCase() === String(req.headers.host).toLowerCase();
        } catch {
          originOk = false;
        }
      }
      if (!originOk || req.headers['x-decision-rail'] !== '1' || req.headers['sec-fetch-site'] === 'cross-site') {
        return sendError(res, 'bad_origin', t(requestLang(req), 'server.badOrigin'));
      }
    }

    const path = url.pathname;
    if (path === '/api/health' && method === 'GET') return sendJson(res, 200, { ok: true });
    if (path === '/api/status' && method === 'GET') return sendJson(res, 200, status(requestLang(req)));
    if (path === '/api/decision/evaluate' || path === '/api/decision/probe') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return sendError(res, 'invalid_request', t(requestLang(req), 'server.postOnly'));
      }
      void evaluate(req, res, path.endsWith('/probe'));
      return;
    }
    if (path.startsWith('/api/')) return sendJson(res, 404, { ok: false, error: { kind: 'not_found', message: t(requestLang(req), 'server.unknownRoute'), retryable: false } });
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...baseHeaders(), Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    serveStatic(req, res, path);
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;

  return {
    server,
    stats,
    listen: () =>
      new Promise((resolveListen, reject) => {
        server.once('error', reject);
        server.listen(cfg.port, cfg.host, () => {
          const addr = server.address() as AddressInfo;
          actualPort = addr.port;
          resolveListen(addr);
        });
      }),
    close: () =>
      new Promise((resolveClose) => {
        server.close(() => resolveClose());
        server.closeAllConnections();
      }),
  };
}
