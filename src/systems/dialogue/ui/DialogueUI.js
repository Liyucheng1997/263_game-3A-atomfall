import { installStyles } from './styles.js';
import { sfx } from './sfx.js';

/**
 * The conversation layer.
 *
 * Deliberately not a component framework: one DOM tree built once, mutated in
 * place. The NPC's line prints with a typing cadence (any key skips to the
 * end), the numbered choices sit under a rule in phosphor green, and the
 * requirement on a gated line is always visible — `[Speech 45]` greyed out with
 * your actual number beside it, because being told what you can't do is more
 * interesting than not being told a line existed.
 */

const TAG_ORDER = ['Lie', 'Truth', 'Barter', 'Intimidate', 'Threaten', 'Kind', 'Query', 'Bribe'];
/** Glyphs a second for the subtitle print. Fast enough to read past, slow
 *  enough that the line arrives rather than appears. */
const TYPE_CPS = 82;

export class DialogueUI {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;
    installStyles();

    this.root = document.createElement('div');
    this.root.className = 'af-dlg-layer af-vig af-scan';
    this.root.innerHTML = `
      <div class="af-dlg-fade"></div>
      <div class="af-dlg-panel">
        <div class="af-dlg-speaker"><span class="name"></span><span class="af-dlg-emotion"></span></div>
        <div class="af-dlg-title"></div>
        <div class="af-dlg-line"></div>
        <div class="af-dlg-feedback"></div>
        <div class="af-dlg-rule"></div>
        <ul class="af-dlg-choices"></ul>
        <div class="af-dlg-hint"></div>
      </div>`;
    document.body.appendChild(this.root);

    this.$name = this.root.querySelector('.af-dlg-speaker .name');
    this.$emotion = this.root.querySelector('.af-dlg-emotion');
    this.$title = this.root.querySelector('.af-dlg-title');
    this.$line = this.root.querySelector('.af-dlg-line');
    this.$feedback = this.root.querySelector('.af-dlg-feedback');
    this.$choices = this.root.querySelector('.af-dlg-choices');
    this.$hint = this.root.querySelector('.af-dlg-hint');

    this.bark = document.createElement('div');
    this.bark.className = 'af-bark';
    document.body.appendChild(this.bark);

    this.prompt = document.createElement('div');
    this.prompt.className = 'af-prompt';
    document.body.appendChild(this.prompt);

    this.open = false;
    this.selected = 0;
    this.view = null;
    this._full = '';
    this._shown = 0;
    this._typeT0 = 0;
    this._tick = 0;
    this._feedbackTtl = 0;

    this._onKey = (e) => this._key(e);
  }

  // ------------------------------------------------------------------ display

  show(view) {
    this.open = true;
    this.root.classList.add('open');
    window.addEventListener('keydown', this._onKey, true);
    this.render(view);
  }

  hide() {
    this.open = false;
    this.root.classList.remove('open');
    window.removeEventListener('keydown', this._onKey, true);
    this.view = null;
  }

  render(view) {
    this.view = view;
    if (!view || view.ended) return;

    this.$name.textContent = view.speaker ?? '';
    this.$title.textContent = view.subtitle ?? '';
    this.$emotion.textContent = view.emotion && view.emotion !== 'neutral' ? `— ${view.emotion}` : '';

    const text = String(view.text ?? '');
    if (text !== this._full) {
      this._full = text;
      this._shown = 0;
      this._typeT0 = 0;
    }
    this.$line.textContent = this._full.slice(0, this._shown);

    if (view.feedback) {
      const f = view.feedback;
      this.$feedback.className = `af-dlg-feedback ${f.pass ? 'ok' : 'bad'}`;
      this.$feedback.textContent = f.pass
        ? `[SUCCESS]  ${f.label} ${f.dc}`
        : `[FAILED]  ${f.label} ${f.dc}`;
      this._feedbackTtl = 4.0;
    } else if (this._feedbackTtl <= 0) {
      this.$feedback.textContent = '';
    }

    this.selected = Math.min(this.selected, Math.max(0, (view.choices?.length ?? 1) - 1));
    const firstOpen = (view.choices ?? []).findIndex((c) => !c.locked);
    if (view.choices?.[this.selected]?.locked && firstOpen >= 0) this.selected = firstOpen;

    this.$choices.innerHTML = '';
    (view.choices ?? []).forEach((c, i) => {
      const li = document.createElement('li');
      li.className = `af-dlg-choice${c.locked ? ' locked' : ''}${i === this.selected ? ' sel' : ''}`;
      li.dataset.index = String(i);

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = `${i + 1}.`;
      li.appendChild(num);

      const body = document.createElement('span');
      body.className = 'body';

      if (c.check) {
        const chk = document.createElement('span');
        const hard = c.check.mode === 'gate' || c.check.chance < 0.4;
        chk.className = `af-dlg-check${hard ? ' hard' : ''}`;
        chk.textContent = `[${c.check.label} ${c.check.dc}]`;
        body.appendChild(chk);
        if (!c.locked && c.check.mode === 'roll') {
          const odds = document.createElement('span');
          odds.className = 'af-dlg-odds';
          odds.textContent = ` ${Math.round(c.check.chance * 100)}%`;
          body.appendChild(odds);
        }
        if (c.locked) {
          const have = document.createElement('span');
          have.className = 'af-dlg-odds';
          have.textContent = ` you: ${c.check.value}`;
          body.appendChild(have);
        }
        body.appendChild(document.createTextNode(' '));
      }
      // `[Barter 45] [Barter] ...` reads as a stutter — the check already
      // says which skill is in play, so drop a tag that only repeats it.
      const tagDupesCheck = c.tag && c.check && c.tag.toLowerCase() === c.check.label.toLowerCase();
      if (c.tag && !tagDupesCheck) {
        const t = document.createElement('span');
        t.className = 'af-dlg-tag';
        t.textContent = `[${c.tag}]`;
        body.appendChild(t);
        body.appendChild(document.createTextNode(' '));
      }
      body.appendChild(document.createTextNode(c.text ?? ''));
      li.appendChild(body);

      if (c.locked) {
        li.title = `Requires ${c.check.label} ${c.check.dc} — you have ${c.check.value}.`;
      }
      li.addEventListener('mouseenter', () => { this.selected = i; this._paintSelection(); });
      li.addEventListener('click', () => this._activate(i));
      this.$choices.appendChild(li);
    });

    this.$hint.innerHTML = view.canContinue
      ? 'ENTER / CLICK — CONTINUE &nbsp;·&nbsp; ESC — LEAVE <span class="af-caret">_</span>'
      : '1-9 SELECT &nbsp;·&nbsp; ↑↓ MOVE &nbsp;·&nbsp; ENTER CONFIRM &nbsp;·&nbsp; ESC LEAVE <span class="af-caret">_</span>';

    if (view.canContinue) {
      this.$choices.onclick = null;
      this.root.onclick = (e) => { if (e.target.closest('.af-dlg-choice')) return; this._continue(); };
    } else {
      this.root.onclick = null;
    }
  }

  _paintSelection() {
    const items = this.$choices.querySelectorAll('.af-dlg-choice');
    items.forEach((el, i) => el.classList.toggle('sel', i === this.selected));
  }

  // ------------------------------------------------------------------- input

  _key(e) {
    if (!this.open) return;
    const k = e.key;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };

    if (k === 'Escape') { stop(); this.module.close(); return; }

    if (this._shown < this._full.length) {
      // First keypress finishes the line rather than acting on it.
      this._shown = this._full.length;
      this.$line.textContent = this._full;
      stop();
      return;
    }

    const choices = this.view?.choices ?? [];
    if (choices.length === 0) {
      if (k === 'Enter' || k === ' ' || k === 'e' || k === 'E') { stop(); this._continue(); }
      return;
    }
    if (k === 'ArrowDown' || k === 's' || k === 'S') { stop(); this._move(1); return; }
    if (k === 'ArrowUp' || k === 'w' || k === 'W') { stop(); this._move(-1); return; }
    if (k === 'Enter' || k === ' ') { stop(); this._activate(this.selected); return; }
    if (k >= '1' && k <= '9') {
      const i = Number(k) - 1;
      if (i < choices.length) { stop(); this._activate(i); }
    }
  }

  _move(dir) {
    const choices = this.view?.choices ?? [];
    if (!choices.length) return;
    let i = this.selected;
    for (let n = 0; n < choices.length; n++) {
      i = (i + dir + choices.length) % choices.length;
      if (!choices[i].locked) break;
    }
    this.selected = i;
    this._paintSelection();
    sfx(this.ctx, 'move', { volume: 0.55 });
  }

  _activate(i) {
    const c = this.view?.choices?.[i];
    if (!c) return;
    if (c.locked) { sfx(this.ctx, 'deny'); return; }
    this.selected = i;
    sfx(this.ctx, 'select');
    this.module.choose(i);
  }

  _continue() { this.module.continueLine(); }

  // ------------------------------------------------------------------- frame

  /**
   * Wall clock, not `rawDt`: the engine clamps dt to 100ms, so on a slow
   * renderer a dt-driven print silently runs at a fraction of its nominal
   * speed and the line is still crawling long after the player has read it.
   */
  update(rawDt) {
    if (this._feedbackTtl > 0) {
      this._feedbackTtl -= rawDt;
      if (this._feedbackTtl <= 0) this.$feedback.textContent = '';
    }
    if (!this.open) return;
    if (this._shown < this._full.length) {
      const now = performance.now();
      if (!this._typeT0) this._typeT0 = now;
      const target = Math.min(this._full.length, Math.floor(((now - this._typeT0) / 1000) * TYPE_CPS));
      if (target > this._shown) {
        const steps = target - this._shown;
        this._shown = target;
        this._tick += steps;
        if (this._tick % 4 < steps) sfx(this.ctx, 'type', { volume: 0.14 });
        this.$line.textContent = this._full.slice(0, this._shown);
      }
    }
  }

  // ------------------------------------------------------------- bark/prompt

  setBark(b) {
    if (!b) {
      if (this._barkText != null) { this.bark.classList.remove('on'); this._barkText = null; }
      return;
    }
    if (this._barkText === b.text) return;      // don't rebuild every frame
    this._barkText = b.text;
    this.bark.innerHTML = '';
    const who = document.createElement('b');
    who.textContent = `${b.speaker}: `;
    this.bark.appendChild(who);
    this.bark.appendChild(document.createTextNode(b.text));
    this.bark.classList.add('on');
  }

  setPrompt(text, key) {
    if (!text) { this.prompt.classList.remove('on'); return; }
    this.prompt.innerHTML = '';
    const em = document.createElement('em');
    em.textContent = key ?? 'E';
    this.prompt.appendChild(em);
    this.prompt.appendChild(document.createTextNode(text));
    this.prompt.classList.add('on');
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey, true);
    this.root.remove();
    this.bark.remove();
    this.prompt.remove();
  }
}

export { TAG_ORDER };
