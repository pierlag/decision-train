import http from 'node:http';
import type { AddressInfo } from 'node:net';

export interface FakeCall {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: any;
}

export type Behavior = (call: FakeCall, n: number, res: http.ServerResponse) => void;

/** Serveur Azure factice, utilisé UNIQUEMENT par les tests (jamais par l'application). */
export class FakeAzure {
  calls: FakeCall[] = [];
  behavior: Behavior = FakeAzure.ok();
  private server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body: any = null;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        body = null;
      }
      const call = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body };
      this.calls.push(call);
      this.behavior(call, this.calls.length, res);
    });
  });
  url = '';

  async start(): Promise<this> {
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((r) => this.server.close(() => r()));
  }

  static answersFor(questions: Record<string, any>, pick: (name: string, q: any) => any = () => undefined): Record<string, unknown> {
    const answers: Record<string, unknown> = {};
    for (const [name, q] of Object.entries<any>(questions)) {
      const forced = pick(name, q);
      if (q.type === 'choice') {
        const ids = Object.keys(q.criteria);
        const choice = forced ?? ids[ids.length - 1];
        const probabilities: Record<string, number> = {};
        ids.forEach((id) => (probabilities[id] = id === choice ? 0.7 : 0.3 / Math.max(1, ids.length - 1)));
        answers[name] = { type: 'choice', choice, confidence: 0.7, probabilities };
      } else if (q.type === 'score') {
        const n = q.criteria.length;
        const probabilities: Record<string, number> = {};
        for (let i = 0; i < n; i++) probabilities[String(i)] = i === 1 ? 0.6 : 0.4 / (n - 1);
        answers[name] = { type: 'score', score: 1.2, legend: q.criteria, probabilities, confidence: 0.6 };
      } else answers[name] = { type: 'noul', noul: forced ?? 0.8 };
    }
    return answers;
  }

  static json(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
    const s = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(s);
  }

  static ok(pick?: (name: string, q: any) => any): Behavior {
    return (call, _n, res) =>
      FakeAzure.json(res, 200, {
        model: 'Microsoft-Decision-1.1',
        answers: FakeAzure.answersFor(call.body.questions, pick),
        usage: { input_tokens: 120, output_tokens: 40 },
        evaluation_time_ms: 12.5,
        request_id: 'req-' + Math.random().toString(16).slice(2, 8),
      });
  }
}
