import { el, svg, Text } from './dom.js';

/**
 * Interaction prompt — `[E]  SEARCH FOOTLOCKER`, centred just under the
 * crosshair, with a drawn glyph telling you what kind of thing you are looking
 * at before you read the words.
 */

const ICON_PATHS = {
  container: ['M3 8 h18 v12 h-18 z', 'M3 8 l2 -4 h14 l2 4', 'M10 12 h4 v3 h-4 z'],
  door:      ['M6 3 h12 v18 h-12 z', 'M14.6 12.4 a0.9 0.9 0 1 0 0.01 0'],
  npc:       ['M12 4 a3.4 3.4 0 1 0 0.01 0', 'M5 21 c0 -4.4 3.1 -7 7 -7 s7 2.6 7 7'],
  corpse:    ['M3 17 h18', 'M5 17 c1 -4 4 -6 7 -6 s6 2 7 6', 'M8.5 8.5 l3 3 M11.5 8.5 l-3 3'],
  terminal:  ['M3 4 h18 v13 h-18 z', 'M8 21 h8', 'M12 17 v4', 'M6 8 h5 M6 11 h8'],
  loot:      ['M4 9 h16 v11 h-16 z', 'M4 9 l8 -5 8 5', 'M12 13 v3'],
  generic:   ['M12 3 l8 4.5 v9 l-8 4.5 -8 -4.5 v-9 z'],
};

const KEYWORDS = [
  [/footlocker|locker|crate|box|chest|safe|cabinet|container|desk|toolbox/i, 'container'],
  [/door|hatch|gate|elevator|ladder/i, 'door'],
  [/talk|speak|greet|npc|trade|barter/i, 'npc'],
  [/corpse|body|remains|loot .*body|dead/i, 'corpse'],
  [/terminal|computer|console|keypad|hack/i, 'terminal'],
  [/take|pick ?up|collect|grab|search/i, 'loot'],
];

export class Prompt {
  constructor(parent) {
    this.node = el('div', 'atf-prompt', parent);
    this.svg = svg('svg', { viewBox: '0 0 24 24' }, this.node);
    this.key = new Text(el('div', 'key', this.node, 'E'));
    this.text = new Text(el('div', 'txt', this.node, ''));
    this._icon = null;
    this._on = false;
  }

  set(text, key = 'E', icon = null) {
    if (!text) { this.clear(); return; }
    this.text.set(String(text).toUpperCase());
    this.key.set(String(key).toUpperCase());
    this._setIcon(icon ?? this._infer(text));
    if (!this._on) { this._on = true; this.node.classList.add('on'); }
  }

  clear() {
    if (!this._on) return;
    this._on = false;
    this.node.classList.remove('on');
  }

  _infer(text) {
    for (const [re, kind] of KEYWORDS) if (re.test(text)) return kind;
    return 'generic';
  }

  _setIcon(kind) {
    if (kind === this._icon) return;
    this._icon = kind;
    this.svg.textContent = '';
    for (const d of ICON_PATHS[kind] ?? ICON_PATHS.generic) {
      svg('path', { d, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, this.svg);
    }
  }
}
