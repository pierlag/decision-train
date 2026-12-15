import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { normalizeResponse, validateRequest, type DecisionRequest } from '../src/shared/decision/contract';
import { tx } from '../src/shared/i18n';
import { AzureDecisionClient } from '../src/server/azure';
import { createAuthProvider, redact, type TokenCredentialLike } from '../src/server/auth';
import { loadConfig, type ServerConfig } from '../src/server/config';
import { FakeAzure } from './fakeAzure';

const request: DecisionRequest = {
  state: { clock: '17:03', trains: 3 },
  questions: {
    d1: { type: 'choice', instructions: 'Pick a train.', criteria: { E1: 'Express', O2: 'Omnibus' } },
    pressure: { type: 'score', instructions: 'How pressured?', criteria: ['low', 'medium', 'high'] },
    hold: { type: 'noul', instructions: 'Hold?', criteria: { true: 'hold', false: 'go' } },
  },
};

describe('contrat Decision', () => {
  it('valide une requête correcte et refuse les abus', () => {
    expect(validateRequest(request).ok).toBe(true);
    expect(validateRequest({ state: 'x', questions: {} }).ok).toBe(false);
    expect(validateRequest({ state: 'x', questions: { 'bad name!': request.questions.d1 } }).ok).toBe(false);
    expect(validateRequest({ state: 'x'.repeat(13000), questions: { a: request.questions.d1 } }).ok).toBe(false);
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`q${i}`, request.questions.d1]));
    expect(validateRequest({ state: 's', questions: many }).ok).toBe(false);
    expect(validateRequest({ state: 's', questions: { a: { type: 'score', instructions: 'x', criteria: ['seul'] } } }).ok).toBe(false);
    expect(validateRequest({ state: 's', questions: { a: { type: 'chat', instructions: 'x' } } }).ok).toBe(false);
  });

  it('normalise une réponse valide et rejette les valeurs hors contrat', () => {
    const good = normalizeResponse({ answers: FakeAzure.answersFor(request.questions) }, request);
    expect(good.ok).toBe(true);
    if (good.ok) {
      expect(good.answers.d1).toMatchObject({ type: 'choice', choice: 'O2' });
      expect(good.answers.pressure).toMatchObject({ type: 'score', mode: 1, label: 'medium' });
      expect(good.answers.hold).toMatchObject({ type: 'noul', noul: 0.8 });
    }
    const answers = FakeAzure.answersFor(request.questions) as any;
    answers.d1.choice = 'HORS_LISTE';
    expect(normalizeResponse({ answers }, request).ok).toBe(false);
    const a2 = FakeAzure.answersFor(request.questions) as any;
    a2.hold.noul = 1.4;
    expect(normalizeResponse({ answers: a2 }, request).ok).toBe(false);
    const a3 = FakeAzure.answersFor(request.questions) as any;
    delete a3.pressure;
    expect(normalizeResponse({ answers: a3 }, request).ok).toBe(false);
    expect(normalizeResponse({}, request).ok).toBe(false);
  });
});

describe('transport Azure (serveur factice)', () => {
  const fake = new FakeAzure();
  const KEY = crypto.randomUUID();
  const cfgFor = (extra: Record<string, string> = {}, over: Partial<ServerConfig> = {}): ServerConfig =>
    loadConfig({ AZURE_ENDPOINT: fake.url, DEPLOYMENT_NAME: 'decision-prod', AZURE_API_KEY: KEY, ...extra }, { maxAttempts: 3, timeoutMs: 600, ...over });

  beforeAll(async () => {
    await fake.start();
  });
  afterAll(async () => {
    await fake.stop();
  });

  it('envoie POST /providers/microsoft/v1/systemone avec api-key, déploiement et questions typées', async () => {
    fake.calls = [];
    fake.behavior = FakeAzure.ok();
    const cfg = cfgFor();
    const out = await new AzureDecisionClient(cfg, createAuthProvider(cfg)).evaluate(request);
    expect(out.ok).toBe(true);
    const call = fake.calls[0];
    expect(call.method).toBe('POST');
    expect(call.url).toBe('/providers/microsoft/v1/systemone');
    expect(call.headers['api-key']).toBe(KEY);
    expect(call.headers.authorization).toBeUndefined();
    expect(call.body.model).toBe('decision-prod');
    expect(call.body.questions.d1.type).toBe('choice');
    expect(call.body.questions.pressure.criteria).toEqual(['low', 'medium', 'high']);
    if (out.ok) {
      expect(out.requestId).toMatch(/^req-/);
      expect(out.usage).toEqual({ inputTokens: 120, outputTokens: 40 });
      expect(JSON.stringify(out)).not.toContain(KEY);
    }
  });

  it('utilise un jeton Bearer Entra mis en cache, et le rafraîchit une seule fois sur 401', async () => {
    fake.calls = [];
    let issued = 0;
    const credential: TokenCredentialLike = {
      getToken: async (scope) => {
        expect(scope).toBe('https://cognitiveservices.azure.com/.default');
        issued++;
        return { token: `tok-${issued}`, expiresOnTimestamp: Date.now() + 3_600_000 };
      },
    };
    const cfg = cfgFor({ AZURE_API_KEY: '', AZURE_AUTH_MODE: 'entra' });
    const auth = createAuthProvider(cfg, { credentialFactory: async () => credential });
    expect(auth.mode).toBe('entra-default');
    const client = new AzureDecisionClient(cfg, auth);
    fake.behavior = (call, n, res) => (n === 1 ? FakeAzure.json(res, 401, { error: { code: 'unauthorized', message: 'token expired' } }) : FakeAzure.ok()(call, n, res));
    const out = await client.evaluate(request);
    expect(out.ok).toBe(true);
    expect(fake.calls[0].headers.authorization).toBe('Bearer tok-1');
    expect(fake.calls[1].headers.authorization).toBe('Bearer tok-2');
    fake.behavior = FakeAzure.ok();
    await client.evaluate(request);
    expect(issued).toBe(2);
    expect(fake.calls[2].headers.authorization).toBe('Bearer tok-2');
  });

  it('réessaie sur 429 puis 503, et abandonne proprement après les tentatives', async () => {
    fake.calls = [];
    fake.behavior = (call, n, res) => (n < 3 ? FakeAzure.json(res, n === 1 ? 429 : 503, { error: { code: 'busy' } }, { 'Retry-After': '0' }) : FakeAzure.ok()(call, n, res));
    const cfg = cfgFor();
    const client = new AzureDecisionClient(cfg, createAuthProvider(cfg));
    const out = await client.evaluate(request);
    expect(out.ok).toBe(true);
    expect(fake.calls.length).toBe(3);
    fake.calls = [];
    fake.behavior = (_c, _n, res) => FakeAzure.json(res, 503, { error: { code: 'upstream_unavailable', message: 'down' } }, { 'Retry-After': '0' });
    const bad = await client.evaluate(request);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toMatchObject({ kind: 'unavailable', retryable: true, status: 503 });
    expect(fake.calls.length).toBe(3);
  });

  it('ne réessaie pas les erreurs définitives (400, 403, 404) et nomme le problème', async () => {
    const cfg = cfgFor();
    const client = new AzureDecisionClient(cfg, createAuthProvider(cfg));
    for (const [status, kind] of [[400, 'invalid_request'], [422, 'invalid_request'], [403, 'forbidden'], [404, 'not_found']] as const) {
      fake.calls = [];
      fake.behavior = (_c, _n, res) => FakeAzure.json(res, status, { error: { code: 'x', message: `échec ${status}` } });
      const out = await client.evaluate(request);
      expect(out.ok).toBe(false);
      if (!out.ok) expect(out.error.kind).toBe(kind);
      expect(fake.calls.length).toBe(1);
    }
  });

  it('expire proprement (timeout) sans bloquer', async () => {
    const cfg = cfgFor({}, { timeoutMs: 150, maxAttempts: 1 });
    fake.behavior = () => undefined;
    const t0 = Date.now();
    const out = await new AzureDecisionClient(cfg, createAuthProvider(cfg)).evaluate(request);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error.kind).toBe('timeout');
  });

  it('rejette une réponse mal formée et ne laisse fuir aucun secret', async () => {
    const cfg = cfgFor();
    const client = new AzureDecisionClient(cfg, createAuthProvider(cfg));
    fake.behavior = (_c, _n, res) => FakeAzure.json(res, 200, { answers: { d1: { type: 'choice', choice: 'Z', probabilities: {} } } });
    const bad = await client.evaluate(request);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.kind).toBe('invalid_response');
    fake.behavior = (_c, _n, res) => FakeAzure.json(res, 403, { error: { code: 'forbidden', message: `clé ${KEY} refusée, Bearer abcdefghijklmnop.qrstuvwxyz` } });
    const leak = await client.evaluate(request);
    expect(JSON.stringify(leak)).not.toContain(KEY);
    expect(redact(`Authorization: Bearer abcdefghijklmnop12345`)).toContain('[REDACTED]');
  });

  it('retourne not_configured sans appeler Azure', async () => {
    fake.calls = [];
    const cfg = loadConfig({}, {});
    const out = await new AzureDecisionClient(cfg, createAuthProvider(cfg)).evaluate(request);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error.kind).toBe('not_configured');
    expect(fake.calls.length).toBe(0);
  });
});

describe('configuration', () => {
  const said = (c: ServerConfig, lang: 'fr' | 'en') => c.problems.map((p) => tx(lang, p)).join(' ');
  it('refuse une écoute hors boucle locale et un endpoint non https', () => {
    const c = loadConfig({ HOST: '0.0.0.0', AZURE_ENDPOINT: 'http://exemple.invalid', DEPLOYMENT_NAME: 'd' });
    expect(c.host).toBe('127.0.0.1');
    expect(c.endpoint).toBeNull();
    expect(said(c, 'fr')).toMatch(/boucle locale/);
    expect(said(c, 'en')).toMatch(/loopback/);
  });
  it('ne conserve que l’hôte de la ressource', () => {
    const c = loadConfig({ AZURE_ENDPOINT: 'https://foundry.example.invalid/api/projects/p1/', DEPLOYMENT_NAME: 'dec' });
    expect(c.endpoint).toBe('https://foundry.example.invalid');
    expect(said(c, 'fr')).toMatch(/chemin/);
    expect(said(c, 'en')).toMatch(/path is ignored/);
  });
});
