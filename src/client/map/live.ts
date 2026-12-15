import type { Runner, PoseOut } from '../runner';
import type { Train, TrainClass } from '../../shared/sim/types';
import { Infra } from './infra';
import type { InfraGroups } from './infra';
import { clamp, el, r1, show } from './svg';

export interface LiveGroups extends InfraGroups {
  shadows: SVGGElement;
  trains: SVGGElement;
  overlay: SVGGElement;
  labels: Element;
}

export interface ViewState {
  k: number;
  selected: number;
  tags: boolean;
}

interface Colors { body: string; accent: string; roof: string }
interface CarRef { g: SVGGElement; shadow: SVGRectElement; hit: SVGCircleElement }
interface TrainRef {
  root: SVGGElement;
  cars: CarRef[];
  tag: SVGGElement;
  box: SVGRectElement;
  idText: SVGTextElement;
  delayText: SVGTextElement;
  id: string;
  name: string;
  color: string;
  phase: string;
  tagKey: string;
}

const RAD = 180 / Math.PI;
const GIFTS = ['#d9382e', '#ffc766', '#8cc8ff', '#7fd6a4', '#f6ecd6'];
const EDGE = 'rgba(8,16,24,0.55)';
const CREAM = '#f6ecd6';

function drawLoco(g: SVGGElement, c: Colors, len: number): void {
  const h = len / 2;
  el('path', { class: 'cone', d: `M${h - 1} -5L${h + 48} -24V24L${h - 1} 5Z`, fill: 'url(#g-cone)' }, g);
  el('rect', { class: 'body', x: -h, y: -8, width: len, height: 16, rx: 4.6, fill: c.body, stroke: EDGE, 'stroke-width': 0.9 }, g);
  el('rect', { x: -h + 1.4, y: -8, width: len - 2.8, height: 3.2, rx: 1.6, fill: c.accent }, g);
  el('rect', { x: -h + 1.4, y: 4.8, width: len - 2.8, height: 3.2, rx: 1.6, fill: c.accent }, g);
  el('rect', { x: -h + 5, y: -4.6, width: len - 14, height: 9.2, rx: 2.8, fill: c.roof }, g);
  el('rect', { x: -h + 6.5, y: -4.1, width: len - 17, height: 2.2, rx: 1.1, fill: 'rgba(255,255,255,0.26)' }, g);
  el('path', { d: 'M-5-3.6L-0.5 0L-5 3.6M-0.5-3.6L4 0L-0.5 3.6', fill: 'none', stroke: '#1b232b', 'stroke-width': 1.1, 'stroke-linejoin': 'round' }, g);
  el('path', { d: `M${h - 7.2} -5.4L${h - 2.6} -4.4V4.4L${h - 7.2} 5.4Z`, fill: '#10202c', opacity: 0.94 }, g);
  el('path', { d: `M${-h + 6} -5L${-h + 2.6} -4V4L${-h + 6} 5Z`, fill: '#10202c', opacity: 0.9 }, g);
  for (const y of [-5, 5]) el('circle', { class: 'hl', cx: h - 0.8, cy: y, r: 1.6, fill: '#fff3c4' }, g);
  el('circle', { class: 'hz', cx: 6, cy: 0, r: 2.6, fill: '#ff5a4d' }, g);
}

function drawCoach(g: SVGGElement, c: Colors, len: number, cls: TrainClass, seed: number): void {
  const h = len / 2;
  if (cls === 'cargo') {
    el('rect', { class: 'body', x: -h, y: -8, width: len, height: 16, rx: 2.8, fill: c.roof, stroke: EDGE, 'stroke-width': 0.9 }, g);
    el('rect', { x: -h + 2, y: -6, width: len - 4, height: 12, rx: 1.4, fill: '#2b2118' }, g);
    el('rect', { x: -h, y: -1, width: len, height: 2, fill: c.accent, opacity: 0.55 }, g);
    for (let i = 0; i < 3; i++) {
      const s = 6.6 + ((seed + i) % 3);
      const x = -h + 3.4 + i * 8.6;
      const y = ((seed * 7 + i * 5) % 5) - 2.5 - s / 2;
      el('rect', { x, y, width: s, height: s, rx: 0.8, fill: GIFTS[(seed + i * 2) % 5] }, g);
      el('path', { d: `M${x + s / 2} ${y}V${y + s}M${x} ${y + s / 2}H${x + s}`, stroke: CREAM, 'stroke-width': 1.1, opacity: 0.9 }, g);
    }
    return;
  }
  el('rect', { class: 'body', x: -h, y: -8, width: len, height: 16, rx: 3.6, fill: c.body, stroke: EDGE, 'stroke-width': 0.9 }, g);
  el('rect', { x: -h + 3, y: -4.8, width: len - 6, height: 9.6, rx: 2.4, fill: c.roof }, g);
  el('rect', { x: -h + 4.4, y: -4.3, width: len - 9, height: 2, rx: 1, fill: 'rgba(255,255,255,0.22)' }, g);
  el('path', { d: `M${-h + 4.5} -6.4H${h - 4.5}M${-h + 4.5} 6.4H${h - 4.5}`, stroke: '#ffd98a', 'stroke-width': 2.4, 'stroke-dasharray': '3.4 1.8', fill: 'none' }, g);
  el('rect', { x: -h, y: -8, width: 2.2, height: 16, rx: 1, fill: c.accent }, g);
  el('rect', { x: h - 2.2, y: -8, width: 2.2, height: 16, rx: 1, fill: c.accent }, g);
}

/** Rendu impératif des trains (60 fps) et de leurs étiquettes, plus l’infrastructure animée par l’état du simulateur. */
export class Live {
  private readonly infra: Infra;
  private readonly ring: SVGGElement;
  private readonly tagLayer: SVGGElement;
  private refs: TrainRef[] = [];
  private lastSlow = -1e9;
  private lastK = -1;
  private lastSel = -2;
  private lastTags = true;
  private readonly tmp: PoseOut = { x: 0, y: 0, a: 0 };

  constructor(private readonly runner: Runner, private readonly g: LiveGroups) {
    this.infra = new Infra(runner.sim, g, g.labels);
    this.ring = el('g', { class: 'sel' }, g.overlay);
    el('circle', { class: 'sel-ring', r: 24, fill: 'none', stroke: '#e8b94a', 'stroke-width': 2.4, 'stroke-dasharray': '7 6' }, this.ring);
    show(this.ring, false);
    this.tagLayer = el('g', { class: 'tags' }, g.overlay);
    this.build();
  }

  build(): void {
    this.g.shadows.replaceChildren();
    this.g.trains.replaceChildren();
    this.tagLayer.replaceChildren();
    this.refs = this.runner.sim.trains.map((tr) => this.buildTrain(tr));
    this.lastK = -1;
    this.lastSel = -2;
    this.lastSlow = -1e9;
  }

  private buildTrain(tr: Train): TrainRef {
    const c = tr.spec.colors;
    const root = el('g', { class: `train cls-${tr.spec.cls}`, 'data-phase': tr.phase }, this.g.trains);
    const cars: CarRef[] = tr.carLens.map((len, i) => {
      const shadow = el('rect', { x: -len / 2, y: -8, width: len, height: 16, rx: 4, fill: 'rgba(8,22,44,0.32)' }, this.g.shadows);
      const g = el('g', {}, root);
      if (i === 0) drawLoco(g, c, len);
      else drawCoach(g, c, len, tr.spec.cls, tr.idx * 3 + i);
      if (i === tr.carLens.length - 1) for (const y of [-5, 5]) el('circle', { class: 'tail', cx: -len / 2 + 0.6, cy: y, r: 1.4, fill: '#ff5a4d' }, g);
      const hit = el('circle', { class: 'hit', 'data-train': tr.idx, r: 14, fill: 'none' }, g);
      return { g, shadow, hit };
    });
    const tag = el('g', { class: 'tag', 'data-train': tr.idx }, this.tagLayer);
    const box = el('rect', { y: -8, height: 16, rx: 8, fill: '#0c1b27', 'fill-opacity': 0.94, stroke: c.body, 'stroke-width': 1.8 }, tag);
    const idText = el('text', { x: 8, y: 3.8, 'font-family': 'Lilita One, sans-serif', 'font-size': 11, fill: CREAM }, tag);
    const delayText = el('text', { y: 3.6, 'font-family': 'Atkinson Hyperlegible, sans-serif', 'font-size': 10, 'font-weight': 700, fill: '#ffc766' }, tag);
    return { root, cars, tag, box, idText, delayText, id: tr.spec.id, name: tr.spec.name, color: c.body, phase: tr.phase, tagKey: '' };
  }

  /** Appelé à chaque image. */
  frame(now: number, v: ViewState): void {
    const { runner } = this;
    const k = v.k;
    const ws = clamp(0.62 / k, 1, 1.5);
    const kChanged = k !== this.lastK;
    for (let i = 0; i < this.refs.length; i++) {
      const ref = this.refs[i];
      const n = Math.min(ref.cars.length, runner.carCount(i));
      for (let c = 0; c < n; c++) {
        runner.pose(i, c, this.tmp);
        const { x, y, a } = this.tmp;
        const rot = `rotate(${r1(a * RAD)}) scale(1 ${r1(ws)})`;
        const car = ref.cars[c];
        car.g.setAttribute('transform', `translate(${r1(x)} ${r1(y)}) ${rot}`);
        car.shadow.setAttribute('transform', `translate(${r1(x + 2.6)} ${r1(y + 3.6)}) ${rot}`);
        if (kChanged) car.hit.setAttribute('r', r1(clamp(11 / k, 13, 42)));
      }
      runner.pose(i, 0, this.tmp);
      ref.tag.setAttribute('transform', `translate(${r1(this.tmp.x)} ${r1(this.tmp.y)}) scale(${(1 / k).toFixed(4)}) translate(9 -24)`);
      if (i === v.selected) this.ring.setAttribute('transform', `translate(${r1(this.tmp.x)} ${r1(this.tmp.y)}) scale(${r1(Math.max(1, 0.62 / k))})`);
    }
    if (v.selected !== this.lastSel) {
      show(this.ring, v.selected >= 0);
      this.refs.forEach((r, i) => r.root.classList.toggle('picked', i === v.selected));
    }
    if (now - this.lastSlow >= 100 || v.selected !== this.lastSel || v.tags !== this.lastTags) {
      this.lastSlow = now;
      this.slow(v);
    }
    this.lastK = k;
    this.lastSel = v.selected;
    this.lastTags = v.tags;
  }

  private slow(v: ViewState): void {
    const sim = this.runner.sim;
    this.infra.update();
    for (let i = 0; i < this.refs.length; i++) {
      const ref = this.refs[i];
      const tr = sim.trains[i];
      if (tr.phase !== ref.phase) {
        ref.phase = tr.phase;
        ref.root.setAttribute('data-phase', tr.phase);
      }
      const picked = i === v.selected;
      const visible = picked || (v.tags && tr.phase !== 'parked');
      show(ref.tag, visible);
      if (!visible) continue;
      const late = tr.delay >= 30 ? (tr.delay < 90 ? `+${Math.round(tr.delay)} s` : `+${Math.round(tr.delay / 60)} min`) : '';
      const key = `${picked}|${late}|${tr.delay >= 120 ? 'r' : 'a'}`;
      if (key === ref.tagKey) continue;
      ref.tagKey = key;
      const label = picked ? `${ref.id} · ${ref.name}` : ref.id;
      ref.idText.textContent = label;
      const idW = label.length * 6.1;
      ref.delayText.textContent = late;
      ref.delayText.setAttribute('x', r1(8 + idW + 5));
      ref.delayText.setAttribute('fill', tr.delay >= 120 ? '#ff8a7a' : '#ffc766');
      ref.box.setAttribute('width', r1(16 + idW + (late ? late.length * 5.6 + 5 : 0)));
      ref.box.setAttribute('stroke', picked ? '#e8b94a' : ref.color);
    }
  }
}
