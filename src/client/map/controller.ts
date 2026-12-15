import type { Runner, PoseOut } from '../runner';
import { Viewport } from './viewport';
import type { Insets } from './viewport';

export const BOUNDS = { x0: -30, y0: -30, x1: 2530, y1: 1810 };

export interface MapHooks {
  /** Index du train cliqué, ou -1 (fond de carte). */
  select(idx: number): void;
  /** L’utilisateur a déplacé ou zoomé la carte : le suivi automatique doit s’arrêter. */
  manual(): void;
  selected(): number;
  follow(): boolean;
}

type CamMode = 'none' | 'to' | 'follow';

/** Gestes (glisser, molette, pincement, clavier) et mouvements de caméra animés (vol vers un train, suivi). */
export class MapController {
  readonly vp = new Viewport(BOUNDS);
  private mode: CamMode = 'none';
  private camK = 1;
  private camTrain = -1;
  private wasFollowing = false;
  private readonly head: PoseOut = { x: 0, y: 0, a: 0 };
  private readonly ptrs = new Map<number, { x: number; y: number }>();
  private drag: { id: number; x: number; y: number; moved: boolean; target: EventTarget | null } | null = null;
  private pinch: { d: number; x: number; y: number } | null = null;
  private off: (() => void)[] = [];

  constructor(private readonly host: HTMLElement, private readonly runner: Runner, private readonly hooks: MapHooks) {}

  attach(): void {
    const h = this.host;
    const on = <K extends keyof HTMLElementEventMap>(t: K, fn: (e: HTMLElementEventMap[K]) => void, opt?: AddEventListenerOptions): void => {
      h.addEventListener(t, fn, opt);
      this.off.push(() => h.removeEventListener(t, fn, opt));
    };
    on('wheel', (e) => this.onWheel(e), { passive: false });
    on('pointerdown', (e) => this.onDown(e));
    on('pointermove', (e) => this.onMove(e));
    on('pointerup', (e) => this.onUp(e, true));
    on('pointercancel', (e) => this.onUp(e, false));
    on('keydown', (e) => this.onKey(e));
    on('dblclick', (e) => {
      const p = this.rel(e);
      this.userZoom(p.x, p.y, 1.8);
    });
  }

  detach(): void {
    for (const f of this.off) f();
    this.off = [];
  }

  private rel(e: { clientX: number; clientY: number }): { x: number; y: number } {
    const r = this.host.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private cancelCam(): void {
    this.mode = 'none';
    this.wasFollowing = false;
    this.hooks.manual();
  }

  private userZoom(px: number, py: number, factor: number): void {
    const vp = this.vp;
    if (this.mode === 'follow') {
      vp.zoomAt(vp.cx, vp.cy, factor);
      this.camK = vp.k;
      return;
    }
    this.cancelCam();
    vp.zoomAt(px, py, factor);
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 300 : 1;
    const p = this.rel(e);
    this.userZoom(p.x, p.y, Math.exp(-e.deltaY * unit * (e.ctrlKey ? 0.01 : 0.0016)));
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const p = this.rel(e);
    this.ptrs.set(e.pointerId, p);
    if (this.ptrs.size === 1) {
      this.drag = { id: e.pointerId, x: p.x, y: p.y, moved: false, target: e.target };
    } else if (this.ptrs.size === 2) {
      this.drag = null;
      this.cancelCam();
      this.pinch = this.pinchState();
    }
  }

  private pinchState(): { d: number; x: number; y: number } {
    const [a, b] = [...this.ptrs.values()];
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private onMove(e: PointerEvent): void {
    const prev = this.ptrs.get(e.pointerId);
    if (!prev) return;
    const p = this.rel(e);
    this.ptrs.set(e.pointerId, p);
    const vp = this.vp;
    if (this.ptrs.size === 2 && this.pinch) {
      const s = this.pinchState();
      vp.zoomAt(s.x, s.y, s.d / this.pinch.d);
      vp.panBy(s.x - this.pinch.x, s.y - this.pinch.y);
      this.pinch = s;
      return;
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(p.x - d.x, p.y - d.y) > 5) {
      d.moved = true;
      this.host.setPointerCapture(e.pointerId);
      this.host.classList.add('dragging');
      this.cancelCam();
    }
    if (d.moved) vp.panBy(p.x - prev.x, p.y - prev.y);
  }

  private onUp(e: PointerEvent, click: boolean): void {
    if (!this.ptrs.delete(e.pointerId)) return;
    if (this.pinch && this.ptrs.size < 2) {
      this.pinch = null;
      const rest = this.ptrs.entries().next();
      if (!rest.done) this.drag = { id: rest.value[0], x: rest.value[1].x, y: rest.value[1].y, moved: true, target: null };
    }
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    this.host.classList.remove('dragging');
    if (click && !d.moved) {
      const node = d.target instanceof Element ? d.target.closest('[data-train]') : null;
      this.hooks.select(node ? Number(node.getAttribute('data-train')) : -1);
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const vp = this.vp;
    const step = e.shiftKey ? 240 : 80;
    const cx = vp.cx;
    const cy = vp.cy;
    switch (e.key) {
      case 'ArrowLeft': this.cancelCam(); vp.panBy(step, 0); break;
      case 'ArrowRight': this.cancelCam(); vp.panBy(-step, 0); break;
      case 'ArrowUp': this.cancelCam(); vp.panBy(0, step); break;
      case 'ArrowDown': this.cancelCam(); vp.panBy(0, -step); break;
      case '+': case '=': this.userZoom(cx, cy, 1.25); break;
      case '-': case '_': this.userZoom(cx, cy, 0.8); break;
      case '0': this.fit(); break;
      case 'Escape': this.hooks.select(-1); return;
      default: return;
    }
    e.preventDefault();
  }

  resize(w: number, h: number, ins?: Insets): void {
    this.vp.resize(w, h, ins);
  }

  zoomBy(factor: number): void {
    this.userZoom(this.vp.cx, this.vp.cy, factor);
  }

  fit(): void {
    this.mode = 'none';
    this.wasFollowing = false;
    this.vp.fit();
    this.hooks.manual();
  }

  /** Vol animé vers la tête du train, puis arrêt (ou suivi continu si le mode suivi est actif). */
  focusTrain(idx: number): void {
    this.mode = this.hooks.follow() ? 'follow' : 'to';
    this.camTrain = idx;
    this.camK = Math.max(this.vp.k, this.vp.k0 * 1.7);
  }

  /** Avance la caméra animée ; renvoie vrai si la vue a bougé. */
  step(dt: number): boolean {
    const vp = this.vp;
    const sel = this.hooks.selected();
    const following = this.hooks.follow() && sel >= 0;
    if (following && !this.wasFollowing) {
      this.mode = 'follow';
      this.camTrain = sel;
      this.camK = Math.max(vp.k, vp.k0 * 1.7);
    } else if (!following && this.wasFollowing && this.mode === 'follow') {
      this.mode = 'none';
    }
    this.wasFollowing = following;
    if (this.mode === 'none' || this.camTrain < 0 || vp.w === 0) return false;
    if (this.mode === 'follow' && following) this.camTrain = sel;
    const tr = this.runner.pose(this.camTrain, 0, this.head);
    const e = 1 - Math.exp(-dt * (this.mode === 'follow' ? 3.6 : 5));
    vp.k += (this.camK - vp.k) * e;
    const goal = vp.bounded(vp.k, vp.cx - vp.k * tr.x, vp.cy - vp.k * tr.y);
    const tx = goal.tx;
    const ty = goal.ty;
    vp.tx += (tx - vp.tx) * e;
    vp.ty += (ty - vp.ty) * e;
    vp.clampPan();
    vp.user = true;
    if (this.mode === 'to' && Math.abs(this.camK - vp.k) < 0.004 * vp.k && Math.abs(tx - vp.tx) < 2 && Math.abs(ty - vp.ty) < 2) this.mode = 'none';
    return true;
  }
}
