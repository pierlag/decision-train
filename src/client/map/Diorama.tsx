import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject, ReactElement } from 'react';
import type { Runner } from '../runner';
import { useI18n } from '../i18n';
import { MapController } from './controller';
import { makeGrain } from './grain';
import { Live } from './live';
import { buildScenery } from './scenery';
import { SnowField } from './snow';
import { show } from './svg';
import type { Insets } from './viewport';
import { WorldGround, WorldLabels, WorldUpright } from './WorldStatic';
import { RoadCars } from './RoadCars';
import { DecisionBeacon } from './beacon';

export interface DioramaApi {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  focusTrain(idx: number): void;
}

interface Props {
  runner: Runner;
  selected: number;
  follow: boolean;
  tags: boolean;
  onSelect(idx: number): void;
  onManual(): void;
  apiRef?: MutableRefObject<DioramaApi | null>;
}

interface LabelRef {
  g: SVGGElement;
  x: number;
  y: number;
  detail: boolean;
  /** Demi-largeur de la plaque, en unités d’affichage avant mise à l’échelle. */
  hw: number;
  plate: SVGRectElement | null;
  /** Ligne « n en attente » des gares. */
  wait: SVGTextElement | null;
  tall: number;
  on: boolean;
  compact: boolean;
}

/** Marge entre le bord de la carte et une plaque que l’on rabat vers l’intérieur. */
const LABEL_EDGE = 6;

/**
 * Le plateau : décor statique rendu par React, éléments animés pilotés impérativement à partir de l’état réel du
 * simulateur (aucune donnée inventée côté affichage).
 */
export function Diorama(props: Props): ReactElement {
  const { runner } = props;
  const { t } = useI18n();
  const net = runner.sim.net;
  const sc = useMemo(() => buildScenery(net), [net]);
  const grain = useMemo(() => makeGrain(), []);
  const latest = useRef(props);
  latest.current = props;

  const host = useRef<HTMLDivElement>(null);
  const world = useRef<SVGGElement>(null);
  const hazards = useRef<SVGGElement>(null);
  const pax = useRef<SVGGElement>(null);
  const blades = useRef<SVGGElement>(null);
  const shadows = useRef<SVGGElement>(null);
  const trains = useRef<SVGGElement>(null);
  const signals = useRef<SVGGElement>(null);
  const crossings = useRef<SVGGElement>(null);
  const labels = useRef<SVGGElement>(null);
  const overlay = useRef<SVGGElement>(null);
  const snowCanvas = useRef<HTMLCanvasElement>(null);
  const introRect = useRef<SVGRectElement>(null);
  const introGrad = useRef<SVGRadialGradientElement>(null);

  useEffect(() => {
    const hostEl = host.current;
    const worldEl = world.current;
    const lblEl = labels.current;
    const canvas = snowCanvas.current;
    const rect = introRect.current;
    const grad = introGrad.current;
    const layers = [hazards, pax, blades, shadows, trains, signals, crossings, overlay].map((r) => r.current);
    if (!hostEl || !worldEl || !lblEl || !canvas || !rect || !grad || layers.some((l) => !l)) return undefined;
    const [gHaz, gPax, gBlades, gShadows, gTrains, gSignals, gCrossings, gOverlay] = layers as SVGGElement[];

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ctl = new MapController(hostEl, runner, {
      select: (i) => latest.current.onSelect(i),
      manual: () => latest.current.onManual(),
      selected: () => latest.current.selected,
      follow: () => latest.current.follow,
    });
    ctl.attach();
    const live = new Live(runner, { hazards: gHaz, pax: gPax, blades: gBlades, signals: gSignals, crossings: gCrossings, shadows: gShadows, trains: gTrains, overlay: gOverlay, labels: lblEl });
    const beacon = new DecisionBeacon(runner, gOverlay, hostEl);
    const snow = new SnowField(canvas, reduce);
    const labelRefs: LabelRef[] = Array.from(lblEl.querySelectorAll<SVGGElement>('.lbl')).map((g) => {
      const plate = g.querySelector<SVGRectElement>('rect');
      return {
        g,
        x: Number(g.getAttribute('data-x')),
        y: Number(g.getAttribute('data-y')),
        detail: g.classList.contains('lbl-detail'),
        hw: plate ? Number(plate.getAttribute('width')) / 2 : 40,
        plate,
        wait: g.querySelector<SVGTextElement>('text.wait'),
        tall: plate ? Number(plate.getAttribute('height')) : 22,
        on: true,
        compact: false,
      };
    });

    const mapBox = hostEl.parentElement;
    const dockEl = mapBox?.querySelector<HTMLElement>('.dock') ?? null;
    const viewEl = mapBox?.querySelector<HTMLElement>('.viewctl') ?? null;
    const narrow = window.matchMedia('(max-width: 640px)');

    let labelScale = 0.8;
    let lastT = '';
    let wasSnow = false;

    /** Plaques : compactes sur petit écran, rabattues vers l’intérieur près des bords au lieu d’être rognées. */
    const placeLabels = (): void => {
      const vp = ctl.vp;
      const { k, tx, w } = vp;
      const detail = k >= vp.k0 * 1.8;
      const compact = narrow.matches && k < vp.k0 * 1.5;
      const s = (labelScale / k).toFixed(4);
      for (const l of labelRefs) {
        if (l.detail) {
          if (l.on !== detail) {
            l.on = detail;
            show(l.g, detail);
          }
          if (!detail) continue;
        } else if (l.wait && l.compact !== compact) {
          l.compact = compact;
          show(l.wait, !compact);
          l.plate?.setAttribute('height', String(compact ? 22 : l.tall));
        }
        const hws = l.hw * labelScale;
        const sx = k * l.x + tx;
        const near = Math.max(0, 1 - Math.max(0, -sx, sx - w) / hws);
        const target = Math.min(w - hws - LABEL_EDGE, Math.max(hws + LABEL_EDGE, sx));
        const x = l.x + (near * (target - sx)) / k;
        l.g.setAttribute('transform', `translate(${x.toFixed(2)} ${l.y}) scale(${s})`);
      }
    };

    const frame = (now: number, dt: number): void => {
      ctl.step(dt);
      const vp = ctl.vp;
      const t = `translate(${vp.tx.toFixed(2)} ${vp.ty.toFixed(2)}) scale(${vp.k.toFixed(5)})`;
      if (t !== lastT) {
        lastT = t;
        worldEl.setAttribute('transform', t);
        placeLabels();
      }
      const p = latest.current;
      live.frame(now, { k: vp.k, selected: p.selected, tags: p.tags });
      beacon.frame(vp.k);
      const snowing = runner.sim.snow;
      if (snowing !== wasSnow) {
        wasSnow = snowing;
        hostEl.classList.toggle('snowing', snowing);
      }
      snow.draw(dt, snowing ? 1 : 0.2, runner.store.get().running);
    };
    const offFrame = runner.onFrame(frame);
    const offReset = runner.onReset(() => live.build());

    let introRaf = 0;
    let introStarted = false;
    const startIntro = (): void => {
      if (introStarted) return;
      introStarted = true;
      const t0 = performance.now();
      const run = (now: number): void => {
        const u = Math.min(1, (now - t0) / 2600);
        const e = 1 - Math.pow(1 - u, 3);
        const vp = ctl.vp;
        grad.setAttribute('cx', (vp.tx + vp.k * sc.tree.x).toFixed(1));
        grad.setAttribute('cy', (vp.ty + vp.k * sc.tree.y).toFixed(1));
        grad.setAttribute('r', (1 + e * Math.hypot(vp.w, vp.h) * 1.1).toFixed(1));
        if (u < 1) introRaf = requestAnimationFrame(run);
        else rect.style.display = 'none';
      };
      introRaf = requestAnimationFrame(run);
    };
    if (reduce) rect.style.display = 'none';
    const failsafe = window.setTimeout(() => {
      rect.style.display = 'none';
    }, 5000);

    /** Zone masquée par les commandes posées sur la carte : le cadrage et le suivi se font dans ce qui reste. */
    const measureInsets = (box: DOMRect): Insets => {
      const ins: Insets = { t: 0, r: 0, b: 0, l: 0 };
      const d = dockEl?.getBoundingClientRect();
      if (d && d.height > 0) ins.b = Math.max(0, box.bottom - d.top + 8);
      const v = viewEl?.getBoundingClientRect();
      if (narrow.matches && v && v.height > 0) ins.t = Math.max(0, v.bottom - box.top + 6);
      return ins;
    };
    const relayout = (): void => {
      const w = hostEl.clientWidth;
      const h = hostEl.clientHeight;
      if (w < 8 || h < 8) return;
      ctl.resize(w, h, measureInsets(hostEl.getBoundingClientRect()));
      snow.resize(w, h);
      labelScale = Math.min(0.9, Math.max(0.62, 0.5 + w / 2400));
      lastT = '';
      if (!reduce) startIntro();
    };
    const ro = new ResizeObserver(relayout);
    ro.observe(hostEl);
    if (dockEl) ro.observe(dockEl);
    if (viewEl) ro.observe(viewEl);

    if (latest.current.apiRef) {
      latest.current.apiRef.current = {
        zoomIn: () => ctl.zoomBy(1.4),
        zoomOut: () => ctl.zoomBy(1 / 1.4),
        fit: () => ctl.fit(),
        focusTrain: (i) => ctl.focusTrain(i),
      };
    }

    return () => {
      ro.disconnect();
      window.clearTimeout(failsafe);
      cancelAnimationFrame(introRaf);
      offFrame();
      offReset();
      ctl.detach();
      snow.clear();
      hostEl.classList.remove('decision-pending');
      for (const l of [gHaz, gPax, gBlades, gShadows, gTrains, gSignals, gCrossings, gOverlay]) l.replaceChildren();
      if (latest.current.apiRef) latest.current.apiRef.current = null;
    };
  }, [runner, sc]);

  return (
    <div ref={host} className="diorama" tabIndex={0} role="group" aria-label={t('map.aria')} aria-describedby="map-keys">
      <svg className="map-svg" width="100%" height="100%" role="presentation">
        <g ref={world}>
          <WorldGround net={net} sc={sc} grain={grain} />
          <RoadCars roads={sc.roads} runner={runner} />
          <g ref={hazards} />
          <g ref={pax} />
          <g ref={blades} />
          <g ref={shadows} />
          <g ref={trains} />
          <g className="upright"><WorldUpright sc={sc} /></g>
          <g ref={signals} />
          <g ref={crossings} />
          <g ref={labels}><WorldLabels net={net} sc={sc} /></g>
          <g ref={overlay} />
        </g>
        <defs>
          <radialGradient id="intro" ref={introGrad} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1">
            <stop offset="0" stopColor="#08121b" stopOpacity="0" />
            <stop offset="0.78" stopColor="#08121b" stopOpacity="0" />
            <stop offset="1" stopColor="#08121b" stopOpacity="0.94" />
          </radialGradient>
        </defs>
        <rect ref={introRect} className="intro" width="100%" height="100%" fill="url(#intro)" />
      </svg>
      <canvas ref={snowCanvas} className="snow" aria-hidden="true" />
      <p id="map-keys" className="sr-only">
        {t('map.keys')}
      </p>
    </div>
  );
}
