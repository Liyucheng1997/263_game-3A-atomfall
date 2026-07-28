/**
 * Sound routing.
 *
 * AUDIO owns the patch library; these are the ids it actually defines
 * (`src/audio/library/ui.js`). Everything this module wants is expressed as a
 * semantic name here and mapped onto a real patch, so that a rename over there
 * is one table edit over here rather than a scatter of silent, misspelled
 * `play()` calls.
 *
 * A few things are deliberately absent: AUDIO already reacts to
 * `dialogue:opened`, `dialogue:closed`, `dialogue:choice`, `ui:notify`,
 * `player:xp` and `world:discovered` on the bus. Playing those ourselves would
 * double them up, so we let the events do the work and only voice the things
 * nobody else is listening for.
 */

const MAP = {
  key: 'ui.key',
  type: 'ui.key',
  move: 'ui.tab',
  select: 'ui.select',
  back: 'ui.back',
  deny: 'ui.error',
  confirm: 'ui.select',
  unlock: 'ui.discover',
  lockout: 'ui.error',
  boot: 'ui.toggle',
  interact: 'world.interact',
  creak: 'world.creak',
  bell: 'world.bell',
};

export function sfx(ctx, name, opts) {
  const id = MAP[name];
  if (!id) return null;
  return ctx.get('audio')?.play?.(id, opts ?? {}) ?? null;
}

export { MAP as SFX_MAP };
