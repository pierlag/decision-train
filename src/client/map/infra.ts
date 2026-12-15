import type { Sim } from '../../shared/sim/engine';
import type { Network, NetNode } from '../../shared/network/types';
import { Rng } from '../../shared/rng';
import { current } from '../i18n';
import { toWorld } from './geom';
import { el, r1, show } from './svg';

const PAX_MAX = 18;
const COATS = ['#d9382e', '#3f6fb5', '#2f8f63', '#e8b94a'];
const GLOW = { green: 'url(#g-glow-green)', amber: 'url(#g-glow-amber)', red: 'url(#g-glow-red)' };
const LAMP = { green: '#7fe8aa', amber: '#ffc766', red: '#ff5a4d' };

export interface InfraGroups {
  hazards: SVGGElement;
  pax: SVGGElement;
  blades: SVGGElement;
  signals: SVGGElement;
  crossings: SVGGElement;
}

interface Blade { node: NetNode; opts: { edge: number; d: string }[]; casing: SVGPathElement; line: SVGPathElement; key: string }
interface Signal { node: NetNode; lamp: SVGCircleElement; glow: SVGCircleElement; ring: SVGCircleElement; tip: SVGTitleElement; key: string }
interface Xing { root: SVGGElement; base: SVGLineElement[]; red: SVGLineElement[]; tip: SVGCircleElement[]; flag: SVGGElement; key: string }
interface Haz { edge: number; root: SVGGElement; on: boolean }
interface Pax { id: string; figs: { g: SVGUseElement; rank: number }[]; n: number; label: SVGTextElement | null; text: string }

const hash = (s: string): number => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Éléments d’infrastructure dont l’aspect reflète l’état réel du simulateur : aiguilles, signaux de jonction,
 * passages à niveau, tronçons fermés, voyageurs en attente. Mise à jour impérative ~10 fois par seconde.
 */
export class Infra {
  private blades: Blade[] = [];
  private signals: Signal[] = [];
  private xings: Xing[] = [];
  private hazards: Haz[] = [];
  private pax: Pax[] = [];

  constructor(private readonly sim: Sim, g: InfraGroups, labels: Element) {
    const net = sim.net;
    this.buildHazards(net, g.hazards);
    this.buildPax(net, g.pax, labels);
    this.buildBlades(net, g.blades);
    this.buildSignals(net, g.signals);
    this.buildCrossings(net, g.crossings);
    this.update();
  }

  private buildHazards(net: Network, g: SVGGElement): void {
    for (const e of net.edges) {
      if (!e.stretch) continue;
      const root = el('g', { fill: 'none' }, g);
      el('use', { href: `#e${e.idx}`, stroke: '#f2b134', 'stroke-width': 21, opacity: 0.6 }, root);
      el('use', { href: `#e${e.idx}`, stroke: '#1d2630', 'stroke-width': 21, 'stroke-dasharray': '9 9', opacity: 0.6 }, root);
      const m = e.poly.at(e.length / 2);
      const bar = el('g', { transform: `translate(${r1(m.x)} ${r1(m.y)}) rotate(${r1((m.a * 180) / Math.PI)})` }, root);
      el('rect', { x: -3.5, y: -23, width: 7, height: 46, rx: 1.5, fill: '#f6ecd6', stroke: '#1d2630', 'stroke-width': 1 }, bar);
      for (const y of [-19, -7, 5, 17]) el('rect', { x: -3.5, y, width: 7, height: 6, fill: '#d9382e' }, bar);
      for (const y of [-23, 23]) {
        el('circle', { cx: 0, cy: y, r: 16, fill: GLOW.red, class: 'bl' }, bar);
        el('circle', { cx: 0, cy: y, r: 2.6, fill: '#ff5a4d', class: 'bl' }, bar);
      }
      show(root, false);
      this.hazards.push({ edge: e.idx, root, on: false });
    }
  }

  private buildPax(net: Network, g: SVGGElement, labels: Element): void {
    const defs = el('defs', {}, g);
    COATS.forEach((c, i) => {
      const f = el('g', { id: `pax${i}` }, defs);
      el('ellipse', { cx: 1.2, cy: 0.4, rx: 3.4, ry: 1.2, fill: 'rgba(8,22,44,0.28)' }, f);
      el('ellipse', { cx: 0, cy: -3.8, rx: 2.5, ry: 3.8, fill: c }, f);
      el('circle', { cx: 0, cy: -8.6, r: 2, fill: '#f1d3b8' }, f);
      el('path', { d: 'M-2.3 -9.1a2.3 2.3 0 0 1 4.6 0z', fill: i % 2 ? '#d9382e' : '#f6ecd6' }, f);
      el('circle', { cx: 0, cy: -11.5, r: 0.9, fill: '#f6ecd6' }, f);
    });
    for (const f of net.facilities) {
      if (f.kind === 'depot') continue;
      const rng = new Rng(hash(f.id));
      const slots: { x: number; y: number }[] = [];
      for (const p of f.platforms) {
        for (let u = p.u0 + 12; u <= p.u1 - 12; u += 13) {
          for (const v of [p.v0 + 5, p.v1 - 4.5]) slots.push(toWorld(f, u + rng.range(-2, 2), v + rng.range(-1, 1)));
        }
      }
      for (let i = slots.length - 1; i > 0; i--) {
        const j = Math.floor(rng.next() * (i + 1));
        [slots[i], slots[j]] = [slots[j], slots[i]];
      }
      const picked = slots.slice(0, PAX_MAX).map((s, rank) => ({ ...s, rank }));
      picked.sort((a, b) => a.y - b.y);
      const figs = picked.map((s, i) => {
        const u = el('use', { href: `#pax${(s.rank + i) % 4}`, x: r1(s.x), y: r1(s.y) }, g);
        show(u, false);
        return { g: u, rank: s.rank };
      });
      this.pax.push({ id: f.id, figs, n: 0, label: labels.querySelector<SVGTextElement>(`text.wait[data-st="${f.id}"]`), text: '' });
    }
  }

  private buildBlades(net: Network, g: SVGGElement): void {
    for (const n of net.nodes) {
      if (n.kind !== 'switch') continue;
      const opts = n.branches.map((ei) => {
        const e = net.edges[ei];
        const L = e.poly.length;
        const seg = e.a === n.idx ? e.poly.slice(2, Math.min(20, L - 1)) : e.poly.slice(Math.max(1, L - 20), L - 2);
        return { edge: ei, d: seg.toSvgPath() };
      });
      const common = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
      const casing = el('path', { ...common, stroke: '#f6faff', 'stroke-width': 6.4 }, g);
      const line = el('path', { ...common, stroke: '#fff3c4', 'stroke-width': 3.2 }, g);
      show(casing, false);
      show(line, false);
      this.blades.push({ node: n, opts, casing, line, key: '' });
    }
  }

  private buildSignals(net: Network, g: SVGGElement): void {
    for (const n of net.nodes) {
      if (n.kind !== 'switch' || n.facility !== null || n.stem < 0) continue;
      const se = net.edges[n.stem];
      const away = se.a === n.idx ? 1 : -1;
      const p = se.poly.at(se.a === n.idx ? 24 : se.poly.length - 24);
      const tx = Math.cos(p.a) * away;
      const ty = Math.sin(p.a) * away;
      let bx = 0;
      let by = 0;
      for (const ei of n.branches) {
        const e = net.edges[ei];
        const fwd = e.a === n.idx;
        const q = e.poly.at(fwd ? 30 : e.poly.length - 30);
        bx += Math.cos(q.a) * (fwd ? 1 : -1);
        by += Math.sin(q.a) * (fwd ? 1 : -1);
      }
      const side = -ty * bx + tx * by > 0 ? -1 : 1;
      const x = p.x - ty * side * 24;
      const y = p.y + tx * side * 24;
      const root = el('g', { transform: `translate(${r1(x)} ${r1(y)})` }, g);
      const tip = el('title', {}, root);
      el('ellipse', { cx: 2.4, cy: 0.5, rx: 5, ry: 1.7, fill: 'rgba(8,22,44,0.3)' }, root);
      el('rect', { x: -1, y: -20, width: 2, height: 20, fill: '#2a3744' }, root);
      el('rect', { x: -4.6, y: -31, width: 9.2, height: 13, rx: 2.6, fill: '#161f27', stroke: '#546a7a', 'stroke-width': 1 }, root);
      const glow = el('circle', { cx: 0, cy: -25, r: 15, fill: GLOW.green, class: 'sg' }, root);
      const lamp = el('circle', { cx: 0, cy: -25, r: 3, fill: LAMP.green }, root);
      const ring = el('circle', { cx: 0, cy: -25, r: 5.2, fill: 'none', 'stroke-width': 1.6 }, root);
      show(ring, false);
      this.signals.push({ node: n, lamp, glow, ring, tip, key: '' });
    }
  }

  private buildCrossings(net: Network, g: SVGGElement): void {
    for (const c of net.crossings) {
      const root = el('g', { class: 'xing', 'data-state': 'open', transform: `translate(${c.x} ${c.y}) rotate(${r1((c.angle * 180) / Math.PI)})` }, g);
      const base: SVGLineElement[] = [];
      const red: SVGLineElement[] = [];
      const tip: SVGCircleElement[] = [];
      [-1, 1].forEach((s, i) => {
        el('rect', { x: 19, y: s * 33 - 3.4, width: 6.8, height: 6.8, rx: 1.6, fill: '#2a3744', stroke: '#546a7a', 'stroke-width': 0.8 }, root);
        el('circle', { class: `xglow xg${i}`, cx: 22.4, cy: s * 33, r: 15, fill: GLOW.red }, root);
        el('circle', { class: `xlamp xl${i}`, cx: 22.4, cy: s * 33, r: 2.5 }, root);
        base.push(el('line', { x1: 22.4, y1: s * 33, x2: 14, y2: s * 33, stroke: '#f6faff', 'stroke-width': 3.8, 'stroke-linecap': 'round' }, root));
        red.push(el('line', { x1: 22.4, y1: s * 33, x2: 14, y2: s * 33, stroke: '#d9382e', 'stroke-width': 3.8, 'stroke-dasharray': '5 5' }, root));
        tip.push(el('circle', { class: `xlamp xl${i}`, cx: 14, cy: s * 33, r: 1.9 }, root));
      });
      const cs = Math.cos(c.angle);
      const sn = Math.sin(c.angle);
      const at = (u: number, v: number): string => `translate(${r1(c.x + u * cs - v * sn)} ${r1(c.y + u * sn + v * cs)})`;
      const sign = el('g', { transform: at(-26, -34) }, g);
      el('rect', { x: -1, y: -16, width: 2, height: 16, fill: '#2a3744' }, sign);
      el('path', { d: 'M-6.5-24L6.5-11M6.5-24L-6.5-11', stroke: '#f6ecd6', 'stroke-width': 4.2, 'stroke-linecap': 'round' }, sign);
      el('path', { d: 'M-6.5-24L6.5-11M6.5-24L-6.5-11', stroke: '#d9382e', 'stroke-width': 2, 'stroke-linecap': 'round' }, sign);
      const flag = el('g', { class: 'xflag', transform: at(26, -34) }, g);
      el('rect', { x: -1, y: -28, width: 2, height: 28, fill: '#2a3744' }, flag);
      el('path', { class: 'wave', d: 'M1-28L17-24L1-18Z', fill: '#d9382e' }, flag);
      el('circle', { cx: 0, cy: -30, r: 1.8, fill: '#ffd86b' }, flag);
      show(flag, false);
      this.xings.push({ root, base, red, tip, flag, key: '' });
    }
  }

  update(): void {
    const sim = this.sim;
    const i18n = current();
    for (const b of this.blades) {
      const to = sim.setTo[b.node.idx];
      const owner = sim.nodeOwner[b.node.idx];
      const key = `${to}:${owner}`;
      if (key === b.key) continue;
      b.key = key;
      const opt = b.opts.find((o) => o.edge === to);
      show(b.line, !!opt);
      show(b.casing, !!opt && owner >= 0);
      if (!opt) continue;
      b.line.setAttribute('d', opt.d);
      b.casing.setAttribute('d', opt.d);
      b.line.setAttribute('stroke', owner >= 0 ? sim.trains[owner].spec.colors.body : '#e7eef7');
      b.line.setAttribute('opacity', owner >= 0 ? '1' : '0.5');
    }
    for (const s of this.signals) {
      const owner = sim.nodeOwner[s.node.idx];
      const closed = s.node.edges.some((e) => sim.isClosed(e));
      const aspect = closed ? 'red' : owner >= 0 ? 'amber' : 'green';
      const key = `${aspect}:${owner}:${i18n.lang}`;
      if (key === s.key) continue;
      s.key = key;
      s.lamp.setAttribute('fill', LAMP[aspect]);
      s.glow.setAttribute('fill', GLOW[aspect]);
      show(s.ring, aspect === 'amber');
      if (aspect === 'amber') s.ring.setAttribute('stroke', sim.trains[owner].spec.colors.body);
      const who =
        aspect === 'amber' ? i18n.t('map.switchOwned', { train: sim.trainLabel(sim.trains[owner]) }) : aspect === 'red' ? i18n.t('map.switchClosed') : i18n.t('map.switchFree');
      s.tip.textContent = i18n.t('map.switchTip', { id: s.node.id, who });
    }
    for (const c of sim.crossings) {
      const x = this.xings[c.idx];
      if (!x) continue;
      const key = `${c.state}:${Math.round(c.arm * 40)}`;
      if (key === x.key) continue;
      x.key = key;
      x.root.setAttribute('data-state', c.state);
      const reach = 8 + 36 * c.arm;
      x.base.forEach((l) => l.setAttribute('x2', r1(22.4 - reach)));
      x.red.forEach((l) => l.setAttribute('x2', r1(22.4 - reach)));
      x.tip.forEach((t) => t.setAttribute('cx', r1(22.4 - reach)));
      show(x.flag, c.state === 'failed');
    }
    for (const h of this.hazards) {
      const on = sim.isClosed(h.edge);
      if (on === h.on) continue;
      h.on = on;
      show(h.root, on);
    }
    for (const p of this.pax) {
      const st = sim.stations.find((s) => s.id === p.id);
      if (!st) continue;
      const n = st.waiting <= 0 ? 0 : Math.min(PAX_MAX, 1 + Math.floor(st.waiting / 3));
      if (n !== p.n) {
        p.n = n;
        for (const f of p.figs) show(f.g, f.rank < n);
      }
      const surge = sim.t < st.surgeUntil;
      const text = surge ? i18n.t('map.waitingSurge', { n: Math.round(st.waiting) }) : i18n.t('map.waiting', { n: Math.round(st.waiting) });
      if (p.label && text !== p.text) {
        p.text = text;
        p.label.textContent = text;
        p.label.setAttribute('fill', surge ? '#ff9f7a' : '#ffd48a');
      }
    }
  }
}
