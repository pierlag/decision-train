import type { ReactElement, ReactNode } from 'react';
import { useI18n } from '../i18n';
import { C } from './icons';

const WIN = '#ffc766';
const WIN_HI = '#ffe3a0';
const FRAME = '#3a2c24';

interface BlockOpts {
  w: number;
  wh: number;
  rh: number;
  over: number;
  wall: string;
  roof: string;
  wins: number;
  winW?: number;
  winH?: number;
  door?: boolean;
  wreath?: boolean;
  key?: string;
}

function Window({ x, y, w, h }: { x: number; y: number; w: number; h: number }): ReactElement {
  return (
    <g>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1.2} fill={WIN} stroke={FRAME} strokeWidth={1} />
      <rect x={x - w / 2 + 1} y={y - h / 2 + 1} width={w * 0.45} height={h * 0.5} fill={WIN_HI} />
      <path d={`M${x} ${y - h / 2}V${y + h / 2}M${x - w / 2} ${y}H${x + w / 2}`} stroke={FRAME} strokeWidth={0.8} />
    </g>
  );
}

/** Façade + toit en pente vu de face, couvert de neige, avec glaçons. Origine au centre du pied de mur. */
function block(o: BlockOpts): ReactNode[] {
  const { w, wh, rh, over } = o;
  const winW = o.winW ?? 9;
  const winH = o.winH ?? 11;
  const out: ReactNode[] = [];
  const yb = -wh + 3;
  const yt = -wh - rh;
  const tl = -w / 2 + rh * 0.45;
  const tr = w / 2 - rh * 0.45;
  out.push(<rect key="w" x={-w / 2} y={-wh} width={w} height={wh} fill={o.wall} />);
  out.push(<rect key="wb" x={-w / 2} y={-5} width={w} height={5} fill="rgba(20,30,50,0.16)" />);
  const slots = o.door ? o.wins + 1 : o.wins;
  for (let i = 0; i < slots; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / slots;
    if (o.door && i === Math.floor(slots / 2)) {
      out.push(
        <path key="door" d={`M${x - 5.5} 0V${-15}Q${x} ${-21} ${x + 5.5} ${-15}V0Z`} fill="#5a3a2a" stroke={FRAME} strokeWidth={0.8} />,
        <circle key="knob" cx={x + 3} cy={-8} r={0.9} fill="#e8b94a" />,
      );
      if (o.wreath) out.push(<circle key="wr" cx={x} cy={-12} r={2.8} fill="none" stroke="#2f8f63" strokeWidth={1.6} />, <circle key="wb2" cx={x} cy={-9.4} r={1} fill="#d9382e" />);
    } else out.push(<Window key={`win${i}`} x={x} y={-wh * 0.6} w={winW} h={winH} />);
  }
  out.push(<path key="roof" d={`M${-w / 2 - over} ${yb}H${w / 2 + over}L${tr} ${yt}H${tl}Z`} fill={o.roof} />);
  out.push(<path key="roofsh" d={`M${w / 2 + over} ${yb}L${tr} ${yt}H${tr - 8}L${w / 2 + over - 14} ${yb}Z`} fill="rgba(10,20,40,0.2)" />);
  const f = 0.72;
  const yS = yt + (yb - yt) * f;
  const xl = tl + (-w / 2 - over - tl) * f;
  const xr = tr + (w / 2 + over - tr) * f;
  const n = Math.max(4, Math.round((xr - xl) / 11));
  let snow = `M${tl - 2} ${yt - 2}H${tr + 2}L${xr + 1} ${yS}`;
  for (let i = 1; i <= n; i++) {
    const x1 = xr - ((xr - xl) * i) / n;
    const x0 = xr - ((xr - xl) * (i - 0.5)) / n;
    snow += `Q${x0} ${yS + 6 + (i % 3)} ${x1} ${yS - (i % 2)}`;
  }
  out.push(<path key="snow" d={snow + 'Z'} fill={C.cap} />);
  out.push(<path key="snowsh" d={`M${tr + 2} ${yt - 2}L${xr + 1} ${yS}L${xr - 22} ${yS}L${tr - 14} ${yt - 2}Z`} fill={C.capShade} opacity={0.7} />);
  out.push(<rect key="ridge" x={tl - 3} y={yt - 4} width={tr - tl + 6} height={5} rx={2.4} fill="#f6faff" />);
  for (let i = 0; i < Math.floor((w + over * 2) / 13); i++) {
    const x = -w / 2 - over + 7 + i * 13;
    out.push(<path key={`ic${i}`} d={`M${x - 1.5} ${yb}L${x} ${yb + 3 + ((i * 5) % 4)}L${x + 1.5} ${yb}Z`} fill="#dcebf7" />);
  }
  return out;
}

function Chimney({ x, y, h, smoke = true }: { x: number; y: number; h: number; smoke?: boolean }): ReactElement {
  return (
    <g>
      <rect x={x - 4.5} y={y - h} width={9} height={h} fill="#8b4a3c" />
      <rect x={x - 6} y={y - h - 3} width={12} height={4.5} rx={2} fill="#f4f8fd" />
      {smoke && (
        <>
          <circle cx={x + 1} cy={y - h - 10} r={3.4} fill="rgba(236,243,250,0.5)" />
          <circle cx={x + 5} cy={y - h - 18} r={4.6} fill="rgba(236,243,250,0.38)" />
          <circle cx={x + 3} cy={y - h - 28} r={6} fill="rgba(236,243,250,0.26)" />
        </>
      )}
    </g>
  );
}

function Shadow({ rx, dx = 10 }: { rx: number; dx?: number }): ReactElement {
  return <ellipse cx={dx} cy={-1} rx={rx} ry={7} fill={C.shadow} />;
}

function Cottage({ id, wall, roof }: { id: string; wall: string; roof: string }): ReactElement {
  return (
    <g id={id}>
      <Shadow rx={42} />
      {block({ w: 56, wh: 26, rh: 26, over: 5, wall, roof, wins: 2, door: true, wreath: true })}
      <Chimney x={16} y={-44} h={14} />
    </g>
  );
}

function Church(): ReactElement {
  return (
    <g id="church">
      <Shadow rx={62} dx={12} />
      <g transform="translate(14 0)">{block({ w: 62, wh: 32, rh: 24, over: 5, wall: '#e8dfce', roof: '#46566d', wins: 2, door: true })}</g>
      <rect x={-40} y={-62} width={26} height={62} fill="#e0d6c3" />
      <rect x={-40} y={-8} width={26} height={8} fill="rgba(20,30,50,0.16)" />
      <path d="M-34-30v-9q4-6 8 0v9zM-34-50v-8q4-6 8 0v8z" fill={WIN} stroke={FRAME} strokeWidth={0.9} />
      <path d="M-43-62H-11L-27-98Z" fill="#46566d" />
      <path d="M-43-62H-11L-17-74H-37Z" fill={C.cap} />
      <path d="M-27-98L-17-74H-12.5L-27-98Z" fill="rgba(10,20,40,0.22)" />
      <path d="M-27-99v-10M-31-105h8" stroke="#ffd86b" strokeWidth={2} strokeLinecap="round" />
      <circle cx={-27} cy={-80} r={0.01} fill="none" />
    </g>
  );
}

function Stall({ id, a, b }: { id: string; a: string; b: string }): ReactElement {
  const stripes: ReactNode[] = [];
  for (let i = 0; i < 6; i++) {
    const x0 = -24 + i * 8;
    stripes.push(<path key={i} d={`M${x0} -36H${x0 + 8}L${x0 + 9} -23H${x0 - 1}Z`} fill={i % 2 ? b : a} />);
    stripes.push(<circle key={`s${i}`} cx={x0 + 4} cy={-23} r={4.2} fill={i % 2 ? b : a} />);
  }
  return (
    <g id={id}>
      <Shadow rx={30} dx={6} />
      <path d="M-20-12V-30M20-12V-30" stroke="#6b4a33" strokeWidth={2} />
      <rect x={-22} y={-13} width={44} height={13} rx={1.5} fill="#8b5a36" />
      <rect x={-22} y={-13} width={44} height={3} fill="#a9733f" />
      {[-12, -4, 5, 13].map((x, i) => <circle key={x} cx={x} cy={-16} r={2.6} fill={['#d9382e', '#ffc766', '#2f8f63', '#8cc8ff'][i]} />)}
      {stripes}
      <rect x={-25} y={-40} width={50} height={5} rx={2.4} fill={C.cap} />
      <circle cx={0} cy={-17} r={2.4} fill={WIN} />
    </g>
  );
}

function Hut(): ReactElement {
  return (
    <g id="hut">
      <Shadow rx={30} dx={6} />
      {block({ w: 34, wh: 20, rh: 18, over: 3, wall: '#8b5a36', roof: '#5a4034', wins: 1, door: true })}
      <path d="M12-30v-14" stroke="#2a3744" strokeWidth={3} />
      <circle cx={13} cy={-50} r={3.4} fill="rgba(236,243,250,0.4)" />
    </g>
  );
}

function Hall({ id, kind }: { id: string; kind: string }): ReactElement {
  const ginger = kind === 'ginger';
  const wall = ginger ? '#a8693a' : kind === 'ice' ? '#cfdcec' : kind === 'pine' ? '#7b5a3c' : kind === 'holly' ? '#e4d3b0' : '#e9dcc0';
  const roof = ginger ? '#7a4526' : kind === 'ice' ? '#5b86a8' : kind === 'pine' ? '#3d6b57' : kind === 'holly' ? '#2f6f4c' : '#8f3b30';
  const orn: ReactNode[] = [];
  if (kind === 'star') orn.push(<path key="o" d="M0-8 2.4-2.4 8.6-2 3.8 1.6 5.4 7.6 0 4 -5.4 7.6 -3.8 1.6 -8.6-2 -2.4-2.4Z" fill="#ffd86b" stroke="#c99a1f" strokeWidth={0.8} transform="translate(0 -108)" />);
  if (kind === 'holly') for (let i = 0; i < 9; i++) orn.push(<circle key={i} cx={-60 + i * 15} cy={-27 + (i % 2) * 2} r={2.2} fill="#d9382e" />);
  if (kind === 'ginger') {
    for (let i = 0; i < 8; i++) orn.push(<circle key={i} cx={-56 + i * 16} cy={-28 + (i % 2) * 2} r={2.6} fill={['#d9382e', '#ffc766', '#7fd6a4', '#8cc8ff'][i % 4]} />);
    orn.push(<path key="cane" d="M62 0V-24Q62-32 68-32T74-26" stroke="#d9382e" strokeWidth={4} fill="none" />, <path key="cane2" d="M62 0V-24Q62-32 68-32T74-26" stroke="#f6ecd6" strokeWidth={4} strokeDasharray="4 4" fill="none" />);
  }
  if (kind === 'pine') orn.push(<use key="o" href="#fir0" x={-82} y={2} />, <use key="o2" href="#fir2" x={86} y={2} />);
  return (
    <g id={id}>
      <Shadow rx={84} dx={12} />
      {block({ w: 120, wh: 34, rh: 26, over: 8, wall, roof, wins: 4, winW: 10, winH: 15, door: true })}
      <rect x={-17} y={-76} width={34} height={46} fill={wall} />
      <rect x={-17} y={-34} width={34} height={4} fill="rgba(20,30,50,0.18)" />
      <circle cx={0} cy={-58} r={10.5} fill="#f6ecd6" stroke={FRAME} strokeWidth={1.4} />
      <path d="M0-58V-65M0-58L5-55" stroke={FRAME} strokeWidth={1.5} strokeLinecap="round" />
      <path d="M-22-76H22L0-102Z" fill={roof} />
      <path d="M-22-76H22L14-86H-14Z" fill={C.cap} />
      <path d="M0-102L22-76H17L0-102Z" fill="rgba(10,20,40,0.22)" />
      {orn}
    </g>
  );
}

function Workshop(): ReactElement {
  const { t } = useI18n();
  return (
    <g id="workshop">
      <Shadow rx={112} dx={14} />
      <g transform="translate(-72 0)">{block({ w: 60, wh: 38, rh: 24, over: 5, wall: '#c98b5c', roof: '#a1272a', wins: 2 })}</g>
      <g transform="translate(30 0)">{block({ w: 104, wh: 46, rh: 30, over: 7, wall: '#e9dcc0', roof: '#a1272a', wins: 4, winW: 11, winH: 14, door: true, wreath: true })}</g>
      <Chimney x={-90} y={-62} h={26} />
      <Chimney x={-66} y={-66} h={20} />
      <Chimney x={62} y={-76} h={22} />
      <rect x={-8} y={-96} width={78} height={14} rx={3} fill="#4a2f22" stroke="#e8b94a" strokeWidth={1.4} />
      <text x={31} y={-85.5} textAnchor="middle" fontFamily="Lilita One, sans-serif" fontSize={11} fill="#ffd86b">{t('map.workshopSign')}</text>
      <path d="M92 0V-34Q92-48 104-48T116-38" stroke="#d9382e" strokeWidth={6} fill="none" strokeLinecap="round" />
      <path d="M92 0V-34Q92-48 104-48T116-38" stroke="#f6ecd6" strokeWidth={6} strokeDasharray="5 5" fill="none" />
      <use href="#gift0" x={-34} y={4} />
      <use href="#gift1" x={-20} y={6} />
    </g>
  );
}

function Barn(): ReactElement {
  return (
    <g id="barn">
      <Shadow rx={56} dx={10} />
      <rect x={-38} y={-40} width={76} height={40} fill="#9c3a2e" />
      <rect x={-38} y={-6} width={76} height={6} fill="rgba(20,30,50,0.2)" />
      <path d="M-44-38L-34-60L-16-74H16L34-60L44-38Z" fill="#6e2a24" />
      <path d="M-44-38L-34-60L-16-74H16L34-60L44-38L38-38L30-56L14-68H-14L-30-56L-38-38Z" fill={C.cap} />
      <rect x={-17} y={-34} width={34} height={34} fill="#7b2e26" stroke="#f6ecd6" strokeWidth={1.8} />
      <path d="M-17-34L17 0M17-34L-17 0" stroke="#f6ecd6" strokeWidth={1.8} />
      <rect x={-8} y={-60} width={16} height={12} rx={1.5} fill={WIN} stroke="#f6ecd6" strokeWidth={1.4} />
      <path d="M0-74V-86M-6-82H6" stroke="#2a3744" strokeWidth={1.6} />
      <path d="M-34-4h-14M-34-12h-14" stroke="#f6ecd6" strokeWidth={1.4} />
    </g>
  );
}

export function Buildings(): ReactElement {
  return (
    <>
      <Cottage id="cot1" wall="#e5d2ad" roof="#8f3b30" />
      <Cottage id="cot2" wall="#d9a597" roof="#3d6b57" />
      <Cottage id="cot3" wall="#a9bdd6" roof="#7d3f4f" />
      <Cottage id="cot4" wall="#e9c98b" roof="#46607d" />
      <Church />
      <Stall id="stall0" a="#d9382e" b="#f6ecd6" />
      <Stall id="stall1" a="#2f8f63" b="#f6ecd6" />
      <Stall id="stall2" a="#3f6fb5" b="#f6ecd6" />
      <Stall id="stall3" a="#e8b94a" b="#f6ecd6" />
      <Hut />
      <Hall id="hall-star" kind="star" />
      <Hall id="hall-pine" kind="pine" />
      <Hall id="hall-ice" kind="ice" />
      <Hall id="hall-holly" kind="holly" />
      <Hall id="hall-ginger" kind="ginger" />
      <Workshop />
      <Barn />
    </>
  );
}
