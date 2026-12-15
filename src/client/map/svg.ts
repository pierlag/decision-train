export const NS = 'http://www.w3.org/2000/svg';

type Attrs = Record<string, string | number>;

export function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs?: Attrs, parent?: Element | null): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  if (attrs) for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
  parent?.appendChild(e);
  return e;
}

export const r1 = (n: number): string => (Math.round(n * 10) / 10).toString();

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export const show = (e: SVGElement, on: boolean): void => {
  e.style.display = on ? '' : 'none';
};
