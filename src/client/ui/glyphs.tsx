import type { ReactNode, SVGProps } from 'react';

type P = Omit<SVGProps<SVGSVGElement>, 'fill'>;

function Glyph({ children, fill, ...rest }: P & { children: ReactNode; fill?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill={fill ? 'currentColor' : 'none'}
      stroke={fill ? 'none' : 'currentColor'}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const Play = (p: P) => (
  <Glyph fill {...p}>
    <path d="M8 5.2v13.6a.7.7 0 0 0 1.07.6l10.6-6.8a.7.7 0 0 0 0-1.2L9.07 4.6A.7.7 0 0 0 8 5.2z" />
  </Glyph>
);
export const Pause = (p: P) => (
  <Glyph fill {...p}>
    <rect x="6.5" y="5" width="4" height="14" rx="1" />
    <rect x="13.5" y="5" width="4" height="14" rx="1" />
  </Glyph>
);
export const Reset = (p: P) => (
  <Glyph {...p}>
    <path d="M3.6 12a8.4 8.4 0 1 0 2.6-6.1" />
    <path d="M3.4 4.4v4.9h4.9" />
  </Glyph>
);
export const Snow = (p: P) => (
  <Glyph {...p}>
    <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9" />
    <path d="M9.6 4.6 12 6.6l2.4-2M9.6 19.4l2.4-2 2.4 2" />
  </Glyph>
);
export const Barricade = (p: P) => (
  <Glyph {...p}>
    <rect x="3.5" y="7" width="17" height="6" rx="1" />
    <path d="M7 13v7M17 13v7M8 7l3 6M13 7l3 6" />
  </Glyph>
);
export const Crossbuck = (p: P) => (
  <Glyph {...p}>
    <path d="M5 4.5 19 15M19 4.5 5 15M12 10v10.5" />
  </Glyph>
);
export const Bolt = (p: P) => (
  <Glyph {...p}>
    <path d="M13.4 2.8 5.2 13.4h6l-1 7.8 8.6-10.9h-6z" />
  </Glyph>
);
export const Crowd = (p: P) => (
  <Glyph {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6" />
    <circle cx="17.2" cy="9" r="2.5" />
    <path d="M16.6 14.2c2.9.2 4.8 2.3 4.8 5.3" />
  </Glyph>
);
export const Restore = (p: P) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m8 12.5 3 3 5-6" />
  </Glyph>
);
export const Plus = (p: P) => (
  <Glyph {...p}>
    <path d="M12 5v14M5 12h14" />
  </Glyph>
);
export const Minus = (p: P) => (
  <Glyph {...p}>
    <path d="M5 12h14" />
  </Glyph>
);
export const Fit = (p: P) => (
  <Glyph {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Glyph>
);
export const Follow = (p: P) => (
  <Glyph {...p}>
    <circle cx="12" cy="12" r="5.5" />
    <path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
  </Glyph>
);
export const Tag = (p: P) => (
  <Glyph {...p}>
    <path d="M3.5 11.4V4.6a1.1 1.1 0 0 1 1.1-1.1h6.8l9.1 9.1-7.9 7.9z" />
    <circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none" />
  </Glyph>
);
export const Check = (p: P) => (
  <Glyph {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Glyph>
);
export const Warn = (p: P) => (
  <Glyph {...p}>
    <path d="M12 3.6 2.9 19.4h18.2z" />
    <path d="M12 10v4.4M12 17.1v.2" />
  </Glyph>
);
export const Chevron = (p: P) => (
  <Glyph {...p}>
    <path d="m6 9 6 6 6-6" />
  </Glyph>
);
export const Close = (p: P) => (
  <Glyph {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Glyph>
);
export const Pulse = (p: P) => (
  <Glyph {...p}>
    <path d="M3 12h4l3-8 4 16 3-8h4" />
  </Glyph>
);
export const Star = (p: P) => (
  <Glyph fill {...p}>
    <path d="m12 2.2 2.7 6.6 7.1.5-5.4 4.6 1.7 6.9L12 17.2l-6.1 3.6 1.7-6.9L2.2 9.3l7.1-.5z" />
  </Glyph>
);
export const Locate = (p: P) => (
  <Glyph {...p}>
    <path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.4" />
  </Glyph>
);
