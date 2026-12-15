import type { Polyline, Vec } from '../geometry';
import type { LText } from '../i18n/types';

export type NodeKind = 'plain' | 'switch';
export type EdgeKind = 'corridor' | 'through' | 'arc' | 'chord' | 'stem' | 'track';
export type FacilityKind = 'station' | 'depot' | 'hub';

export interface NetNode {
  idx: number;
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  /** Arêtes incidentes. */
  edges: number[];
  /** Aiguille : arête « talon » (−1 sinon). */
  stem: number;
  /** Aiguille : les deux arêtes « pointe ». */
  branches: number[];
  /** Rayon (longueur d’arc le long des arêtes incidentes) protégé par la ressource nœud. */
  zone: number;
  facility: string | null;
}

export interface NetEdge {
  idx: number;
  id: string;
  /** Nœuds de départ / d’arrivée de la polyligne. */
  a: number;
  b: number;
  poly: Polyline;
  length: number;
  kind: EdgeKind;
  facility: string | null;
  /** Numéro de voie dans l’installation (−1 hors voie principale). */
  track: number;
  /** Sens autorisés : a→b, b→a. */
  fwd: boolean;
  bwd: boolean;
  /** Limite de vitesse (u/s). */
  vmax: number;
  label: LText;
  /** Tronçon sur lequel un incident « voie bloquée » est proposé. */
  stretch: boolean;
  /** Voies d’installation : abscisse d’arrêt (tête du train) mesurée depuis a, par sens. */
  stopFwd: number;
  stopBwd: number;
}

export interface PlatformRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

export interface Facility {
  id: string;
  name: LText;
  short: LText;
  kind: FacilityKind;
  k: number;
  L: number;
  A: Vec;
  B: Vec;
  eu: Vec;
  ev: Vec;
  twoWay: boolean;
  nodeA: number;
  nodeB: number;
  /** Arête de chaque voie (indice = numéro de voie). */
  tracks: number[];
  edges: number[];
  nodes: number[];
  /** Zone de quai en abscisse locale u. */
  Fa: number;
  Fb: number;
  platforms: PlatformRect[];
  /** Position d’étiquette (monde). */
  label: Vec;
  /** Angle du repère local (rad). */
  angle: number;
}

export interface Crossing {
  id: string;
  name: LText;
  edge: number;
  /** Abscisse du centre sur l’arête (depuis a). */
  d: number;
  half: number;
  x: number;
  y: number;
  /** Cap de la voie au passage. */
  angle: number;
}

export interface Network {
  nodes: NetNode[];
  edges: NetEdge[];
  facilities: Facility[];
  crossings: Crossing[];
  world: { w: number; h: number };
  /** Successeurs de chaque arête orientée (indice = e*2 + (sens>0 ? 0 : 1)). */
  next: number[][];
  /** Problèmes détectés à la construction (doit rester vide). */
  problems: string[];
  facilityById: Map<string, Facility>;
}

export const dirIndex = (edge: number, dir: 1 | -1): number => edge * 2 + (dir > 0 ? 0 : 1);
export const dirEdge = (de: number): number => de >> 1;
export const dirSign = (de: number): 1 | -1 => ((de & 1) === 0 ? 1 : -1);
export const reverseDir = (de: number): number => de ^ 1;
