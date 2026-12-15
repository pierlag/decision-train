import { desk } from './desk';
import { model } from './model';
import { panels } from './panels';
import { server } from './server';
import { sim } from './sim';
import { ui } from './ui';

/** Catalogue unique : chaque clé porte son texte français et son texte anglais côte à côte. */
export const MESSAGES = { ...sim, ...model, ...server, ...ui, ...panels, ...desk } as const;
