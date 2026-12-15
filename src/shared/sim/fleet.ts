import type { LText } from '../i18n/types';
import type { TrainClass, TrainSpec } from './types';

export interface ClassParams {
  vmax: number;
  accel: number;
  brake: number;
  minDwell: number;
}

export const CLASS_PARAMS: Record<TrainClass, ClassParams> = {
  express: { vmax: 118, accel: 26, brake: 36, minDwell: 10 },
  omnibus: { vmax: 96, accel: 24, brake: 34, minDwell: 16 },
  cargo: { vmax: 66, accel: 18, brake: 30, minDwell: 20 },
  spare: { vmax: 88, accel: 24, brake: 34, minDwell: 14 },
};

/** Arrêts commerciaux (voyageurs) et débit moyen d’arrivée des voyageurs (par seconde simulée). */
export const STATION_RATES: Record<string, number> = {
  N: 0.2,
  SAP: 0.13,
  LAC: 0.15,
  HOUX: 0.16,
  C: 0.11,
};

export const CAR_GAP = 4;
export const LOCO_LEN = 34;
export const COACH_LEN = 30;

const GREEN = { body: '#2e7d52', accent: '#f1e6c9', roof: '#1c4a31' };
const RED = { body: '#c4322f', accent: '#e9b949', roof: '#7b1d1e' };
const BLUE = { body: '#2f62a0', accent: '#f4f7fb', roof: '#1a3b66' };
const TEAL = { body: '#1f8a86', accent: '#f6d77a', roof: '#12514f' };

const RING_LINE = ['N', 'SAP', 'LAC', 'HOUX'];

const L_RING: LText = { fr: 'Omnibus du pourtour', en: 'Ring omnibus' };
const L_NS: LText = { fr: 'Express Nord–Sud', en: 'North–South express' };
const L_SN: LText = { fr: 'Express Sud–Nord', en: 'South–North express' };
const L_CARGO: LText = { fr: 'Fret cadeaux', en: 'Gift freight' };
const L_SPARE: LText = { fr: 'Renfort', en: 'Reserve' };

export const FLEET: TrainSpec[] = [
  { id: 'O1', name: 'O-Flocon', cls: 'omnibus', lineId: 'O', lineLabel: L_RING, cars: 4, capacity: 70, stops: RING_LINE, home: 'N', homeTrack: 1, homeDir: 1, colors: GREEN, startAfter: 3, spare: false },
  { id: 'O2', name: 'O-Mésange', cls: 'omnibus', lineId: 'O', lineLabel: L_RING, cars: 4, capacity: 70, stops: ['LAC', 'HOUX', 'N', 'SAP'], home: 'LAC', homeTrack: 1, homeDir: 1, colors: GREEN, startAfter: 9, spare: false },
  { id: 'O3', name: 'O-Bonnet Rouge', cls: 'omnibus', lineId: 'O', lineLabel: L_RING, cars: 4, capacity: 70, stops: ['SAP', 'LAC', 'HOUX', 'N'], home: 'SAP', homeTrack: 1, homeDir: 1, colors: GREEN, startAfter: 15, spare: false },
  { id: 'E1', name: 'E-Comète', cls: 'express', lineId: 'E1', lineLabel: L_NS, cars: 4, capacity: 90, stops: ['C', 'HOUX', 'N'], home: 'N', homeTrack: 2, homeDir: 1, colors: RED, startAfter: 5, spare: false },
  { id: 'E2', name: 'E-Étoile Filante', cls: 'express', lineId: 'E2', lineLabel: L_SN, cars: 4, capacity: 90, stops: ['SAP', 'LAC', 'C'], home: 'C', homeTrack: 2, homeDir: -1, colors: RED, startAfter: 12, spare: false },
  { id: 'F1', name: 'F-Hotte-1', cls: 'cargo', lineId: 'F1', lineLabel: L_CARGO, cars: 4, capacity: 0, stops: ['HOUX', 'SAP'], home: 'HOUX', homeTrack: 1, homeDir: 1, colors: BLUE, startAfter: 8, spare: false },
  { id: 'F2', name: 'F-Hotte-2', cls: 'cargo', lineId: 'F2', lineLabel: L_CARGO, cars: 4, capacity: 0, stops: ['N', 'LAC'], home: 'DEP', homeTrack: 2, homeDir: 1, colors: BLUE, startAfter: 20, spare: false },
  { id: 'R1', name: 'R-Lutin', cls: 'spare', lineId: 'R', lineLabel: L_SPARE, cars: 3, capacity: 50, stops: ['N', 'SAP', 'LAC', 'HOUX'], home: 'DEP', homeTrack: 1, homeDir: 1, colors: TEAL, startAfter: 0, spare: true },
  { id: 'R2', name: 'R-Lanterne', cls: 'spare', lineId: 'R', lineLabel: L_SPARE, cars: 3, capacity: 50, stops: ['LAC', 'HOUX', 'N', 'SAP'], home: 'ATE', homeTrack: 1, homeDir: 1, colors: TEAL, startAfter: 0, spare: true },
];

export function carLengths(spec: TrainSpec): number[] {
  const out = [LOCO_LEN];
  for (let i = 1; i < spec.cars; i++) out.push(COACH_LEN);
  return out;
}
