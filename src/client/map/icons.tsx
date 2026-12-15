import type { ReactElement, ReactNode } from 'react';

export const C = {
  snow: '#b7c9de',
  snowHi: '#e4edf7',
  snowLo: '#8ea6c4',
  cap: '#eef4fb',
  capShade: '#cddbec',
  fir: '#1d5b47',
  firDark: '#144536',
  trunk: '#4a3426',
  warm: '#ffc766',
  cream: '#f6ecd6',
  shadow: 'rgba(8,22,44,0.26)',
};

const ORN = ['#d9382e', '#ffc766', '#8cc8ff', '#7fd6a4'];

function Fir({ id, w, h, tiers, lights = false, star = false }: { id: string; w: number; h: number; tiers: number; lights?: boolean; star?: boolean }): ReactElement {
  const trunk = h * 0.12;
  const th = (h - trunk) / (1 + (tiers - 1) * 0.55);
  const step = th * 0.55;
  const out: ReactNode[] = [];
  for (let i = 0; i < tiers; i++) {
    const wi = w * (1 - i * 0.2);
    const yb = -trunk - i * step;
    const yt = yb - th;
    const my = yt + th * 0.52;
    out.push(
      <path key={`b${i}`} d={`M${-wi} ${yb}L0 ${yt}L${wi} ${yb}Q0 ${yb + 7} ${-wi} ${yb}Z`} fill={C.fir} />,
      <path key={`d${i}`} d={`M0 ${yt}L${wi} ${yb}Q${wi * 0.4} ${yb + 5} 0 ${yb + 4}Z`} fill={C.firDark} />,
      <path key={`l${i}`} d={`M0 ${yt}L${-wi * 0.5} ${my}Q${-wi * 0.34} ${my - 5} ${-wi * 0.2} ${my + 2}Q0 ${my - 5} 0 ${my}Z`} fill={C.cap} />,
      <path key={`r${i}`} d={`M0 ${yt}L${wi * 0.5} ${my}Q${wi * 0.34} ${my - 5} ${wi * 0.2} ${my + 2}Q0 ${my - 5} 0 ${my}Z`} fill={C.capShade} />,
    );
    if (lights) for (let j = 0; j < 4; j++) out.push(<circle key={`o${i}${j}`} cx={(j - 1.5) * wi * 0.42} cy={yb - 2 - ((j * 7 + i * 3) % 6)} r={1.7} fill={ORN[(i + j) % 4]} />);
  }
  if (star) out.push(<path key="star" d="M0-6 1.8-1.8 6.4-1.6 2.8 1.2 4 5.6 0 3 -4 5.6 -2.8 1.2 -6.4-1.6 -1.8-1.8Z" fill="#ffd86b" transform={`translate(0 ${-h - 2})`} />);
  return (
    <g id={id}>
      <ellipse cx={w * 0.38} cy={1} rx={w * 0.9} ry={w * 0.24} fill={C.shadow} />
      <rect x={-w * 0.12} y={-trunk} width={w * 0.24} height={trunk + 1} fill={C.trunk} />
      {out}
    </g>
  );
}

function Gift({ id, box, rib }: { id: string; box: string; rib: string }): ReactElement {
  return (
    <g id={id}>
      <ellipse cx={3} cy={0} rx={9} ry={2.6} fill={C.shadow} />
      <rect x={-7} y={-12} width={14} height={12} rx={1.2} fill={box} />
      <rect x={-7} y={-12} width={14} height={3} fill="rgba(255,255,255,0.22)" />
      <rect x={-1.3} y={-12} width={2.6} height={12} fill={rib} />
      <rect x={-7} y={-7} width={14} height={2.2} fill={rib} />
      <path d="M0-12C-6-19-8-12 0-12C8-12 6-19 0-12Z" fill={rib} />
    </g>
  );
}

function Props(): ReactElement {
  return (
    <>
      <Gift id="gift0" box="#d9382e" rib="#f6ecd6" />
      <Gift id="gift1" box="#2f8f63" rib="#ffc766" />
      <Gift id="gift2" box="#3f6fb5" rib="#e4edf7" />
      <g id="snowman">
        <ellipse cx={5} cy={0} rx={14} ry={4} fill={C.shadow} />
        <circle cx={0} cy={-9} r={10} fill="#f4f8fd" />
        <circle cx={0} cy={-24} r={7.5} fill="#f4f8fd" />
        <circle cx={0} cy={-35} r={5.6} fill="#f4f8fd" />
        <path d="M-9-23L-20-30M9-23L20-31" stroke="#5a4034" strokeWidth={1.4} strokeLinecap="round" />
        <rect x={-5} y={-45} width={10} height={6} rx={1} fill="#2b2f3a" />
        <rect x={-7} y={-40} width={14} height={2.2} rx={1} fill="#2b2f3a" />
        <path d="M0-35l7 1.4-7 1.2z" fill="#ff8a3d" />
        <path d="M-6-29q6 3 12 0v3q-6 3-12 0z" fill="#d9382e" />
        <circle cx={-2} cy={-36.5} r={0.8} fill="#202733" />
        <circle cx={2} cy={-36.5} r={0.8} fill="#202733" />
      </g>
      <g id="deer">
        <ellipse cx={3} cy={0} rx={14} ry={3} fill={C.shadow} />
        <path d="M-7-6v6M-3-6v6M4-6v6M8-6v6" stroke="#6b4429" strokeWidth={1.6} strokeLinecap="round" />
        <ellipse cx={0} cy={-9} rx={11} ry={5.6} fill="#8a5a3c" />
        <ellipse cx={0} cy={-6.5} rx={8} ry={2.4} fill="#c9a07c" />
        <path d="M8-11l4-6" stroke="#8a5a3c" strokeWidth={3.4} strokeLinecap="round" />
        <circle cx={13} cy={-18} r={3.6} fill="#8a5a3c" />
        <circle cx={16} cy={-17} r={1.6} fill="#d9382e" />
        <path d="M12-21l-2-5 2 2 1-4M14-21l2-5-1 3 3-3" stroke="#d9c8a8" strokeWidth={1.1} fill="none" strokeLinecap="round" />
        <circle cx={-11} cy={-10} r={1.8} fill="#f4f8fd" />
      </g>
      <g id="sled">
        <ellipse cx={4} cy={0} rx={24} ry={4} fill={C.shadow} />
        <path d="M-22-2Q-26-4-22-6H20Q27-6 24-12" stroke="#c9a15a" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        <path d="M-18-6V-14H16V-8Q22-8 20-6Z" fill="#a1272a" />
        <rect x={-18} y={-17} width={34} height={4} rx={1.5} fill="#7a1d20" />
        <use href="#gift1" x={-6} y={-14} />
        <use href="#gift2" x={7} y={-15} />
      </g>
      <g id="skater">
        <ellipse cx={1} cy={0.5} rx={5} ry={1.6} fill="rgba(20,50,80,0.35)" />
        <path d="M-1-4Q-9-3-11-9" stroke="#d9382e" strokeWidth={1.8} fill="none" strokeLinecap="round" />
        <ellipse cx={0} cy={-5} rx={3.6} ry={5} fill="#2f62a0" />
        <circle cx={0} cy={-11.6} r={2.7} fill="#f1d3b8" />
        <path d="M-2.7-12.8q2.7-3 5.4 0z" fill="#d9382e" />
      </g>
      <g id="barrel">
        <ellipse cx={3} cy={0} rx={9} ry={2.4} fill={C.shadow} />
        <path d="M-6-14h12v13q-6 2-12 0z" fill="#8b5a36" />
        <rect x={-6} y={-11} width={12} height={1.5} fill="#3a2c24" />
        <rect x={-6} y={-5} width={12} height={1.5} fill="#3a2c24" />
        <ellipse cx={0} cy={-14} rx={6} ry={2} fill="#f4f8fd" />
      </g>
      <g id="lamp">
        <ellipse cx={2} cy={0} rx={4} ry={1.4} fill={C.shadow} />
        <rect x={-0.9} y={-20} width={1.8} height={20} fill="#2a3744" />
        <rect x={-3.2} y={-27} width={6.4} height={7.4} rx={1.6} fill="#ffe3a0" stroke="#2a3744" strokeWidth={1} />
        <path d="M-4.4-27L0-31.4 4.4-27z" fill="#2a3744" />
      </g>
    </>
  );
}

export function Defs({ grain }: { grain: string }): ReactElement {
  return (
    <defs>
      <radialGradient id="g-snow" gradientUnits="userSpaceOnUse" cx={1250} cy={880} r={1500}>
        <stop offset="0" stopColor="#c8d8eb" />
        <stop offset="0.55" stopColor="#b7c9de" />
        <stop offset="1" stopColor="#9db3cf" />
      </radialGradient>
      <radialGradient id="g-lake" cx="0.45" cy="0.4" r="0.7">
        <stop offset="0" stopColor="#d3eef8" />
        <stop offset="0.6" stopColor="#9fd0e6" />
        <stop offset="1" stopColor="#6fa8c9" />
      </radialGradient>
      <radialGradient id="g-glow"><stop offset="0" stopColor="#ffc766" stopOpacity="0.5" /><stop offset="0.45" stopColor="#ffb347" stopOpacity="0.16" /><stop offset="1" stopColor="#ffb347" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-glow-red"><stop offset="0" stopColor="#ff5a4d" stopOpacity="0.7" /><stop offset="1" stopColor="#ff5a4d" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-glow-green"><stop offset="0" stopColor="#7fe8aa" stopOpacity="0.7" /><stop offset="1" stopColor="#7fe8aa" stopOpacity="0" /></radialGradient>
      <radialGradient id="g-glow-amber"><stop offset="0" stopColor="#ffc766" stopOpacity="0.75" /><stop offset="1" stopColor="#ffc766" stopOpacity="0" /></radialGradient>
      <linearGradient id="g-cone" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff0b8" stopOpacity="0.55" />
        <stop offset="1" stopColor="#fff0b8" stopOpacity="0" />
      </linearGradient>
      <radialGradient id="g-plaza" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="#a6b9d1" />
        <stop offset="0.8" stopColor="#abbed5" />
        <stop offset="1" stopColor="#abbed5" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="g-wood" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#6a4a3a" />
        <stop offset="0.5" stopColor="#4a352a" />
        <stop offset="1" stopColor="#35261f" />
      </linearGradient>
      <pattern id="p-wood" width={260} height={40} patternUnits="userSpaceOnUse">
        <rect width={260} height={40} fill="#4a352a" />
        <path d="M0 6Q60 2 130 7T260 5M0 17Q80 21 150 16T260 18M0 30Q50 27 120 31T260 29" stroke="#2e1f19" strokeWidth={1.4} fill="none" opacity={0.55} />
        <path d="M0 11Q70 14 140 10T260 12M0 24Q90 22 170 25T260 23" stroke="#7a5642" strokeWidth={1} fill="none" opacity={0.5} />
      </pattern>
      {grain && (
        <pattern id="p-grain" width={256} height={256} patternUnits="userSpaceOnUse">
          <image href={grain} width={256} height={256} />
        </pattern>
      )}
      <clipPath id="c-board"><rect x={58} y={58} width={2384} height={1664} rx={30} /></clipPath>
      <Fir id="fir0" w={21} h={68} tiers={3} />
      <Fir id="fir1" w={17} h={86} tiers={4} />
      <Fir id="fir2" w={22} h={70} tiers={3} lights />
      <Fir id="firBig" w={30} h={112} tiers={5} lights star />
      <Props />
    </defs>
  );
}
