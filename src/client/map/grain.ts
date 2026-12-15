import { Rng } from '../../shared/rng';

let cached: string | null = null;

/** Tuile de neige poudreuse 256×256 générée une fois (aucun fichier image, compatible CSP `img-src data:`). */
export function makeGrain(): string {
  if (cached !== null) return cached;
  cached = '';
  try {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const g = c.getContext('2d');
    if (!g) return cached;
    const rng = new Rng(77);
    for (let i = 0; i < 3400; i++) {
      const bright = rng.next() < 0.5;
      g.fillStyle = bright ? `rgba(255,255,255,${(0.3 + rng.next() * 0.5).toFixed(2)})` : `rgba(110,140,185,${(0.1 + rng.next() * 0.2).toFixed(2)})`;
      const s = 0.7 + rng.next() * 1.5;
      g.fillRect(rng.next() * 256, rng.next() * 256, s, s);
    }
    cached = c.toDataURL('image/png');
  } catch {
    cached = '';
  }
  return cached;
}
