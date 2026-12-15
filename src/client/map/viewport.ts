export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Marges (px) prises par les commandes posées sur la carte : la zone utile est ce qui reste. */
export interface Insets {
  t: number;
  r: number;
  b: number;
  l: number;
}

const NO_INSETS: Insets = { t: 0, r: 0, b: 0, l: 0 };

/** Vide toléré (px) entre le bord du plateau et le bord de la zone utile quand on déplace la vue. */
const VOID_MARGIN = 28;

/**
 * Position bornée sur un axe. `lo` et `hi` sont les bords du plateau à l’échelle courante, `a0` et `a1` les bords de
 * la zone utile. Si le plateau y tient avec plus de 2 marges d’écart il reste centré, sinon il glisse d’au plus une marge.
 */
function boundAxis(t: number, lo: number, hi: number, a0: number, a1: number): number {
  const mid = (a0 + a1 - lo - hi) / 2;
  const half = VOID_MARGIN - (a1 - a0 - (hi - lo)) / 2;
  return half <= 0 ? mid : Math.min(mid + half, Math.max(mid - half, t));
}

/** Caméra 2D : `écran = monde · k + (tx, ty)`. Zoom ancré sur un point, déplacement borné au plateau. */
export class Viewport {
  k = 1;
  tx = 0;
  ty = 0;
  w = 0;
  h = 0;
  k0 = 1;
  /** Vrai dès que l’utilisateur a déplacé ou zoomé la vue : le recadrage automatique est alors suspendu. */
  user = false;
  private ins: Insets = NO_INSETS;
  private readonly out = { tx: 0, ty: 0 };

  constructor(private readonly b: Bounds) {}

  get kMin(): number {
    return this.k0 * 0.9;
  }

  get kMax(): number {
    return this.k0 * 9;
  }

  /** Centre de la zone utile, là où l’on place le point suivi. */
  get cx(): number {
    return this.ins.l + (this.w - this.ins.l - this.ins.r) / 2;
  }

  get cy(): number {
    return this.ins.t + (this.h - this.ins.t - this.ins.b) / 2;
  }

  resize(w: number, h: number, ins: Insets = this.ins): void {
    if (w < 8 || h < 8) return;
    const first = this.w === 0;
    const wx = first ? 0 : (this.cx - this.tx) / this.k;
    const wy = first ? 0 : (this.cy - this.ty) / this.k;
    const prev = this.k0;
    this.w = w;
    this.h = h;
    this.ins = ins;
    const aw = Math.max(40, w - ins.l - ins.r);
    const ah = Math.max(40, h - ins.t - ins.b);
    this.k0 = Math.min(aw / (this.b.x1 - this.b.x0), ah / (this.b.y1 - this.b.y0));
    if (first || !this.user) {
      this.fit();
      return;
    }
    this.k = Math.min(this.kMax, Math.max(this.kMin, this.k * (this.k0 / prev)));
    this.tx = this.cx - this.k * wx;
    this.ty = this.cy - this.k * wy;
    this.clampPan();
  }

  fit(): void {
    const { b, ins } = this;
    this.k = this.k0;
    this.tx = (ins.l + this.w - ins.r - this.k * (b.x0 + b.x1)) / 2;
    this.ty = (ins.t + this.h - ins.b - this.k * (b.y0 + b.y1)) / 2;
    this.user = false;
  }

  zoomAt(px: number, py: number, factor: number): void {
    const k2 = Math.min(this.kMax, Math.max(this.kMin, this.k * factor));
    const f = k2 / this.k;
    this.tx = px - (px - this.tx) * f;
    this.ty = py - (py - this.ty) * f;
    this.k = k2;
    this.clampPan();
    this.user = true;
  }

  panBy(dx: number, dy: number): void {
    this.tx += dx;
    this.ty += dy;
    this.clampPan();
    this.user = true;
  }

  /**
   * Position admissible pour l’échelle `k`. La zone utile (hors commandes) vaut à l’échelle de cadrage, puis s’élargit
   * jusqu’à l’écran entier à deux fois cette échelle : on peut alors aller voir ce que les commandes masquaient.
   * Le résultat est un objet réutilisé (valable jusqu’à l’appel suivant).
   */
  bounded(k: number, tx: number, ty: number): { tx: number; ty: number } {
    const { b, ins, w, h, out } = this;
    const open = Math.min(1, Math.max(0, k / this.k0 - 1));
    const keep = 1 - open;
    out.tx = boundAxis(tx, k * b.x0, k * b.x1, ins.l * keep, w - ins.r * keep);
    out.ty = boundAxis(ty, k * b.y0, k * b.y1, ins.t * keep, h - ins.b * keep);
    return out;
  }

  clampPan(): void {
    const p = this.bounded(this.k, this.tx, this.ty);
    this.tx = p.tx;
    this.ty = p.ty;
  }
}
