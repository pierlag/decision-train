import type { Txt } from '../i18n';
import type { LText } from '../i18n/types';
import type { Train } from './types';

export const LINE_ARRIVAL_LIMIT = 40;
export interface LineArrival {
  t: number;
  train: string;
  station: Txt;
  delay: number;
  mean: number;
}
export type LineArrivals = Readonly<Record<string, readonly LineArrival[]>>;

export interface LineHistory {
  id: string;
  name: LText;
  trains: string[];
  arrivals: number;
  delaySum: number;
  mean: number | null;
}

export function lineHistory(trains: readonly Train[]): LineHistory[] {
  const lines = new Map<string, LineHistory>();
  for (const { spec, stats } of trains) {
    let line = lines.get(spec.lineId);
    if (!line) {
      line = { id: spec.lineId, name: spec.lineLabel, trains: [], arrivals: 0, delaySum: 0, mean: null };
      lines.set(line.id, line);
    }
    line.trains.push(spec.id);
    line.arrivals += stats.arrivals;
    line.delaySum += stats.delaySum;
    line.mean = line.arrivals ? line.delaySum / line.arrivals : null;
  }
  return [...lines.values()];
}

/** Comparaison à la seconde affichée ; aucun gagnant arbitraire si les moyennes sont égales. */
export function delayBalance(lines: readonly LineHistory[]) {
  const measured = lines.filter(line => line.mean !== null);
  const arrivals = measured.reduce((n, line) => n + line.arrivals, 0);
  const mean = arrivals ? measured.reduce((n, line) => n + line.delaySum, 0) / arrivals : null;
  const delays = measured.map(line => Math.round(line.mean!));
  const worst = Math.max(...delays);
  const targets = Math.min(...delays) < worst ? measured.filter((_, i) => delays[i] === worst) : [];
  return { mean, targets, measured: measured.length };
}
