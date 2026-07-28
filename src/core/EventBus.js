/**
 * Minimal synchronous pub/sub. Every cross-module message in ATOMFALL goes
 * through here so modules never import each other directly.
 *
 * Channel names are namespaced with ':' — e.g. 'combat:hit', 'ui:notify'.
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._channels = new Map();
    this._muted = false;
  }

  /** @returns {() => void} unsubscribe handle */
  on(channel, fn) {
    let set = this._channels.get(channel);
    if (!set) this._channels.set(channel, (set = new Set()));
    set.add(fn);
    return () => set.delete(fn);
  }

  once(channel, fn) {
    const off = this.on(channel, (payload) => {
      off();
      fn(payload);
    });
    return off;
  }

  off(channel, fn) {
    this._channels.get(channel)?.delete(fn);
  }

  emit(channel, payload) {
    if (this._muted) return;
    const set = this._channels.get(channel);
    if (!set || set.size === 0) return;
    // Copy so handlers can unsubscribe during dispatch.
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[bus] handler failed on "${channel}"`, err);
      }
    }
  }

  clear() {
    this._channels.clear();
  }
}
