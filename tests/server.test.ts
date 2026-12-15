import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type App } from '../src/server/app';
import { loadConfig } from '../src/server/config';
import { FakeAzure } from './fakeAzure';

function raw(port: number, opts: { method?: string; path: string; headers?: Record<string, string>; body?: string }): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: opts.method ?? 'GET', path: opts.path, headers: opts.headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

const body = JSON.stringify({
  state: { n: 1 },
  questions: { d1: { type: 'choice', instructions: 'Pick.', criteria: { A: 'a', B: 'b' } } },
});
const post = (port: number, extra: Record<string, string> = {}, payload = body, path = '/api/decision/evaluate') =>
  raw(port, { method: 'POST', path, body: payload, headers: { 'Content-Type': 'application/json', 'X-Decision-Rail': '1', Host: `127.0.0.1:${port}`, ...extra } });

describe('serveur local — non configuré', () => {
  let app: App;
  let port = 0;
  beforeAll(async () => {
    app = createApp(loadConfig({}, { port: 0, staticDir: 'dist/__absent__' }));
    port = (await app.listen()).port;
  });
  afterAll(() => app.close());

  it('écoute uniquement sur la boucle locale', () => {
    expect((app.server.address() as any).address).toBe('127.0.0.1');
  });

  it('annonce honnêtement que le fournisseur n’est pas configuré', async () => {
    const r = await raw(port, { path: '/api/status' });
    const j = JSON.parse(r.text);
    expect(r.status).toBe(200);
    expect(j.provider).toMatchObject({ configured: false, state: 'not_configured', model: 'Microsoft-Decision-1.1', auth: 'none' });
    expect(j.server.loopbackOnly).toBe(true);
    expect(r.text).not.toMatch(/api[-_]?key/i);
  });

  it('refuse l’évaluation sans configuration (503 not_configured)', async () => {
    const r = await post(port);
    expect(r.status).toBe(503);
    expect(JSON.parse(r.text).error.kind).toBe('not_configured');
  });

  it('rejette les hôtes inattendus (anti DNS-rebinding)', async () => {
    const r = await raw(port, { path: '/api/status', headers: { Host: 'evil.example:' + port } });
    expect(r.status).toBe(421);
  });

  it('rejette les POST sans en-tête de requête ou d’origine étrangère', async () => {
    const noHeader = await raw(port, { method: 'POST', path: '/api/decision/evaluate', body, headers: { 'Content-Type': 'application/json', Host: `127.0.0.1:${port}` } });
    expect(noHeader.status).toBe(403);
    const cross = await post(port, { Origin: 'http://evil.example' });
    expect(cross.status).toBe(403);
    const same = await post(port, { Origin: `http://127.0.0.1:${port}` });
    expect(same.status).toBe(503);
  });

  it('valide strictement le corps', async () => {
    const r = await post(port, {}, JSON.stringify({ state: 's', questions: { 'a b': { type: 'noul', instructions: 'x' } } }));
    expect(r.status).toBe(400);
    expect(JSON.parse(r.text).error.kind).toBe('invalid_request');
    const nonJson = await post(port, {}, '{pas du json');
    expect(nonJson.status).toBe(400);
  });

  it('renvoie ses messages dans la langue de l’interface : X-Lang, puis Accept-Language, puis le français', async () => {
    const said = async (headers: Record<string, string>) => JSON.parse((await post(port, headers)).text).error.message as string;
    const fr = await said({});
    expect(fr).toBe('Azure n’est pas configuré : renseignez AZURE_ENDPOINT et DEPLOYMENT_NAME (voir .env.example).');
    const en = await said({ 'X-Lang': 'en' });
    expect(en).toBe('Azure is not configured: set AZURE_ENDPOINT and DEPLOYMENT_NAME (see .env.example).');
    expect(await said({ 'Accept-Language': 'en-GB,en;q=0.9,fr;q=0.5' })).toBe(en);
    expect(await said({ 'Accept-Language': 'en-GB', 'X-Lang': 'fr' })).toBe(fr);
    expect(await said({ 'Accept-Language': 'de-DE,de;q=0.9' })).toBe(fr);
    const badJson = await post(port, { 'X-Lang': 'en' }, '{not json');
    expect(JSON.parse(badJson.text).error.message).toBe('Unreadable JSON body.');
    const status = JSON.parse((await raw(port, { path: '/api/status', headers: { 'X-Lang': 'en' } })).text);
    expect(status.provider.problems.every((p: string) => !/[éèêà]/.test(p))).toBe(true);
  });

  it('n’expose ni chemin parent ni fichiers hors du dossier statique', async () => {
    const r = await raw(port, { path: '/..%2f..%2fpackage.json' });
    expect([400, 403, 404, 503]).toContain(r.status);
    expect(r.text).not.toContain('le-reseau-de-noel');
  });
});

describe('serveur — mode hébergé (PUBLIC_HOSTS)', () => {
  let app: App;
  let port = 0;
  beforeAll(async () => {
    app = createApp(loadConfig({ PUBLIC_HOSTS: 'railway.example.invalid', HOST: '127.0.0.1' }, { port: 0, staticDir: 'dist/__absent__' }));
    port = (await app.listen()).port;
  });
  afterAll(() => app.close());

  it('écoute sur toutes les interfaces par défaut', () => {
    expect(loadConfig({ PUBLIC_HOSTS: 'railway.example.invalid' }).host).toBe('0.0.0.0');
    expect(loadConfig({ PUBLIC_HOSTS: 'railway.example.invalid', HOST: '10.0.0.4' }).host).toBe('0.0.0.0');
  });

  it('accepte le nom public déclaré, même origine, et refuse les autres', async () => {
    const ok = await raw(port, { path: '/api/status', headers: { Host: 'railway.example.invalid' } });
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.text).server.loopbackOnly).toBe(false);
    const sameOrigin = await post(port, { Host: 'railway.example.invalid', Origin: 'https://railway.example.invalid' });
    expect(sameOrigin.status).toBe(503);
    const evil = await raw(port, { path: '/api/status', headers: { Host: 'evil.example' } });
    expect(evil.status).toBe(421);
  });
});

describe('serveur local — Azure factice configuré', () => {
  const fake = new FakeAzure();
  let app: App;
  let port = 0;
  const fakeKey = crypto.randomUUID();
  beforeAll(async () => {
    await fake.start();
    app = createApp(loadConfig({ AZURE_ENDPOINT: fake.url, DEPLOYMENT_NAME: 'dec', AZURE_API_KEY: fakeKey }, { port: 0, staticDir: 'dist/__absent__' }));
    port = (await app.listen()).port;
  });
  afterAll(async () => {
    await app.close();
    await fake.stop();
  });

  it('relaie la décision, normalise la réponse et ne divulgue pas la clé', async () => {
    fake.behavior = FakeAzure.ok((_n, q) => (q.type === 'choice' ? 'A' : undefined));
    const before = JSON.parse((await raw(port, { path: '/api/status' })).text);
    expect(before.provider).toMatchObject({ configured: true, state: 'unverified', auth: 'api-key', deployment: 'dec' });
    const r = await post(port);
    const j = JSON.parse(r.text);
    expect(r.status).toBe(200);
    expect(j.ok).toBe(true);
    expect(j.answers.d1.choice).toBe('A');
    expect(j.raw.answers.d1.probabilities.A).toBeGreaterThan(0.5);
    expect(r.text).not.toContain(fakeKey);
    const after = JSON.parse((await raw(port, { path: '/api/status' })).text);
    expect(after.provider.state).toBe('ready');
    expect(after.stats).toMatchObject({ requests: 1, ok: 1, failed: 0 });
    expect(JSON.stringify(after)).not.toContain(fakeKey);
  });

  it('traduit un refus Azure en erreur typée et marque le fournisseur indisponible', async () => {
    fake.behavior = (_c, _n, res) => FakeAzure.json(res, 403, { error: { code: 'forbidden', message: 'non' } });
    await new Promise((r) => setTimeout(r, 400));
    const r = await post(port);
    expect(r.status).toBe(502);
    expect(JSON.parse(r.text).error.kind).toBe('forbidden');
    const st = JSON.parse((await raw(port, { path: '/api/status' })).text);
    expect(st.provider.state).toBe('unavailable');
    expect(st.stats.lastError.kind).toBe('forbidden');
  });
});
