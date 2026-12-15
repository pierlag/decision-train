/** Heure affichée au démarrage de la simulation (17:00:00, crépuscule de Noël). */
export const CLOCK_START = 17 * 3600;

export function clockString(t: number): string {
  const s = Math.floor(CLOCK_START + t);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}
