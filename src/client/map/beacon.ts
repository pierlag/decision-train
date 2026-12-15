import type { Runner, PoseOut } from '../runner';
import { current } from '../i18n';
import { NODE_KEY } from '../../shared/sim/planning';
import type { OpenDecision } from '../../shared/sim/types';
import { el, r1, show } from './svg';

interface Mark { idx: number; ring: SVGGElement; link: SVGLineElement; tag: SVGGElement }

/**
 * Pas à pas : montre sur la carte la décision en attente — l’aiguillage ou le tronçon disputé, les trains concernés
 * et une étiquette « Décision en attente ». Lit uniquement le ticket réel du simulateur.
 */
export class DecisionBeacon {
  private readonly root: SVGGElement;
  private ticket: OpenDecision | null = null;
  /** Langue du dernier rendu : la balise est reconstruite quand elle change. */
  private lang = current().lang;
  private focus = { x: 0, y: 0 };
  private marks: Mark[] = [];
  private callout: SVGGElement | null = null;
  private readonly tmp: PoseOut = { x: 0, y: 0, a: 0 };
  private lastK = -1;

  constructor(private readonly runner: Runner, overlay: SVGGElement, private readonly host: HTMLElement) {
    this.root = el('g', { class: 'beacon', 'pointer-events': 'none', 'aria-hidden': 'true' });
    overlay.insertBefore(this.root, overlay.firstChild);
    show(this.root, false);
  }

  frame(k: number): void {
    const t = this.runner.stepTicket ?? null;
    if (t !== this.ticket || (t && current().lang !== this.lang)) this.build(t);
    if (!t) return;
    const s = Math.max(1, 0.62 / k);
    for (const m of this.marks) {
      this.runner.pose(m.idx, 0, this.tmp);
      const { x, y } = this.tmp;
      m.ring.setAttribute('transform', `translate(${r1(x)} ${r1(y)}) scale(${r1(s)})`);
      m.link.setAttribute('x2', r1(x));
      m.link.setAttribute('y2', r1(y));
      m.tag.setAttribute('transform', `translate(${r1(x)} ${r1(y)}) scale(${(1 / k).toFixed(4)}) translate(-14 22)`);
    }
    if (k !== this.lastK && this.callout) {
      this.lastK = k;
      this.callout.setAttribute('transform', `translate(${r1(this.focus.x)} ${r1(this.focus.y)}) scale(${(1 / k).toFixed(4)})`);
      this.root.querySelectorAll('.beacon-pulse').forEach((c) => c.setAttribute('transform', `translate(${r1(this.focus.x)} ${r1(this.focus.y)}) scale(${r1(s)})`));
    }
  }

  private build(t: OpenDecision | null): void {
    this.ticket = t;
    const i18n = current();
    this.lang = i18n.lang;
    this.root.replaceChildren();
    this.marks = [];
    this.callout = null;
    this.lastK = -1;
    this.host.classList.toggle('decision-pending', !!t);
    show(this.root, !!t);
    if (!t) return;
    const sim = this.runner.sim;
    const net = sim.net;
    const key = typeof t.facts.resource === 'number' ? t.facts.resource : null;
    const trains = [...t.contenders];
    if (t.kind === 'hold' && typeof t.facts.feederIdx === 'number') trains.push(t.facts.feederIdx);

    if (key !== null && key < NODE_KEY && net.edges[key]) {
      const e = net.edges[key];
      const d = e.poly.toSvgPath();
      el('path', { class: 'beacon-track-glow', d, fill: 'none' }, this.root);
      el('path', { class: 'beacon-track', d, fill: 'none' }, this.root);
      const p = e.poly.at(e.length / 2);
      this.focus = { x: p.x, y: p.y };
    } else if (key !== null && net.nodes[key - NODE_KEY]) {
      const n = net.nodes[key - NODE_KEY];
      this.focus = { x: n.x, y: n.y };
    } else {
      this.runner.pose(trains[0], 0, this.tmp);
      this.focus = { x: this.tmp.x, y: this.tmp.y };
    }

    for (const i of [0, 1]) {
      const g = el('g', { class: 'beacon-pulse' }, this.root);
      el('circle', { class: `beacon-wave w${i}`, r: 40, fill: 'none' }, g);
    }
    const core = el('g', { class: 'beacon-pulse' }, this.root);
    el('circle', { class: 'beacon-core', r: 30 }, core);
    el('path', { class: 'beacon-x', d: 'M-9-9L9 9M9-9L-9 9', fill: 'none' }, core);

    trains.forEach((idx, j) => {
      const tr = sim.trains[idx];
      const link = el('line', { class: 'beacon-link', x1: r1(this.focus.x), y1: r1(this.focus.y), x2: r1(this.focus.x), y2: r1(this.focus.y) }, this.root);
      const ring = el('g', { class: 'beacon-train' }, this.root);
      el('circle', { r: 30, fill: 'none' }, ring);
      const tag = el('g', { class: 'beacon-tag' }, this.root);
      const text = t.kind === 'hold' && j > 0 ? i18n.t('map.beaconLink', { train: tr.spec.id }) : tr.spec.id;
      el('rect', { x: 0, y: -9, width: r1(text.length * 6.4 + 14), height: 18, rx: 9 }, tag);
      el('text', { x: 7, y: 4 }, tag).textContent = text;
      this.marks.push({ idx, ring, link, tag });
    });

    const title = i18n.t('map.beaconTitle');
    const where = i18n.tx(t.place);
    const place = where.length > 34 ? `${where.slice(0, 33)}…` : where;
    const w = Math.max(title.length * 7.6, place.length * 6.6) + 54;
    this.callout = el('g', { class: 'beacon-callout' }, this.root);
    const box = el('g', { transform: `translate(${r1(-w / 2)} -92)` }, this.callout);
    el('path', { d: `M${r1(w / 2 - 9)} 46L${r1(w / 2)} 60L${r1(w / 2 + 9)} 46`, class: 'beacon-callout-tip' }, box);
    el('rect', { width: r1(w), height: 48, rx: 12, class: 'beacon-callout-box' }, box);
    el('text', { x: 16, y: 20, class: 'beacon-callout-title' }, box).textContent = `⏸ ${title}`;
    el('text', { x: 16, y: 37, class: 'beacon-callout-place' }, box).textContent = place;
  }
}
