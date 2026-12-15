import type { ReactNode } from 'react';

export type Tone = 'neutral' | 'azure' | 'fallback' | 'good' | 'warn' | 'bad' | 'ice' | 'brass';

export function Chip({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`chip chip-${tone}`} title={title}>
      {children}
    </span>
  );
}

export function Section({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  const hid = id ? `${id}-h` : undefined;
  return (
    <section className="sec" aria-labelledby={hid} id={id}>
      <div className="sec-head">
        <h3 className="sec-title" id={hid}>
          {title}
        </h3>
        {aside ? <div className="sec-aside">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children ? <p className="empty-text">{children}</p> : null}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  return (
    <div className={`stat${tone ? ` stat-${tone}` : ''}`}>
      <dt>{label}</dt>
      <dd>
        {value}
        {hint ? <small>{hint}</small> : null}
      </dd>
    </div>
  );
}

export function Meter({ value, max, label, tone = 'brass' }: { value: number; max: number; label: string; tone?: Tone }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <span className={`meter-fill tone-${tone}`} style={{ width: `${(ratio * 100).toFixed(1)}%` }} />
    </div>
  );
}

export interface BarItem {
  id: string;
  label: string;
  value: number;
  text: string;
  tone?: Tone;
  note?: string;
}

export function BarList({ items, max, caption }: { items: BarItem[]; max: number; caption: string }) {
  return (
    <ul className="bars" aria-label={caption}>
      {items.map((it) => (
        <li key={it.id} className="bar-row">
          <span className="bar-label">{it.label}</span>
          <span className="bar-track" aria-hidden="true">
            <span className={`bar-fill tone-${it.tone ?? 'ice'}`} style={{ width: `${max > 0 ? Math.min(100, (it.value / max) * 100).toFixed(1) : 0}%` }} />
          </span>
          <span className="bar-value">
            {it.text}
            {it.note ? <small>{it.note}</small> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Swatch({ color, label }: { color: string; label?: string }) {
  return <span className="swatch" style={{ background: color }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}
