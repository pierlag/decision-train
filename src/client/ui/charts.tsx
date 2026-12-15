import type { MouseEvent } from 'react';
import type { LineArrivals, LineHistory } from '../../shared/sim/lines';
import { clockString } from '../../shared/sim/clock';
import { useI18n } from '../i18n';

export interface Pt {
  t: number;
  v: number;
}

/** Plafond « rond » à valeurs entières : la graduation du milieu en est la moitié exacte. */
function niceMax(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 4, 5, 8, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

interface LineProps {
  points: Pt[];
  color: string;
  /** Texte lu par les lecteurs d’écran. */
  label: string;
  format: (v: number) => string;
  max?: number;
  min?: number;
  /** Plafond minimal de l’axe quand il est calculé, pour qu’un retard de 1 s ne s’affiche pas comme une graduation de 1 s. */
  floor?: number;
  emptyText?: string;
}

const W = 400;
const H = 118;
const L = 40;
const R = 10;
const T = 10;
const B = 22;

function chartFrame(t0: number, t1: number, min: number, top: number, height: number) {
  const x = (t: number) => t0 === t1 ? (L + W - R) / 2 : L + (t - t0) / (t1 - t0) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / Math.max(1e-9, top - min)) * (height - T - B);
  const stamp = (t: number) => clockString(t).slice(0, t1 - t0 < 120 ? 8 : 5);
  const path = (points: Pt[]) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
  return { x, y, stamp, path, min, top, t0, t1, height };
}

function Axes({ frame, format }: { frame: ReturnType<typeof chartFrame>; format: (v: number) => string }) {
  const { min, top, x, y, t0, t1, stamp, height } = frame;
  return <>
    {[min, (min + top) / 2, top].map(v => <g key={v}>
      <line className="chart-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
      <text className="chart-axis" x={L - 6} y={y(v) + 4} textAnchor="end">{format(v)}</text>
    </g>)}
    <text className="chart-axis" x={x(t0)} y={height - 5} textAnchor={t0 === t1 ? 'middle' : 'start'}>{stamp(t0)}</text>
    {t1 !== t0 && <text className="chart-axis" x={x(t1)} y={height - 5} textAnchor="end">{stamp(t1)}</text>}
  </>;
}

/** Courbe temporelle sobre : trois repères horizontaux, l’heure simulée aux extrémités, le dernier point marqué. */
export function LineChart({ points, color, label, format, max, min = 0, floor = 1, emptyText }: LineProps) {
  const { t } = useI18n();
  if (points.length < 2) {
    return (
      <div className="chart-empty" role="img" aria-label={t('chart.noData', { label })}>
        {emptyText ?? t('chart.emptyDefault')}
      </div>
    );
  }
  const vs = points.map((p) => p.v);
  const top = max ?? niceMax(Math.max(floor, ...vs));
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const frame = chartFrame(t0, t1, min, top, H);
  const { x, y, stamp } = frame;
  const line = frame.path(points);
  const area = `${line}L${x(t1).toFixed(1)} ${H - B}L${x(t0).toFixed(1)} ${H - B}Z`;
  const last = points[points.length - 1];
  // Sur moins de deux minutes, les minutes seules donneraient deux fois la même heure : on affiche les secondes.
  const fine = t1 - t0 < 120;
  const aria = t(fine ? 'chart.ariaSeconds' : 'chart.ariaMinutes', {
    label, last: format(last.v), at: stamp(last.t), min: format(Math.min(...vs)), max: format(Math.max(...vs)),
    n: fine ? Math.round(t1 - t0) : Math.round((t1 - t0) / 60),
  });
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={aria}>
      <Axes frame={frame} format={format} />
      <path d={area} fill={color} opacity="0.13" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.t)} cy={y(last.v)} r="3.6" fill={color} stroke="#0c1b27" strokeWidth="1.6" />
    </svg>
  );
}

const LINE_PALETTE = ['var(--pine-soft)', 'var(--red-soft)', 'var(--brass)', 'var(--ice)', '#d5a8ec', 'var(--cream)'];

export function LineHistoryChart({ lines, history, selected, onSelect, now }: {
  lines: LineHistory[]; history: LineArrivals; selected: string; onSelect: (id: string) => void; now: number;
}) {
  const { t, tx, f } = useI18n();
  const series = lines.map((line, i) => ({
    ...line, color: LINE_PALETTE[i % LINE_PALETTE.length],
    points: (history[line.id] ?? []).map(a => ({ t: a.t, v: a.mean })),
  }));
  const points = series.flatMap(s => s.points);
  const t0 = points.length ? Math.min(...points.map(p => p.t)) : now;
  // L’axe va jusqu’à l’heure courante, avec au moins une minute d’étendue pour qu’une seule arrivée ne soit pas un point isolé.
  const t1 = Math.max(now, t0 + 60, ...points.map(p => p.t));
  const frame = points.length ? chartFrame(t0, t1, 0, niceMax(Math.max(10, ...points.map(p => p.v))), 150) : null;
  // Une moyenne cumulée ne change qu’à une arrivée : on la tient en palier jusqu’à l’arrivée suivante, puis jusqu’à maintenant.
  const stepPath = (pts: Pt[]) => {
    if (!frame) return '';
    let d = `M${frame.x(pts[0].t).toFixed(1)} ${frame.y(pts[0].v).toFixed(1)}`;
    for (const p of pts.slice(1)) d += `H${frame.x(p.t).toFixed(1)}V${frame.y(p.v).toFixed(1)}`;
    return d + `H${frame.x(t1).toFixed(1)}`;
  };
  const active = series.find(s => s.id === selected);

  function pick(event: MouseEvent<SVGGElement>, id: string) {
    const svg = event.currentTarget.ownerSVGElement;
    // Les traits peints priment sur les zones tactiles voisines ; un second clic départage les tracés superposés.
    const marks = document.elementsFromPoint(event.clientX, event.clientY).filter(el => svg?.contains(el) && el.hasAttribute('data-trace'));
    const marked = new Set(marks.map(el => el.getAttribute('data-trace')));
    const ids = lines.map(line => line.id).filter(line => marked.has(line));
    onSelect(ids.length ? ids[(ids.indexOf(selected) + 1) % ids.length] : id);
  }

  return <figure className="fig history-chart">
    <figcaption><span>{t('chart.cumulative')}</span><strong>{selected} · {active?.mean != null ? f.dur(active.mean) : '—'}</strong></figcaption>
    {frame ? <svg className="chart" viewBox={`0 0 ${W} ${frame.height}`} role="img"
      aria-label={t('chart.historyAria', { from: clockString(frame.t0), to: clockString(frame.t1), line: selected })}>
      <Axes frame={frame} format={v => `${Math.round(v)} s`} />
      {series.slice().sort((a,b) => Number(a.id === selected) - Number(b.id === selected)).map(s => {
        const last = s.points.at(-1);
        if (!last) return null;
        const d = stepPath(s.points), cx = frame.x(t1), cy = frame.y(last.v);
        const chosen = s.id === selected;
        return <g key={s.id} data-line={s.id} className="history-trace" onClick={e => pick(e, s.id)} opacity={chosen ? 1 : 0.55}>
          <title>{s.id} · {tx(s.name)} : {f.dur(last.v)}</title>
          <path d={d} fill="none" stroke="transparent" strokeWidth="16" />
          <circle cx={cx} cy={cy} r="8" fill="transparent" />
          <path data-trace={s.id} d={d} fill="none" stroke={s.color} strokeWidth={chosen ? 3.2 : 1.6} strokeLinejoin="round" strokeLinecap="round" />
          {chosen && s.points.map(p => <circle key={p.t} cx={frame.x(p.t)} cy={frame.y(p.v)} r="2.4" fill={s.color} />)}
          <circle data-trace={s.id} cx={cx} cy={cy} r={chosen ? 4.5 : 3} fill={s.color} stroke="var(--night-900)" strokeWidth="1.2" />
        </g>;
      })}
    </svg> : <p className="chart-empty">{t('chart.historyEmpty')}</p>}
    <div className="history-keys" role="group" aria-label={t('chart.keys')}>
      {series.map(s => <button key={s.id} type="button" className="btn btn-quiet" aria-pressed={s.id === selected}
        aria-label={t('chart.keyAria', { id: s.id, name: s.name, value: s.mean === null ? t('chart.noArrival') : f.dur(s.mean) })} onClick={() => onSelect(s.id)}>
        <svg width="16" height="10" aria-hidden="true"><path d="M1 5h14" stroke={s.color} strokeWidth="2"/>
          <circle cx="8" cy="5" r="2.7" fill={s.points.length ? s.color : 'var(--night-900)'} stroke={s.color}/></svg>
        {s.id}
      </button>)}
    </div>
    <p className="hint">{t('chart.historyHint')}</p>
  </figure>;
}
