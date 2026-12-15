import { memo } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { Facility, Network } from '../../shared/network/types';
import { useI18n } from '../i18n';
import { C, Defs } from './icons';
import { Buildings } from './buildings';
import { facilityMatrix, offsetPts, pathOf, simplify } from './geom';
import type { Scenery } from './scenery';

interface Props {
  net: Network;
  sc: Scenery;
  grain: string;
}

const WORLD = { w: 2500, h: 1780 };

/** Titre peint sur le bord du plateau : le seul texte du décor statique qui change avec la langue. */
function BoardTitle(): ReactElement {
  const { t } = useI18n();
  return (
    <text x={WORLD.w / 2} y={WORLD.h - 17} textAnchor="middle" fontFamily="Mountains of Christmas, serif" fontWeight={700} fontSize={30} fill="#e8b94a" opacity={0.85}>
      {t('app.name')}
    </text>
  );
}

function Board({ grain }: { grain: string }): ReactElement {
  const studs: ReactNode[] = [];
  const stud = (x: number, y: number, k: string): void => {
    studs.push(
      <g key={k}>
        <circle cx={x} cy={y} r={5.4} fill="#e8b94a" stroke="#8a6a1f" strokeWidth={1} />
        <circle cx={x - 1.6} cy={y - 1.6} r={1.9} fill="#fff3c4" />
      </g>,
    );
  };
  for (let i = 0; i < 9; i++) {
    stud(150 + i * 275, 28, `t${i}`);
    stud(150 + i * 275, WORLD.h - 28, `b${i}`);
  }
  for (let i = 0; i < 7; i++) {
    stud(28, 150 + i * 247, `l${i}`);
    stud(WORLD.w - 28, 150 + i * 247, `r${i}`);
  }
  return (
    <g>
      <rect x={0} y={0} width={WORLD.w} height={WORLD.h} rx={46} fill="url(#p-wood)" />
      <rect x={0} y={0} width={WORLD.w} height={WORLD.h} rx={46} fill="url(#g-wood)" opacity={0.45} />
      <rect x={14} y={14} width={WORLD.w - 28} height={WORLD.h - 28} rx={36} fill="none" stroke="#2a1d17" strokeWidth={3} opacity={0.7} />
      <rect x={46} y={46} width={WORLD.w - 92} height={WORLD.h - 92} rx={34} fill="#2a1d17" />
      {studs}
      <BoardTitle />
      <rect x={58} y={58} width={WORLD.w - 116} height={WORLD.h - 116} rx={30} fill="url(#g-snow)" />
      {grain && <rect x={58} y={58} width={WORLD.w - 116} height={WORLD.h - 116} rx={30} fill="url(#p-grain)" opacity={0.55} />}
      <rect x={59} y={59} width={WORLD.w - 118} height={WORLD.h - 118} rx={29} fill="none" stroke="#e4edf7" strokeWidth={2.4} opacity={0.4} />
    </g>
  );
}

function Terrain({ sc }: { sc: Scenery }): ReactElement {
  const { lake, plaza } = sc;
  return (
    <g>
      {sc.drifts.map((d, i) => (
        <g key={i} transform={`translate(${d.x.toFixed(0)} ${d.y.toFixed(0)}) rotate(${d.rot.toFixed(0)})`}>
          <ellipse cx={4} cy={5} rx={d.rx} ry={d.ry} fill={C.snowLo} opacity={d.a * 0.5} />
          <ellipse cx={0} cy={0} rx={d.rx} ry={d.ry} fill={C.snowHi} opacity={d.a} />
        </g>
      ))}
      {sc.roads.map((r) => (
        <g key={r.id} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={r.d} stroke="#d4e0ee" strokeWidth={58} opacity={0.9} />
          <path d={r.d} stroke="#9aadc4" strokeWidth={42} />
          <path d={r.d} stroke="#8497b0" strokeWidth={30} opacity={0.5} />
          <path d={r.d} stroke="#b9c9dc" strokeWidth={1.8} strokeDasharray="9 15" opacity={0.8} />
        </g>
      ))}
      <ellipse cx={plaza.cx} cy={plaza.cy} rx={plaza.rx + 26} ry={plaza.ry + 20} fill="url(#g-plaza)" />
      <path d={lake.shore} fill="#e6eef8" opacity={0.95} />
      <path d={lake.shore} fill="none" stroke="#9db3cf" strokeWidth={3} opacity={0.5} />
      <path d={lake.path} fill="url(#g-lake)" />
      <path d={lake.path} fill="none" stroke="#5f93b5" strokeWidth={2.4} opacity={0.7} />
      <g fill="none" stroke="#f4fbff" strokeLinecap="round" opacity={0.6}>
        <path d={`M${lake.cx - 120} ${lake.cy - 30}q60 -34 120 -8t110 -26`} strokeWidth={1.6} />
        <path d={`M${lake.cx - 70} ${lake.cy + 70}q80 -20 150 6`} strokeWidth={1.4} />
        <path d={`M${lake.cx - 20} ${lake.cy - 90}l24 40 -10 36 30 40`} strokeWidth={1.2} />
        <ellipse cx={lake.cx - 40} cy={lake.cy + 10} rx={70} ry={26} strokeWidth={1} strokeDasharray="14 9" />
      </g>
      <ellipse cx={lake.cx - 70} cy={lake.cy - 70} rx={92} ry={30} fill="#fff" opacity={0.13} />
      {sc.sparkles.map((s, i) => (
        <path
          key={i}
          className={s.tw ? 'twinkle' : undefined}
          d={`M${s.x} ${s.y - s.s * 2}L${s.x + s.s * 0.5} ${s.y - s.s * 0.5}L${s.x + s.s * 2} ${s.y}L${s.x + s.s * 0.5} ${s.y + s.s * 0.5}L${s.x} ${s.y + s.s * 2}L${s.x - s.s * 0.5} ${s.y + s.s * 0.5}L${s.x - s.s * 2} ${s.y}L${s.x - s.s * 0.5} ${s.y - s.s * 0.5}Z`}
          fill="#fff"
          opacity={0.85}
          style={s.tw ? { animationDelay: `${(i % 7) * 0.45}s` } : undefined}
        />
      ))}
    </g>
  );
}

function Tracks({ net }: { net: Network }): ReactElement {
  const d = net.edges.map((e) => pathOf(simplify(e.poly.pts, 0.12)));
  const rails = net.edges.map((e) => [pathOf(simplify(offsetPts(e.poly.pts, 5.3), 0.1)), pathOf(simplify(offsetPts(e.poly.pts, -5.3), 0.1))]);
  const uses = (): ReactNode[] => d.map((_, i) => <use key={i} href={`#e${i}`} />);
  return (
    <g fill="none" strokeLinejoin="round">
      <defs>{d.map((p, i) => <path key={i} id={`e${i}`} d={p} />)}</defs>
      <g stroke={C.shadow} strokeWidth={27} strokeLinecap="round" transform="translate(3 5)">{uses()}</g>
      <g stroke="#7d8ca0" strokeWidth={24} strokeLinecap="round">{uses()}</g>
      <g stroke="#677889" strokeWidth={17.5} strokeLinecap="round">{uses()}</g>
      <g stroke="#43362f" strokeWidth={15.5} strokeDasharray="2.4 4.8">{uses()}</g>
      <g className="trk-snow" stroke="#eef4fb" strokeWidth={22} strokeLinecap="round">{uses()}</g>
      <g stroke="#26323e" strokeWidth={3.9}>{rails.map((r, i) => <path key={i} d={r[0] + r[1]} />)}</g>
      <g stroke="#d6dfea" strokeWidth={2.3}>{rails.map((r, i) => <path key={i} d={r[0] + r[1]} />)}</g>
    </g>
  );
}

function Platforms({ f }: { f: Facility }): ReactElement {
  const depot = f.kind === 'depot';
  return (
    <g transform={facilityMatrix(f)}>
      <rect x={-30} y={-38} width={f.L + 60} height={(f.k - 1) * 44 + 76} rx={14} fill="#7d90ab" opacity={0.2} />
      {f.platforms.map((p, i) => {
        const w = p.u1 - p.u0;
        const h = p.v1 - p.v0;
        return (
          <g key={i}>
            <rect x={p.u0 + 3} y={p.v0 + 4} width={w} height={h} rx={3} fill="rgba(10,25,50,0.28)" />
            <rect x={p.u0} y={p.v0} width={w} height={h} rx={3} fill={depot ? '#b9a98f' : '#cfd9e6'} stroke="#7e8fa5" strokeWidth={1.2} />
            <path d={`M${p.u0 + 3} ${p.v0 + 2.2}H${p.u1 - 3}M${p.u0 + 3} ${p.v1 - 2.2}H${p.u1 - 3}`} stroke="#f2c14e" strokeWidth={1.8} strokeLinecap="round" />
            {!depot && (
              <g>
                <rect x={p.u0 + 28} y={(p.v0 + p.v1) / 2 - 2.6} width={w - 56} height={5.2} rx={2} fill="#e9f0f8" stroke="#8fa3bb" strokeWidth={0.9} opacity={0.95} />
                {[p.u0 + 34, (p.u0 + p.u1) / 2, p.u1 - 34].map((u) => <circle key={u} cx={u} cy={(p.v0 + p.v1) / 2} r={1.3} fill="#6c7f97" />)}
              </g>
            )}
            {depot && [0.2, 0.5, 0.8].map((q) => <rect key={q} x={p.u0 + w * q - 7} y={p.v0 + 4} width={14} height={h - 8} rx={1.5} fill="#8b5a36" stroke="#5a3a24" strokeWidth={0.8} />)}
          </g>
        );
      })}
    </g>
  );
}

function CrossingDecks({ net }: { net: Network }): ReactElement {
  return (
    <g>
      {net.crossings.map((c) => (
        <g key={c.id} transform={`translate(${c.x} ${c.y}) rotate(${(c.angle * 180) / Math.PI})`}>
          <rect x={-21} y={-19} width={42} height={38} rx={2} fill="#5d4a3d" />
          {[-17, -10, -3, 4, 11].map((x) => <rect key={x} x={x} y={-19} width={5} height={38} fill="#7a634f" opacity={0.85} />)}
          <path d="M-18-26H18M-18 26H18" stroke="#eef4fb" strokeWidth={2} />
        </g>
      ))}
    </g>
  );
}

export const WorldGround = memo(function WorldGround({ net, sc, grain }: Props): ReactElement {
  return (
    <g>
      <Defs grain={grain} />
      <defs><Buildings /></defs>
      <Board grain={grain} />
      <Terrain sc={sc} />
      <Tracks net={net} />
      {net.facilities.map((f) => <Platforms key={f.id} f={f} />)}
      <CrossingDecks net={net} />
      <g>{sc.lamps.map((l, i) => <circle key={i} cx={l.x} cy={l.y} r={l.r} fill="url(#g-glow)" />)}</g>
    </g>
  );
});

interface Item {
  y: number;
  el: ReactElement;
}

const HOUSE_ID: Record<string, string> = { cot1: 'cot1', cot2: 'cot2', cot3: 'cot3', cot4: 'cot4', church: 'church', hut: 'hut' };

export const WorldUpright = memo(function WorldUpright({ sc }: Pick<Props, 'sc'>): ReactElement {
  const items: Item[] = [];
  for (const t of sc.trees) {
    items.push({ y: t.y, el: <use key={`t${items.length}`} href={`#fir${t.v}`} transform={`translate(${t.x.toFixed(0)} ${t.y.toFixed(0)}) scale(${t.s.toFixed(2)})`} /> });
  }
  for (const h of sc.houses) {
    const id = h.kind === 'stall' ? `stall${h.id.slice(1)}` : HOUSE_ID[h.kind];
    items.push({ y: h.y, el: <use key={h.id} href={`#${id}`} transform={`translate(${h.x.toFixed(0)} ${h.y.toFixed(0)}) scale(${h.flip ? -h.s : h.s} ${h.s})`} /> });
  }
  for (const p of sc.props) {
    const id = p.kind === 'gift' ? `gift${p.v % 3}` : p.kind;
    items.push({ y: p.y, el: <use key={p.id} href={`#${id}`} transform={`translate(${p.x.toFixed(0)} ${p.y.toFixed(0)}) scale(${p.flip ? -p.s : p.s} ${p.s})`} /> });
  }
  for (const s of sc.spots) {
    const id = s.kind === 'hall' ? `hall-${s.variant}` : s.kind;
    items.push({ y: s.by, el: <use key={`s-${s.id}`} href={`#${id}`} transform={`translate(${s.bx} ${s.by}) scale(${s.s})`} /> });
  }
  items.push({ y: sc.tree.y, el: <use key="bigtree" href="#firBig" transform={`translate(${sc.tree.x} ${sc.tree.y}) scale(1.7)`} /> });
  for (const l of sc.lamps.filter((q) => q.r === 52 || q.r === 70)) {
    items.push({ y: l.y + 4, el: <use key={`l${items.length}`} href="#lamp" x={l.x} y={l.y + 4} /> });
  }
  items.sort((a, b) => a.y - b.y);
  return (
    <g>
      <g>{items.map((i) => i.el)}</g>
      <g fill="none" stroke="#3a2c24" strokeWidth={1.2}>{sc.strings.map((d, i) => <path key={i} d={d} />)}</g>
      <g>{sc.bulbs.map((b, i) => <circle key={i} className={`bulb b${b.c}`} cx={b.x} cy={b.y + 1} r={2.6} fill={['#ff6a5c', '#ffd86b', '#8cc8ff', '#7fe8aa'][b.c]} />)}</g>
    </g>
  );
});

export const WorldLabels = memo(function WorldLabels({ net, sc }: Pick<Props, 'net' | 'sc'>): ReactElement {
  const { tx } = useI18n();
  return (
    <g>
      {sc.spots.map((s) => {
        const st = net.facilities.find((f) => f.id === s.id);
        const name = tx(s.name);
        const w = name.length * 8.4 + 26;
        const station = st?.kind !== 'depot';
        return (
          <g key={s.id} className="lbl lbl-st" data-x={s.signX} data-y={s.signY}>
            <rect x={-w / 2} y={-14} width={w} height={station ? 36 : 22} rx={7} fill="#2a1d17" stroke="#e8b94a" strokeWidth={1.6} />
            <text y={2} textAnchor="middle" fontFamily="Lilita One, sans-serif" fontSize={15} fill="#f6ecd6">{name}</text>
            {station && <text className="wait" data-st={s.id} y={17} textAnchor="middle" fontFamily="Atkinson Hyperlegible, sans-serif" fontSize={11} fill="#ffd48a" />}
          </g>
        );
      })}
      {net.crossings.map((c) => {
        const name = tx(c.name);
        return (
          <g key={c.id} className="lbl lbl-detail" data-x={c.x} data-y={c.y - 46}>
            <rect x={-(name.length * 3.1 + 10)} y={-10} width={name.length * 6.2 + 20} height={18} rx={5} fill="rgba(8,18,27,0.86)" />
            <text y={3} textAnchor="middle" fontFamily="Atkinson Hyperlegible, sans-serif" fontSize={11} fill="#f6ecd6">{name}</text>
          </g>
        );
      })}
    </g>
  );
});
