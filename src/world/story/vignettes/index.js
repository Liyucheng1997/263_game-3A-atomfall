import { DOMESTIC } from './domestic.js';
import { CIVIC } from './civic.js';
import { ROADSIDE } from './roadside.js';
import { BLASTZONE } from './blastzone.js';

/**
 * The authored set. Order matters only for the fallback demo layout, where the
 * player walks the spiral outward from spawn — so the quiet domestic scenes
 * come first and the crater comes last.
 */
export const VIGNETTES = [...DOMESTIC, ...CIVIC, ...ROADSIDE, ...BLASTZONE];

export const VIGNETTE_BY_ID = new Map(VIGNETTES.map((v) => [v.id, v]));

export { DOMESTIC, CIVIC, ROADSIDE, BLASTZONE };
