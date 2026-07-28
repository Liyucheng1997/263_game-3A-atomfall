import { installStyles } from '../ui/styles.js';
import { WORD_BANK, JUNK, BRACKETS, DIFFICULTY } from './words.js';
import { applyEffects } from '../engine/Effects.js';
import { evalWhen } from '../engine/Conditions.js';
import { sfx } from '../ui/sfx.js';

/**
 * ROBCO TERMLINK.
 *
 * Faithful to the original in the details that matter to the feel:
 *
 *  · a two-column hex memory dump, 17 rows a side, 12 glyphs a row
 *  · candidate words of equal length hidden in the junk, all uppercase
 *  · four attempts, drawn as filled blocks, spent one per wrong guess
 *  · `x/y correct` likeness — positional matches, which is what makes the
 *    puzzle solvable rather than a lottery
 *  · matched bracket runs inside a single row that contain no letters:
 *    activating one either removes a dud or replenishes the allowance, and
 *    the last remaining one always replenishes
 *  · backing out before the fourth guess resets the allowance, exactly as it
 *    always has — the lockout is a punishment for stubbornness, not for
 *    curiosity
 *  · everything prints character by character with a key click
 *
 * Difficulty comes from the terminal, not the player; `skills.science` decides
 * whether you may attempt it at all, and a comfortable margin over the
 * requirement buys a pre-analysis pass that strips two duds off the top.
 */

const ROWS = 17;
const COLS = 12;
const PER_COL = ROWS * COLS;
/** Glyphs a second. A real TERMLINK printed at about this. */
const CPS = 190;

export class TerminalMinigame {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;
    installStyles();

    this.root = document.createElement('div');
    this.root.className = 'af-dlg-modal';
    this.root.innerHTML = `
      <div class="af-term-bg"></div>
      <div class="af-term-screen af-scan af-vig">
        <div class="af-term-inner">
          <div class="af-term-head"></div>
          <div class="af-term-stage"></div>
        </div>
      </div>`;
    document.body.appendChild(this.root);
    this.$head = this.root.querySelector('.af-term-head');
    this.$stage = this.root.querySelector('.af-term-stage');

    this.open = false;
    this.def = null;
    this.phase = 'idle';        // boot | hack | menu | entry | locked | denied
    this.cursor = 0;
    this._typeQueue = [];
    this._typeAccum = 0;
    this._tick = 0;
    this._onKey = (e) => this._key(e);
  }

  isOpen() { return this.open; }

  // ------------------------------------------------------------------ opening

  start(def, { solved = false } = {}) {
    if (this.open) return false;
    this.def = def;
    this.open = true;
    this.root.classList.add('open');
    window.addEventListener('keydown', this._onKey, true);

    const diff = DIFFICULTY[def.lock ?? 'none'] ?? DIFFICULTY.none;
    this.diff = diff;
    const science = this.ctx.state.player.skills.science ?? 0;

    this.$stage.innerHTML = '';
    this.$head.textContent = '';
    this._typeQueue = [];

    const banner = [
      'WELCOME TO ROBCO INDUSTRIES (TM) TERMLINK',
      '',
      def.title ?? 'UNREGISTERED TERMINAL',
      def.subtitle ?? '',
    ].filter((l) => l !== null).join('\n');

    if (this.ctx.state.hasFlag(`terminal.${def.id}.lockedOut`)) {
      this.phase = 'locked';
      this._typeText(this.$head, `${banner}\n`, () => this._renderLockout());
      return true;
    }
    if (def.lock && def.lock !== 'none' && science < diff.science) {
      this.phase = 'denied';
      this._typeText(this.$head, `${banner}\n`, () => this._renderDenied(diff, science));
      return true;
    }

    this.phase = 'boot';
    this._typeText(this.$head, `${banner}\n`, () => {
      // `solved` is the review hook: it shows the entry list without somebody
      // having to guess a password for the screenshot first.
      if (solved || !def.lock || def.lock === 'none') this._openMenu();
      else this._beginHack(diff, science);
    });
    this.ctx.bus.emit('terminal:opened', { id: def.id });
    sfx(this.ctx, 'boot');
    return true;
  }

  close(silent = false) {
    if (!this.open) return;
    // Backing out mid-hack restores the allowance. Canonical, and merciful.
    if (this.phase === 'hack' && this.game && this.game.attempts > 0) {
      this.game = null;
    }
    this.open = false;
    this.root.classList.remove('open');
    window.removeEventListener('keydown', this._onKey, true);
    this.phase = 'idle';
    this._typeQueue = [];
    const id = this.def?.id;
    this.def = null;
    if (!silent) this.ctx.bus.emit('terminal:closed', { id });
    this.module.onTerminalClosed?.(id);
  }

  // -------------------------------------------------------------------- hack

  _beginHack(diff, science) {
    const len = diff.len;
    const bank = WORD_BANK[len] ?? WORD_BANK[7];
    const pool = shuffle([...bank]).slice(0, Math.min(diff.words, bank.length));
    const password = pool[Math.floor(Math.random() * pool.length)];

    const grid = this._buildGrid(pool, len);
    this.game = {
      words: pool, password, len,
      attempts: 4, maxAttempts: 4,
      grid, log: [], solved: new Set(),
      overMargin: science - diff.science,
    };
    this.cursor = 0;
    this._renderHack();

    this._log(`>SET TERMINAL/INQUIRE`);
    this._log(`>${diff.label} SECURITY LEVEL`);
    this._log('>ENTER PASSWORD NOW');
    this._log('');

    // A comfortable margin over the requirement buys a pre-analysis pass.
    if (this.game.overMargin >= 25) {
      const duds = pool.filter((w) => w !== password);
      for (let i = 0; i < Math.min(2, duds.length); i++) {
        this._removeWord(duds[i], true);
      }
      this._log('>PRE-ANALYSIS COMPLETE');
      this._log('>2 CANDIDATES ELIMINATED');
      this._log('');
    }
    this.phase = 'hack';
    this._paint();
  }

  /**
   * Lay the words out in a flat buffer of 2*ROWS*COLS glyphs, keeping each word
   * inside a single row so it reads the way it does on a real dump.
   */
  _buildGrid(words, len) {
    const total = PER_COL * 2;
    const cells = new Array(total);
    for (let i = 0; i < total; i++) {
      cells[i] = { ch: JUNK[Math.floor(Math.random() * JUNK.length)], word: null, bracket: null, dead: false };
    }

    const rows = ROWS * 2;
    const rowStart = (r) => (r < ROWS ? r * COLS : PER_COL + (r - ROWS) * COLS);
    const free = shuffle([...Array(rows).keys()]);
    const placed = [];

    for (const w of words) {
      let done = false;
      for (let attempt = 0; attempt < 60 && !done; attempt++) {
        const r = free[(placed.length + attempt) % free.length];
        const maxOff = COLS - len;
        if (maxOff < 0) break;
        const off = Math.floor(Math.random() * (maxOff + 1));
        const start = rowStart(r) + off;
        let clear = true;
        for (let i = -1; i <= len; i++) {
          const c = cells[start + i];
          if (c && c.word !== null) { clear = false; break; }
        }
        if (!clear) continue;
        for (let i = 0; i < len; i++) { cells[start + i].ch = w[i]; cells[start + i].word = w; }
        placed.push(w);
        done = true;
      }
    }

    // Bracket runs: opener and closer on the same row, nothing but junk between.
    let bid = 0;
    for (let r = 0; r < rows && bid < 9; r++) {
      if (Math.random() < 0.55) continue;
      const base = rowStart(r);
      const runLen = 2 + Math.floor(Math.random() * 5);
      const off = Math.floor(Math.random() * (COLS - runLen));
      let clear = true;
      for (let i = 0; i < runLen; i++) {
        const c = cells[base + off + i];
        if (c.word !== null || c.bracket !== null) { clear = false; break; }
      }
      if (!clear) continue;
      const [openCh, closeCh] = BRACKETS[Math.floor(Math.random() * BRACKETS.length)];
      const id = `b${bid++}`;
      cells[base + off].ch = openCh;
      cells[base + off + runLen - 1].ch = closeCh;
      for (let i = 1; i < runLen - 1; i++) {
        let c = JUNK[Math.floor(Math.random() * JUNK.length)];
        while ('<>[](){}'.includes(c)) c = JUNK[Math.floor(Math.random() * JUNK.length)];
        cells[base + off + i].ch = c;
      }
      for (let i = 0; i < runLen; i++) cells[base + off + i].bracket = id;
    }
    return cells;
  }

  _renderHack() {
    const g = this.game;
    this.$stage.innerHTML = `
      <div class="af-term-attempts"></div>
      <div style="height:0.8em"></div>
      <div class="af-term-cols">
        <div class="af-term-col"><pre class="af-term-addr"></pre><pre class="af-term-dump" data-col="0"></pre></div>
        <div class="af-term-col"><pre class="af-term-addr"></pre><pre class="af-term-dump" data-col="1"></pre></div>
        <div class="af-term-log"></div>
      </div>`;
    this.$attempts = this.$stage.querySelector('.af-term-attempts');
    this.$addrs = this.$stage.querySelectorAll('.af-term-addr');
    this.$dumps = this.$stage.querySelectorAll('.af-term-dump');
    this.$log = this.$stage.querySelector('.af-term-log');

    const base = 0xf000 + Math.floor(Math.random() * 0x0800);
    for (let c = 0; c < 2; c++) {
      const lines = [];
      for (let r = 0; r < ROWS; r++) lines.push('0x' + (base + (c * ROWS + r) * COLS).toString(16).toUpperCase().padStart(4, '0'));
      this.$addrs[c].textContent = lines.join('\n');

      const frag = document.createDocumentFragment();
      for (let r = 0; r < ROWS; r++) {
        for (let i = 0; i < COLS; i++) {
          const idx = c * PER_COL + r * COLS + i;
          const s = document.createElement('span');
          s.dataset.i = String(idx);
          s.textContent = g.grid[idx].ch;
          frag.appendChild(s);
        }
        if (r < ROWS - 1) frag.appendChild(document.createTextNode('\n'));
      }
      this.$dumps[c].appendChild(frag);
      this.$dumps[c].addEventListener('mousemove', (e) => {
        const i = e.target?.dataset?.i;
        if (i != null && Number(i) !== this.cursor) { this.cursor = Number(i); this._paint(); }
      });
      this.$dumps[c].addEventListener('click', (e) => {
        const i = e.target?.dataset?.i;
        if (i != null) { this.cursor = Number(i); this._activate(); }
      });
    }
    this._paint();
  }

  /** Everything the cursor currently covers: a word, a bracket run, or one glyph. */
  _selection() {
    const g = this.game;
    const cell = g.grid[this.cursor];
    if (!cell) return { kind: 'char', from: this.cursor, to: this.cursor, text: '' };
    if (cell.word && !cell.dead) {
      let a = this.cursor, b = this.cursor;
      while (a > 0 && g.grid[a - 1].word === cell.word && !g.grid[a - 1].dead) a--;
      while (b < g.grid.length - 1 && g.grid[b + 1].word === cell.word && !g.grid[b + 1].dead) b++;
      return { kind: 'word', from: a, to: b, text: cell.word };
    }
    if (cell.bracket && !cell.dead) {
      let a = this.cursor, b = this.cursor;
      while (a > 0 && g.grid[a - 1].bracket === cell.bracket) a--;
      while (b < g.grid.length - 1 && g.grid[b + 1].bracket === cell.bracket) b++;
      // Only counts from the opening glyph, same as the original.
      if (this.cursor !== a) return { kind: 'char', from: this.cursor, to: this.cursor, text: cell.ch };
      let text = '';
      for (let i = a; i <= b; i++) text += g.grid[i].ch;
      return { kind: 'bracket', from: a, to: b, text, id: cell.bracket };
    }
    return { kind: 'char', from: this.cursor, to: this.cursor, text: cell.ch };
  }

  _paint() {
    if (this.phase !== 'hack' || !this.game) return;
    const g = this.game;
    const sel = this._selection();
    for (let c = 0; c < 2; c++) {
      const spans = this.$dumps[c].children;
      for (let i = 0; i < spans.length; i++) {
        const idx = c * PER_COL + i;
        const s = spans[i];
        s.textContent = g.grid[idx].ch;
        const hot = idx >= sel.from && idx <= sel.to;
        if (s.className !== (hot ? 'hot' : g.grid[idx].dead ? 'used' : '')) {
          s.className = hot ? 'hot' : g.grid[idx].dead ? 'used' : '';
        }
      }
    }
    const blocks = '█'.repeat(g.attempts) + '░'.repeat(g.maxAttempts - g.attempts);
    this.$attempts.textContent = `ATTEMPTS REMAINING: ${blocks}`;
    this._renderLog(sel);
  }

  _log(line, bad = false) {
    this.game?.log.push({ line, bad });
    if (this.game && this.game.log.length > 15) this.game.log.shift();
  }

  _renderLog(sel) {
    if (!this.$log) return;
    this.$log.innerHTML = '';
    for (const l of this.game.log) {
      const d = document.createElement('div');
      if (l.bad) d.className = 'bad';
      d.textContent = l.line;
      this.$log.appendChild(d);
    }
    const d = document.createElement('div');
    d.textContent = `>${sel.text}`;
    const caret = document.createElement('span');
    caret.className = 'af-caret';
    caret.textContent = '█';
    d.appendChild(caret);
    this.$log.appendChild(d);
  }

  _activate() {
    if (this.phase !== 'hack') return;
    const g = this.game;
    const sel = this._selection();
    sfx(this.ctx, 'key');

    if (sel.kind === 'bracket') {
      for (let i = sel.from; i <= sel.to; i++) { g.grid[i].bracket = null; g.grid[i].ch = '.'; g.grid[i].dead = true; }
      const remaining = g.words.filter((w) => !g.solved.has(w) && w !== g.password);
      const replenish = remaining.length === 0 || Math.random() < 0.2;
      this._log(`>${sel.text}`);
      if (replenish) {
        g.attempts = g.maxAttempts;
        this._log('>Allowance');
        this._log('>replenished.');
      } else {
        const victim = remaining[Math.floor(Math.random() * remaining.length)];
        this._removeWord(victim);
        this._log('>Dud removed.');
      }
      this._log('');
      this._paint();
      return;
    }
    if (sel.kind !== 'word') return;

    const guess = sel.text;
    this._log(`>${guess}`);
    if (guess === g.password) {
      this._log('>Exact match!');
      this._log('>Please wait');
      this._log('>while system');
      this._log('>is accessed.');
      this._paint();
      this.ctx.state.stats.terminalsHacked += 1;
      this.ctx.state.setFlag(`terminal.${this.def.id}.hacked`);
      this.ctx.state.awardXp(this.diff.xp, `hacked ${this.def.title ?? this.def.id}`);
      sfx(this.ctx, 'unlock');
      this.ctx.bus.emit('terminal:hacked', { id: this.def.id, difficulty: this.def.lock });
      setTimeout(() => { if (this.open) this._openMenu(); }, 950);
      return;
    }

    let like = 0;
    for (let i = 0; i < guess.length; i++) if (guess[i] === g.password[i]) like++;
    g.attempts -= 1;
    this._log('>Entry denied', true);
    this._log(`>Likeness=${like}`);
    this._log('');
    g.solved.add(guess);
    sfx(this.ctx, 'deny');

    if (g.attempts <= 0) {
      this.phase = 'locked';
      this.ctx.state.setFlag(`terminal.${this.def.id}.lockedOut`);
      this.ctx.bus.emit('terminal:lockout', { id: this.def.id });
      this._renderLockout();
      return;
    }
    this._paint();
  }

  _removeWord(word, silent = false) {
    const g = this.game;
    for (const cell of g.grid) {
      if (cell.word === word) { cell.word = null; cell.ch = '.'; cell.dead = true; }
    }
    g.solved.add(word);
    if (!silent) this._paint();
  }

  _renderLockout() {
    this.$stage.innerHTML = `<pre class="af-term-lock">
!!! TERMINAL LOCKED !!!

PLEASE CONTACT AN ADMINISTRATOR

    ROBCO INDUSTRIES (TM)
    UNAUTHORISED ACCESS ATTEMPT LOGGED

[ESC] STEP AWAY</pre>`;
    sfx(this.ctx, 'lockout');
  }

  _renderDenied(diff, science) {
    this.$stage.innerHTML = `<pre class="af-term-lock">
ACCESS DENIED

SECURITY LEVEL: ${diff.label}
REQUIRED SCIENCE: ${diff.science}
YOUR SCIENCE:    ${science}

[ESC] STEP AWAY</pre>`;
  }

  // -------------------------------------------------------------------- menu

  _visibleEntries() {
    const scope = {
      state: this.ctx.state, ctx: this.ctx, quests: this.module.questEngine,
      npc: null, memory: null, module: this.module,
    };
    return (this.def.entries ?? []).filter((e) => !e.when || evalWhen(e.when, scope));
  }

  _openMenu() {
    this.phase = 'menu';
    this.menuIndex = 0;
    this._paintMenu();
  }

  _paintMenu() {
    const entries = this._visibleEntries();
    this.$stage.innerHTML = '';
    const head = document.createElement('div');
    head.textContent = `\n${this.def.banner ?? 'WELCOME, OPERATOR'}\n`;
    head.style.whiteSpace = 'pre-wrap';
    this.$stage.appendChild(head);

    const ul = document.createElement('ul');
    ul.className = 'af-term-menu';
    entries.forEach((e, i) => {
      const li = document.createElement('li');
      const read = this.ctx.state.hasFlag(`terminal.${this.def.id}.read.${e.id}`);
      li.className = `${i === this.menuIndex ? 'sel' : ''}${read ? ' done' : ''}`;
      li.textContent = `> ${e.title}${e.action ? '   [EXECUTE]' : ''}`;
      li.addEventListener('mouseenter', () => {
        if (this.menuIndex === i) return;   // rebuilding under the cursor re-fires
        this.menuIndex = i;
        this._paintMenu();
      });
      li.addEventListener('click', () => this._openEntry(i));
      ul.appendChild(li);
    });
    const li = document.createElement('li');
    li.className = entries.length === this.menuIndex ? 'sel' : '';
    li.textContent = '> LOG OFF';
    li.addEventListener('click', () => this.close());
    ul.appendChild(li);
    this.$stage.appendChild(ul);

    const hint = document.createElement('div');
    hint.style.cssText = 'margin-top:1.4em;opacity:0.45;letter-spacing:0.18em';
    hint.textContent = '↑↓ SELECT   ENTER OPEN   ESC LOG OFF';
    this.$stage.appendChild(hint);
  }

  _openEntry(i) {
    const entries = this._visibleEntries();
    if (i >= entries.length) { this.close(); return; }
    const e = entries[i];
    this.phase = 'entry';
    this.entry = e;

    const scope = {
      state: this.ctx.state, ctx: this.ctx, quests: this.module.questEngine,
      npc: null, memory: null, module: this.module,
    };
    const firstRead = !this.ctx.state.hasFlag(`terminal.${this.def.id}.read.${e.id}`);
    this.ctx.state.setFlag(`terminal.${this.def.id}.read.${e.id}`);

    this.$stage.innerHTML = '<pre class="af-term-body"></pre><div class="af-term-foot" style="margin-top:1.2em;opacity:0.45;letter-spacing:0.18em">[ESC] BACK</div>';
    const body = this.$stage.querySelector('.af-term-body');
    const text = typeof e.body === 'function' ? e.body(this.ctx, scope) : e.body;
    this._typeText(body, String(text ?? ''), () => {});

    if (firstRead) {
      if (e.effects) applyEffects(e.effects, scope);
      if (e.xp) this.ctx.state.awardXp(e.xp, e.title);
      if (e.note) this.module.deliverNote?.(e.note);
      if (e.holotape) this.module.deliverHolotape?.(e.holotape);
      this.ctx.bus.emit('terminal:entry', { terminal: this.def.id, entry: e.id });
    }
  }

  // ------------------------------------------------------------------- input

  _key(e) {
    if (!this.open) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    // Escape always means "get me out", even mid-print. Anything else during a
    // print means "stop showing off and give me the text".
    if (e.key === 'Escape') {
      stop();
      this._typeQueue = [];
      if (this.phase === 'entry') { this._openMenu(); return; }
      this.close();
      return;
    }
    if (this._typeQueue.length) {
      stop();
      this._flushType();
      return;
    }
    if (this.phase === 'hack') {
      stop();
      const total = this.game.grid.length;
      if (e.key === 'ArrowRight' || e.key === 'd') this.cursor = (this.cursor + 1) % total;
      else if (e.key === 'ArrowLeft' || e.key === 'a') this.cursor = (this.cursor - 1 + total) % total;
      else if (e.key === 'ArrowDown' || e.key === 's') this.cursor = (this.cursor + COLS) % total;
      else if (e.key === 'ArrowUp' || e.key === 'w') this.cursor = (this.cursor - COLS + total) % total;
      else if (e.key === 'Enter' || e.key === ' ') { this._activate(); return; }
      else return;
      sfx(this.ctx, 'key', { volume: 0.25 });
      this._paint();
      return;
    }
    if (this.phase === 'menu') {
      stop();
      const n = this._visibleEntries().length + 1;
      if (e.key === 'ArrowDown' || e.key === 's') { this.menuIndex = (this.menuIndex + 1) % n; this._paintMenu(); }
      else if (e.key === 'ArrowUp' || e.key === 'w') { this.menuIndex = (this.menuIndex - 1 + n) % n; this._paintMenu(); }
      else if (e.key === 'Enter' || e.key === ' ') this._openEntry(this.menuIndex);
      else if (e.key >= '1' && e.key <= '9') this._openEntry(Number(e.key) - 1);
      sfx(this.ctx, 'key', { volume: 0.25 });
    }
  }

  // -------------------------------------------------------------- typewriter

  _typeText(el, text, done) {
    el.textContent = '';
    this._typeQueue.push({ el, text, i: 0, done, t0: 0 });
  }

  _flushType() {
    for (const t of this._typeQueue) { t.el.textContent = t.text; t.done?.(); }
    this._typeQueue = [];
  }

  /**
   * The print runs on the wall clock, not on `rawDt`.
   *
   * The engine clamps `rawDt` to 100ms to survive alt-tab, which means on a
   * machine rendering at five frames a second a dt-driven typewriter prints at
   * a fifth of its nominal speed — the text would still be crawling across the
   * screen a full second after a screenshot was taken. Wall clock keeps the
   * cadence honest no matter what the renderer is doing.
   */
  update() {
    if (!this.open || !this._typeQueue.length) return;
    const job = this._typeQueue[0];
    const now = performance.now();
    if (!job.t0) job.t0 = now;

    const target = Math.min(job.text.length, Math.floor(((now - job.t0) / 1000) * CPS));
    if (target > job.i) {
      const steps = target - job.i;
      job.i = target;
      this._tick += steps;
      if (this._tick % 3 < steps) sfx(this.ctx, 'key', { volume: 0.22 });
      job.el.textContent = job.text.slice(0, job.i);
    }
    if (job.i >= job.text.length) {
      this._typeQueue.shift();
      job.done?.();
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey, true);
    this.root.remove();
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
