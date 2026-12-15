import { Sim } from '../shared/sim/engine';
import type { IncidentTarget } from '../shared/sim/incidents';
import { DT } from '../shared/sim/kinematics';
import { simulateCentralOutage } from '../shared/sim/scenario';
import type { Incident, IncidentKind, PanelSnapshot } from '../shared/sim/types';
import { createStore } from './store';

export const SPEEDS = [1, 2, 4, 8] as const;
const MAX_STEPS_PER_FRAME = 48;
const PANEL_EVERY_MS = 250;
/** Au-delà de ce saut (unités) entre deux pas, la pose n’est pas interpolée (réapparition, remise à zéro). */
const SNAP_JUMP = 60;

export interface RunnerState {
  running: boolean;
  stepMode: boolean;
  speed: number;
  seed: number;
  generation: number;
  snap: PanelSnapshot;
}

interface PoseBuf {
  n: number;
  prev: Float64Array;
  cur: Float64Array;
}

export interface PoseOut {
  x: number;
  y: number;
  a: number;
}

export type FrameListener = (now: number, dtReal: number) => void;

/**
 * Boucle de simulation du navigateur : pas fixe de 0,1 s simulée, vitesse 1× à 8×, interpolation des poses
 * entre les deux derniers pas pour un mouvement fluide même à 1×. Le serveur ne fait que relayer Azure.
 */
export class Runner {
  readonly sim = new Sim({ seed: 1, decisionMode: 'local' });
  readonly store = createStore<RunnerState>({
    running: true,
    stepMode: false,
    speed: 2,
    seed: 1,
    generation: 0,
    snap: this.sim.panelSnapshot(),
  });
  alpha = 0;
  private bufs: PoseBuf[] = [];
  private acc = 0;
  private last = 0;
  private raf = 0;
  private panelAt = 0;
  private frameListeners = new Set<FrameListener>();
  private stepListeners = new Set<() => void>();
  private resetListeners = new Set<() => void>();

  constructor() {
    this.capture('prev');
    this.capture('cur');
    this.applySpeed(2);
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number): void => {
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  onFrame(fn: FrameListener): () => void {
    this.frameListeners.add(fn);
    return () => {
      this.frameListeners.delete(fn);
    };
  }

  onReset(fn: () => void): () => void {
    this.resetListeners.add(fn);
    return () => {
      this.resetListeners.delete(fn);
    };
  }

  onStep(fn: () => void): () => void {
    this.stepListeners.add(fn);
    return () => { this.stepListeners.delete(fn); };
  }

  private frame(now: number): void {
    const dtReal = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const st = this.store.get();
    if (st.running && !this.stepTicket && !this.sim.manualId && !this.sim.allStopped) {
      this.acc += dtReal * st.speed;
      let steps = Math.floor(this.acc / DT + 1e-9);
      if (steps > 0) {
        this.acc -= steps * DT;
        if (steps > MAX_STEPS_PER_FRAME) {
          steps = MAX_STEPS_PER_FRAME;
          this.acc = Math.min(this.acc, DT * 0.999);
        }
        for (let i = 0; i < steps; i++) {
          if (i === steps - 1) this.capture('prev');
          this.sim.step();
          for (const fn of this.stepListeners) fn();
          if (st.stepMode && this.sim.openDecisions.length) break;
        }
        this.capture('cur');
      }
      this.alpha = Math.min(1, Math.max(0, this.acc / DT));
      if (this.sim.manualId || this.stepTicket) {
        this.alpha = 1;
        this.acc = 0;
        this.publish(now);
      } else if (now - this.panelAt >= PANEL_EVERY_MS) this.publish(now);
    }
    for (const fn of this.frameListeners) fn(now, dtReal);
  }

  /** Publie un instantané pour les panneaux (dérivé de l’état réel du simulateur). */
  publish(now: number = performance.now()): void {
    this.panelAt = now;
    this.store.patch({ snap: this.sim.panelSnapshot() });
  }

  private capture(which: 'prev' | 'cur'): void {
    const trains = this.sim.trains;
    for (let i = 0; i < trains.length; i++) {
      const poses = this.sim.carPoses(trains[i]);
      let b = this.bufs[i];
      if (!b || b.n !== poses.length) {
        b = { n: poses.length, prev: new Float64Array(poses.length * 3), cur: new Float64Array(poses.length * 3) };
        this.bufs[i] = b;
      }
      const arr = b[which];
      for (let j = 0; j < poses.length; j++) {
        arr[j * 3] = poses[j].x;
        arr[j * 3 + 1] = poses[j].y;
        arr[j * 3 + 2] = poses[j].a;
      }
    }
  }

  /** Pose interpolée du véhicule `car` du train `train`. */
  pose(train: number, car: number, out: PoseOut): PoseOut {
    const b = this.bufs[train];
    const k = car * 3;
    const px = b.prev[k];
    const py = b.prev[k + 1];
    const dx = b.cur[k] - px;
    const dy = b.cur[k + 1] - py;
    if (dx * dx + dy * dy > SNAP_JUMP * SNAP_JUMP) {
      out.x = b.cur[k];
      out.y = b.cur[k + 1];
      out.a = b.cur[k + 2];
      return out;
    }
    let da = b.cur[k + 2] - b.prev[k + 2];
    if (da > Math.PI) da -= Math.PI * 2;
    else if (da < -Math.PI) da += Math.PI * 2;
    out.x = px + dx * this.alpha;
    out.y = py + dy * this.alpha;
    out.a = b.prev[k + 2] + da * this.alpha;
    return out;
  }

  carCount(train: number): number {
    return this.bufs[train]?.n ?? 0;
  }

  setRunning(running: boolean): void {
    if (running && (this.sim.manualId || this.sim.allStopped || this.stepTicket)) return;
    this.store.patch({ running });
    if (running) this.last = performance.now();
  }

  get stepTicket() {
    return this.store.get().stepMode && !this.sim.manualId && !this.sim.allStopped ? this.sim.openDecisions[0] : undefined;
  }

  setStepMode(stepMode: boolean): void {
    this.acc = 0;
    this.last = performance.now();
    this.store.patch({stepMode, snap:this.sim.panelSnapshot()});
  }

  stageOutage(): boolean {
    if (this.store.get().stepMode) return false;
    const ticket = simulateCentralOutage(this.sim);
    this.acc = this.alpha = 0;
    this.capture('prev');
    this.capture('cur');
    this.publish();
    return !!ticket;
  }

  private applySpeed(speed: number): void {
    // Une décision laissée à Azure dispose de ~6 s réelles avant l’arbitrage local, quelle que soit la vitesse.
    this.sim.decisionTimeout = Math.max(12, 6 * speed);
  }

  setSpeed(speed: number): void {
    this.applySpeed(speed);
    this.store.patch({ speed });
  }

  reset(seed?: number): void {
    const s = seed ?? this.store.get().seed;
    this.sim.reset(s);
    this.acc = 0;
    this.alpha = 0;
    this.capture('prev');
    this.capture('cur');
    this.store.patch({ seed: this.sim.seed, generation: this.store.get().generation + 1, snap: this.sim.panelSnapshot() });
    for (const fn of [...this.resetListeners]) fn();
  }

  trigger(kind: IncidentKind, target?: IncidentTarget): Incident | null {
    const inc = this.sim.triggerIncident(kind, target);
    this.publish();
    return inc;
  }

  clearIncidents(): void {
    this.sim.clearIncidents();
    this.publish();
  }

  cancelImposedDelays(): number {
    const count = this.sim.cancelImposedDelays();
    this.publish();
    return count;
  }
}
