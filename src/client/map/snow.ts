const MAX = 560;

/** Flocons en canvas : ambiance légère en permanence, tempête dense pendant un incident « neige ». */
export class SnowField {
  private readonly x = new Float32Array(MAX);
  private readonly y = new Float32Array(MAX);
  private readonly r = new Float32Array(MAX);
  private readonly vy = new Float32Array(MAX);
  private readonly ph = new Float32Array(MAX);
  private readonly ctx: CanvasRenderingContext2D | null;
  private w = 0;
  private h = 0;
  private level = 0;
  private clock = 0;
  private dirty = true;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly still: boolean) {
    this.ctx = canvas.getContext('2d');
  }

  resize(w: number, h: number): void {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = w;
    this.h = h;
    for (let i = 0; i < MAX; i++) this.seed(i, true);
    this.dirty = true;
  }

  private seed(i: number, anywhere: boolean): void {
    const z = Math.random();
    this.x[i] = Math.random() * this.w;
    this.y[i] = anywhere ? Math.random() * this.h : -6;
    this.r[i] = 0.7 + z * z * 2.1;
    this.vy[i] = 18 + z * 44;
    this.ph[i] = Math.random() * 6.28;
  }

  /** `target` ∈ [0,1] : densité visée ; `moving` faux = image figée (simulation en pause). */
  draw(dt: number, target: number, moving: boolean): void {
    const ctx = this.ctx;
    if (!ctx || this.still || this.w === 0) return;
    this.level += (target - this.level) * Math.min(1, dt * 1.6);
    if (!moving && !this.dirty) return;
    this.dirty = false;
    const n = Math.round(MAX * this.level);
    ctx.clearRect(0, 0, this.w, this.h);
    if (n < 1) return;
    if (moving) this.clock += dt;
    const wind = 10 + 26 * this.level;
    for (let bin = 0; bin < 3; bin++) {
      ctx.fillStyle = `rgba(255,255,255,${[0.55, 0.78, 0.95][bin]})`;
      ctx.beginPath();
      for (let i = bin; i < n; i += 3) {
        if (moving) {
          this.y[i] += this.vy[i] * dt * (0.8 + 0.6 * this.level);
          this.x[i] += (Math.sin(this.clock * 0.9 + this.ph[i]) * 9 + wind) * dt;
          if (this.y[i] > this.h + 6 || this.x[i] > this.w + 8) this.seed(i, false);
        }
        ctx.moveTo(this.x[i] + this.r[i], this.y[i]);
        ctx.arc(this.x[i], this.y[i], this.r[i], 0, 6.2832);
      }
      ctx.fill();
    }
  }

  /** Vide le canvas (changement de mode, démontage). */
  clear(): void {
    this.ctx?.clearRect(0, 0, this.w, this.h);
    this.dirty = true;
  }
}
