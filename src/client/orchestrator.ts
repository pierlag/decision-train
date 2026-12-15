import type { Answer, DecisionRequest, DecisionSuccess, ErrorKind } from '../shared/decision/contract';
import { AZURE_LABEL, FALLBACK_LABEL, probeRequest } from '../shared/decision/contract';
import { m, MsgError } from '../shared/i18n';
import type { Lang, Msg, Txt } from '../shared/i18n';
import { buildRequest, interpret, resolveOpenLocally } from '../shared/sim/questions';
import type { BuiltRequest } from '../shared/sim/questions';
import { MAX_POLICY, policyText, translatePolicy } from '../shared/sim/policy';
import { evaluate as apiEvaluate, fetchStatus, probe as apiProbe } from './api';
import type { ProviderStatus, ServerStats } from './api';
import { getLang, langStore } from './i18n';
import type { I18n } from './i18n';
import type { Runner } from './runner';
import { createStore } from './store';
import { StepReview } from './stepReview';

const LOOP_MS = 200;
const MIN_GAP_MS = 700;
const CLIENT_TIMEOUT_MS = 8000;
const PROBE_TIMEOUT_MS = 12000;
const PRESSURE_EVERY_MS = 15000;
const BREAKER_FAILS = 3;
const COOLDOWN_RETRYABLE_MS = 20000;
const COOLDOWN_FATAL_MS = 60000;
const STATUS_EVERY_MS = 10000;
const KEEP = 40;
const BUSY_RETRIES = 5;
const BUSY_WAIT_MS = 400;
const PREF_KEY = 'reseau-de-noel.provider';
const DISMISSED_ERROR_KEY = 'reseau-de-noel.dismissed-azure-error';
const FATAL: ReadonlySet<ErrorKind> = new Set<ErrorKind>(['unauthorized', 'forbidden', 'not_found', 'not_configured', 'invalid_request']);

export type Preference = 'azure' | 'fallback';

export interface AppliedSummary {
  name: string;
  kind: string;
  value: string | boolean | number;
  /** La décision était déjà tranchée localement : la réponse n’a rien changé. */
  late: boolean;
  /** Choix refusé par un garde-fou déterministe : le contrôleur local a tranché à sa place. */
  rejected: boolean;
  reason: Txt;
  /** Phrase rédigée par l’application (pas par le modèle). */
  summary: Txt;
}

export interface Exchange {
  id: number;
  kind: 'decisions' | 'probe' | 'intent' | 'comparison';
  /** Langue des textes envoyés au modèle (la sonde de connexion est toujours en anglais). */
  lang: Lang;
  /** Instant simulé et heure affichée à l’émission. */
  simT: number;
  clock: string;
  wallTime: string;
  decisionIds: string[];
  request: DecisionRequest;
  status: 'pending' | 'ok' | 'error' | 'stale';
  durationMs: number | null;
  error: { kind: ErrorKind; message: string; status?: number } | null;
  response: DecisionSuccess | null;
  answers: Record<string, Answer> | null;
  applied: AppliedSummary[];
}

export interface Counters {
  sent: number;
  ok: number;
  failed: number;
  stale: number;
  late: number;
  rejected: number;
  lastLatencyMs: number | null;
  avgLatencyMs: number | null;
}

export interface OrchState {
  policy: string;
  preference: Preference;
  provider: ProviderStatus | null;
  serverStats: ServerStats | null;
  /** Dernier échec de lecture de l’état du serveur local : message structuré, rendu dans la langue courante. */
  statusError: Msg | null;
  dismissedServerError: string | null;
  /** Clé (`msgKey`) de l’erreur d’état déjà acquittée : stable même si la langue change. */
  dismissedStatusError: string | null;
  dismissedProbeId: number | null;
  inflight: boolean;
  probing: boolean;
  breakerUntil: number;
  failures: number;
  exchanges: Exchange[];
  counters: Counters;
  /** Qui tranche réellement en ce moment. */
  effective: Preference;
  now: number;
}

export type Tone = 'azure' | 'fallback' | 'idle';
export interface ProviderView {
  label: string;
  tone: Tone;
  detail: string;
  verified: boolean;
}

const emptyCounters = (): Counters => ({ sent: 0, ok: 0, failed: 0, stale: 0, late: 0, rejected: 0, lastLatencyMs: null, avgLatencyMs: null });

function readPreference(): Preference {
  try {
    return localStorage.getItem(PREF_KEY) === 'fallback' ? 'fallback' : 'azure';
  } catch {
    return 'azure';
  }
}

function serverErrorId(stats: ServerStats | null): string | null {
  return stats?.lastError ? `${stats.lastError.at}/${stats.failed}` : null;
}

function readDismissedError(): string | null {
  try { return sessionStorage.getItem(DISMISSED_ERROR_KEY); }
  catch { return null; } // Sans stockage, l'acquittement dure jusqu'au rechargement.
}

const msgKey = (msg: Msg | null): string | null => (msg ? JSON.stringify(msg) : null);

export function connectionNotices(s: OrchState) {
  const probe = s.exchanges.find(e => e.kind === 'probe');
  return {
    serverError: serverErrorId(s.serverStats) !== s.dismissedServerError ? s.serverStats?.lastError : null,
    statusError: msgKey(s.statusError) !== s.dismissedStatusError ? s.statusError : null,
    probe: probe?.status === 'error' && probe.id === s.dismissedProbeId ? null : probe,
  };
}

/** Libellé honnête du décideur actif : le secours ne se fait jamais passer pour Azure. */
export function describeProvider(s: OrchState, { t, tx }: I18n): ProviderView {
  const wait = Math.max(0, Math.ceil((s.breakerUntil - s.now) / 1000));
  if (s.effective === 'azure') {
    if (s.counters.ok === 0) return { label: AZURE_LABEL, tone: 'azure', detail: t('provider.waitingFirst'), verified: false };
    const ms = s.counters.avgLatencyMs;
    const detail = s.failures > 0 ? t('provider.unstable') : ms !== null ? t('provider.latency', { ms: String(ms) }) : t('provider.connected');
    return { label: AZURE_LABEL, tone: 'azure', detail, verified: true };
  }
  let detail = t('provider.manual');
  if (s.statusError) detail = t('provider.serverDown');
  else if (!s.provider) detail = t('provider.checking');
  else if (!s.provider.configured) detail = t('provider.notConfigured');
  else if (s.preference === 'azure' && s.breakerUntil > s.now) detail = t('provider.paused', { wait: String(wait) });
  return { label: tx(FALLBACK_LABEL), tone: s.provider ? 'fallback' : 'idle', detail, verified: false };
}

interface Inflight {
  id: number;
  ctl: AbortController;
  gen: number;
}

/**
 * Orchestrateur de décisions : relie le simulateur à Azure (via le serveur local) en un seul vol à la fois,
 * à cadence bornée, avec garde d’obsolescence, coupe-circuit et repli explicite sur le contrôleur local.
 */
export class Orchestrator {
  readonly store = createStore<OrchState>({
    policy: policyText('balanced', getLang()),
    preference: readPreference(),
    provider: null,
    serverStats: null,
    statusError: null,
    dismissedServerError: readDismissedError(),
    dismissedStatusError: null,
    dismissedProbeId: null,
    inflight: false,
    probing: false,
    breakerUntil: 0,
    failures: 0,
    exchanges: [],
    counters: emptyCounters(),
    effective: 'fallback',
    now: Date.now(),
  });
  private loop = 0;
  private statusTimer = 0;
  private flight: Inflight | null = null;
  private seq = 0;
  private gen = 0;
  private lastSentAt = 0;
  private lastPressureAt = 0;
  private offReset: (() => void) | null = null;
  private offLang: (() => void) | null = null;

  readonly review: StepReview;
  private offReview: (() => void) | null = null;
  constructor(private readonly runner: Runner) {
    this.review = new StepReview(runner, ()=>this.store.get().policy, ()=>this.canUseAzure(Date.now()),
      (request,signal)=>this.inspectPolicyOrOrder(request,signal), true);
  }

  start(): void {
    if (this.loop) return;
    this.offReset = this.runner.onReset(() => this.onSimReset());
    this.offReview = this.runner.store.subscribe(()=>this.review.sync());
    this.offLang = langStore.subscribe(() => this.onLang());
    void this.refreshStatus();
    this.statusTimer = window.setInterval(() => void this.refreshStatus(), STATUS_EVERY_MS);
    this.loop = window.setInterval(() => this.tick(), LOOP_MS);
  }

  stop(): void {
    window.clearInterval(this.loop);
    window.clearInterval(this.statusTimer);
    this.loop = 0;
    this.statusTimer = 0;
    this.offReset?.();
    this.offReview?.();
    this.offLang?.();
    this.flight?.ctl.abort();
  }

  /** Changement de langue : les consignes d’exemple suivent, les textes saisis à la main ne bougent pas, et les messages du serveur sont relus dans la nouvelle langue. */
  private onLang(): void {
    const policy = translatePolicy(this.store.get().policy, getLang());
    if (policy !== this.store.get().policy) this.store.patch({ policy });
    this.review.relocalize();
    void this.refreshStatus();
  }

  setPreference(p: Preference): void {
    try {
      localStorage.setItem(PREF_KEY, p);
    } catch {
      /* stockage indisponible : la préférence ne sera pas conservée */
    }

    this.store.patch({ preference: p });
    this.tick();
  }

  setPolicy(text: string): void {
    const policy = text.trim();
    if (!policy || policy.length > MAX_POLICY) throw new MsgError(m('orch.policyInvalid'));
    this.store.patch({policy});
  }

  setStepMode(on: boolean): void {
    const sim = this.runner.sim;
    if (this.runner.store.get().stepMode===on || sim.manualId || sim.allStopped) return;
    this.gen++;
    this.flight?.ctl.abort();
    for (const d of sim.openDecisions) d.sent=false;
    sim.decisionMode = on || this.canUseAzure(Date.now()) ? 'external' : 'local';
    this.runner.setStepMode(on);
    this.review.sync();
    this.tick();
  }

  dismissConnectionErrors(): void {
    const s = this.store.get();
    const id = serverErrorId(s.serverStats);
    if (id && id !== s.dismissedServerError) {
      try { sessionStorage.setItem(DISMISSED_ERROR_KEY, id); }
      catch { /* L'acquittement en mémoire reste disponible. */ }
    }
    const { probe } = connectionNotices(s);
    this.store.patch({
      dismissedServerError: id ?? s.dismissedServerError,
      dismissedStatusError: msgKey(s.statusError),
      dismissedProbeId: probe?.status === 'error' ? probe.id : s.dismissedProbeId,
    });
  }

  async refreshStatus(): Promise<void> {
    try {
      const st = await fetchStatus();
      this.store.patch({ provider: st.provider, serverStats: st.stats, statusError: null, dismissedStatusError: null });
    } catch (e) {
      this.store.patch({ statusError: e instanceof MsgError ? e.msg : m('api.statusUnreachable') });
    }
  }

  private canUseAzure(now: number): boolean {
    const s = this.store.get();
    return s.preference === 'azure' && !!s.provider?.configured && !s.statusError && now >= s.breakerUntil;
  }

  private onSimReset(): void {
    this.gen++;
    this.flight?.ctl.abort();
    this.lastPressureAt = 0;
  }

  private tick(): void {
    const now = Date.now();
    const sim = this.runner.sim;
    const useAzure = this.canUseAzure(now);
    const stepping = this.runner.store.get().stepMode;
    const mode = stepping || useAzure ? 'external' : 'local';
    if (sim.decisionMode !== mode) sim.decisionMode = mode;
    const effective: Preference = useAzure ? 'azure' : 'fallback';
    const s = this.store.get();
    if (s.effective !== effective || s.inflight !== (this.flight !== null) || Math.floor(s.now / 1000) !== Math.floor(now / 1000)) {
      this.store.patch({ effective, inflight: this.flight !== null, now });
    }
    if (stepping) return;
    if (!useAzure) {
      if (sim.openDecisions.length > 0) resolveOpenLocally(sim, 'local');
      return;
    }
    if (this.flight || now - this.lastSentAt < MIN_GAP_MS) return;
    const running = this.runner.store.get().running;
    const wantPressure = running && now - this.lastPressureAt >= PRESSURE_EVERY_MS;
    const built = buildRequest(sim, { maxDecisions: 6, includePressure: wantPressure, policy:s.policy, lang: getLang() });
    if (!built) return;
    this.send(built);
  }

  private record(ex: Exchange): void {
    this.store.set((s) => ({ ...s, exchanges: [ex, ...s.exchanges.filter((e) => e.id !== ex.id)].slice(0, KEEP) }));
  }

  private update(id: number, part: Partial<Exchange>): void {
    this.store.set((s) => ({ ...s, exchanges: s.exchanges.map((e) => (e.id === id ? { ...e, ...part } : e)) }));
  }

  private bump(part: (c: Counters) => Counters): void {
    this.store.set((s) => ({ ...s, counters: part(s.counters) }));
  }

  private latency(c: Counters, ms: number): Counters {
    const avg = c.avgLatencyMs === null ? Math.round(ms) : Math.round(c.avgLatencyMs * 0.7 + ms * 0.3);
    return { ...c, lastLatencyMs: Math.round(ms), avgLatencyMs: avg };
  }

  private newExchange(kind: Exchange['kind'], request: DecisionRequest, ids: string[], lang: Lang = getLang()): Exchange {
    const sim = this.runner.sim;
    return {
      id: ++this.seq,
      kind,
      lang,
      simT: sim.t,
      clock: this.runner.store.get().snap.clock,
      wallTime: new Date().toLocaleTimeString('fr-FR'),
      decisionIds: ids,
      request,
      status: 'pending',
      durationMs: null,
      error: null,
      response: null,
      answers: null,
      applied: [],
    };
  }

  private send(built: BuiltRequest): void {
    const ex = this.newExchange('decisions', built.request, built.decisionIds, built.lang);
    const ctl = new AbortController();
    const gen = this.gen;
    const started = performance.now();
    this.flight = { id: ex.id, ctl, gen };
    this.lastSentAt = Date.now();
    if (built.includesPressure) this.lastPressureAt = Date.now();
    this.record(ex);
    this.bump((c) => ({ ...c, sent: c.sent + 1 }));
    const timer = window.setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
    void apiEvaluate(built.request, ctl.signal)
      .then((outcome) => this.settle(ex.id, built, outcome, gen, performance.now() - started))
      .finally(() => {
        window.clearTimeout(timer);
        if (this.flight?.id === ex.id) this.flight = null;
        this.store.patch({ inflight: this.flight !== null });
      });
  }

  private settle(id: number, built: BuiltRequest, outcome: Awaited<ReturnType<typeof apiEvaluate>>, gen: number, wallMs: number): void {
    const sim = this.runner.sim;
    if (gen !== this.gen || built.arbitrationEpoch !== sim.arbitrationEpoch || sim.manualId || sim.allStopped) {
      this.update(id, { status: 'stale', durationMs: Math.round(wallMs) });
      this.bump((c) => ({ ...c, stale: c.stale + 1 }));
      return;
    }
    if (!outcome.ok) {
      this.update(id, { status: 'error', durationMs: Math.round(outcome.durationMs || wallMs), error: { kind: outcome.error.kind, message: outcome.error.message, status: outcome.error.status } });
      this.bump((c) => ({ ...c, failed: c.failed + 1 }));
      this.failure(outcome.error.kind);
      // Plus aucune décision n’attend Azure : le contrôleur local tranche tout de suite et le journal le dit.
      resolveOpenLocally(sim, outcome.error.kind === 'timeout' ? 'timeout' : 'local', built.decisionIds);
      void this.refreshStatus();
      return;
    }
    this.success(Math.round(wallMs));
    const staleLimit = Math.max(12, 6 * this.runner.store.get().speed) * 1.5;
    if (sim.t - built.t > staleLimit) {
      this.update(id, { status: 'stale', durationMs: Math.round(wallMs), response: outcome, answers: outcome.answers });
      this.bump((c) => ({ ...c, stale: c.stale + 1 }));
      return;
    }
    const applied = interpret(sim, built, outcome.answers).map<AppliedSummary>((a) => ({
      name: a.name,
      kind: a.kind,
      value: a.value,
      late: a.kind !== 'pressure' && a.record === null,
      rejected: !!a.record?.rejected,
      reason: a.record?.reason ?? '',
      summary: a.record?.summary ?? (a.kind === 'pressure' ? m('orch.pressureUpdated') : m('orch.late')),
    }));
    const late = applied.filter((a) => a.late).length;
    const rejected = applied.filter((a) => a.rejected).length;
    this.update(id, { status: 'ok', durationMs: Math.round(wallMs), response: outcome, answers: outcome.answers, applied });
    this.bump((c) => ({ ...c, late: c.late + late, rejected: c.rejected + rejected }));
    void this.refreshStatus();
  }

  private success(ms: number): void {
    this.bump((c) => ({ ...this.latency(c, ms), ok: c.ok + 1 }));
    this.store.patch({ failures: 0, breakerUntil: 0 });
  }

  private failure(kind: ErrorKind): void {
    const failures = this.store.get().failures + 1;
    const fatal = FATAL.has(kind);
    const trip = fatal || failures >= BREAKER_FAILS;
    this.store.patch({ failures, breakerUntil: trip ? Date.now() + (fatal ? COOLDOWN_FATAL_MS : COOLDOWN_RETRYABLE_MS) : this.store.get().breakerUntil });
  }

  async inspectPolicyOrOrder(request: DecisionRequest, signal: AbortSignal, ticketId?: string, lang: Lang = getLang()) {
    const ex = this.newExchange(ticketId ? 'intent' : 'comparison', request, ticketId ? [ticketId] : [], lang);
    this.record(ex);
    this.bump(c => ({...c,sent:c.sent+1}));
    let out = await apiEvaluate(request,signal);
    /* « busy » vient de la cadence du serveur local, pas d’Azure : on patiente puis on renvoie la même requête. */
    for (let i = 0; !out.ok && out.error.kind === 'busy' && i < BUSY_RETRIES && !signal.aborted; i++) {
      await new Promise<void>(done => {
        const t = window.setTimeout(done, BUSY_WAIT_MS * (i + 1));
        signal.addEventListener('abort', () => { window.clearTimeout(t); done(); }, { once: true });
      });
      if (!signal.aborted) out = await apiEvaluate(request,signal);
    }
    const stale = signal.aborted || (!!ticketId && (this.runner.sim.manualId!==ticketId || this.runner.sim.allStopped));
    if (stale) this.bump(c=>({...c,stale:c.stale+1}));
    else if (out.ok) this.success(out.durationMs);
    else { this.bump(c=>({...c,failed:c.failed+1})); this.failure(out.error.kind); }
    this.update(ex.id,out.ok ? {status:stale?'stale':'ok',durationMs:out.durationMs,response:out,answers:out.answers}
      : {status:stale?'stale':'error',durationMs:out.durationMs,error:out.error});
    return out;
  }

  /** Sonde manuelle : une vraie requête minimale vers Azure, journalisée comme les autres. */
  async probe(): Promise<void> {
    if (this.store.get().probing) return;
    const ex = this.newExchange('probe', probeRequest(), [], 'en');
    this.store.patch({ probing: true });
    this.record(ex);
    const ctl = new AbortController();
    const started = performance.now();
    const timer = window.setTimeout(() => ctl.abort(), PROBE_TIMEOUT_MS);
    try {
      const outcome = await apiProbe(ctl.signal);
      const wallMs = Math.round(performance.now() - started);
      if (outcome.ok) {
        this.success(wallMs);
        this.update(ex.id, { status: 'ok', durationMs: wallMs, response: outcome, answers: outcome.answers });
      } else {
        this.failure(outcome.error.kind);
        this.update(ex.id, { status: 'error', durationMs: wallMs, error: { kind: outcome.error.kind, message: outcome.error.message, status: outcome.error.status } });
        this.bump((c) => ({ ...c, failed: c.failed + 1 }));
      }
    } finally {
      window.clearTimeout(timer);
      this.store.patch({ probing: false });
      void this.refreshStatus();
    }
  }
}
