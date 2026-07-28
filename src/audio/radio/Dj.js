import { Patchlet } from './patchlet.js';
import { mtof, rand, pick, chance, clamp } from '../synth/rng.js';

/**
 * Rusty Rhodes, ATOM RADIO.
 *
 * Two delivery paths:
 *
 *   1. `speechSynthesis`, if the browser has it and has voices. Guarded on
 *      every access — it is missing in headless Chrome, empty on first call in
 *      Firefox, and silently no-ops on some Linux builds.
 *   2. A formant-filtered syllable train through the AM chain. It is not words,
 *      but it has a cadence, it comes out of the same broken speaker as the
 *      band, and with the subtitle on screen the brain does the rest.
 *
 * Either way `ui:subtitle` carries the actual line, so the writing does the
 * work regardless of whether the browser can talk.
 */

const STATION_NAME = 'ATOM RADIO';
const DJ_NAME = 'Rusty Rhodes';

const IDENTS = [
  `You're locked in to ${STATION_NAME}, one-oh-one point five on your dial, broadcasting from the top of the old Kettleman grain elevator.`,
  `This is ${STATION_NAME}. Still here. Still transmitting. Still the only voice in the valley that isn't a recording.`,
  `${DJ_NAME} with you till the generator quits — and she's been making a noise I don't much care for.`,
  `${STATION_NAME}, coming at you on a hundred and forty watts and a whole lot of optimism.`,
  `If you can hear me out there, you're not alone. That's the whole point of the exercise.`,
];

const SIGNOFFS = [
  `Keep your head down and your dosimeter closer.`,
  `Drink your water, boil it twice, and don't trust anybody wearing a clean coat.`,
  `Be good to each other out there. There's not many of us left to be good to.`,
  `That's the news. It's never good, but it is the news.`,
  `Stay out of the low ground after dark. You know why.`,
];

const FILLER = [
  `Somebody left a crate of tinned peaches at the transmitter door last week. Whoever you are — I owe you.`,
  `Reminder from the settlement council: the water chip rota is posted at the pump house, and no, you can't trade your way out of it.`,
  `Had a caller ask me what happened to the old traffic report. Friend, the roads are gone. That's the traffic report.`,
  `Weather in the valley: dust. Tomorrow's forecast: more dust, with a chance of dust.`,
  `A man came through here saying the war's over. I said, sure it is. It's been over for two hundred years. Nobody told the machines.`,
  `Somebody's been leaving flowers at the mile marker outside Fairhaven. I don't know who. I hope they keep doing it.`,
];

export class Dj {
  constructor(engine, ctx, out) {
    this.engine = engine;
    this.ctx = ctx;
    this.out = out;
    this.speaking = false;
    this._timer = null;
    this._utter = null;
    this._patch = null;
    this.useSpeech = this._speechAvailable();
    this._lastLines = [];
  }

  _speechAvailable() {
    try {
      return typeof window !== 'undefined'
        && !!window.speechSynthesis
        && typeof window.SpeechSynthesisUtterance === 'function';
    } catch {
      return false;
    }
  }

  _voice() {
    if (this._voiceCache !== undefined) return this._voiceCache;
    let v = null;
    try {
      const list = window.speechSynthesis.getVoices() || [];
      if (list.length) {
        v = list.find((x) => /en[-_]US/i.test(x.lang) && /david|mark|male|guy/i.test(x.name))
          || list.find((x) => /en[-_]US/i.test(x.lang))
          || list.find((x) => /^en/i.test(x.lang))
          || list[0];
        this._voiceCache = v;
      }
      // voices can arrive late; do not cache a miss
    } catch { /* ignore */ }
    return v;
  }

  // ------------------------------------------------------------------ scripts

  /** A full between-tracks break, as an array of lines. */
  buildSegment(nextTrack, lastTrack) {
    const lines = [];
    if (lastTrack) {
      lines.push(`${pick(['That was', 'You just heard', 'That there was'])} ${lastTrack.artist} with "${lastTrack.title}".`);
    }
    lines.push(pick(IDENTS));

    const news = this.buildNews();
    if (news.length) {
      lines.push(pick(['Now, the news.', 'Here\'s what came in over the wire.', 'News from out in the valley.']));
      for (const n of news) lines.push(n);
    } else {
      lines.push(pick(FILLER));
    }

    lines.push(pick(SIGNOFFS));
    if (nextTrack) {
      lines.push(`Here's ${nextTrack.artist}, "${nextTrack.title}", on ${STATION_NAME}.`);
    }
    return lines;
  }

  /**
   * In-world news generated from GameState. This is the part that made the
   * original memorable: the radio knows what you did.
   */
  buildNews() {
    const st = this.ctx && this.ctx.state;
    if (!st) return [];
    const out = [];
    const p = st.player || {};
    const stats = st.stats || {};

    const kills = stats.kills || 0;
    const discovered = st.discovered ? st.discovered.size : 0;
    const level = p.level || 1;
    const rads = p.rads || 0;

    const wanderer = ['the Vault dweller', 'that wanderer in the blue jumpsuit', 'the one out of the Vault', 'our mystery traveller'];

    // --- kills
    if (kills >= 40) {
      out.push(`Word from the trade road: whatever ${pick(wanderer)} is, the raider camps have started moving inland to get away from it. ${kills} confirmed. I stopped counting for them.`);
    } else if (kills >= 15) {
      out.push(`Reports keep coming in about ${pick(wanderer)}. Somewhere north of ${kills} raiders and worse have stopped being a problem. Make of that what you will.`);
    } else if (kills >= 4) {
      out.push(`Caravan out of the south says somebody cleared a raider nest on the ridge road. No name given. Just a description — blue suit, and in a hurry.`);
    }

    // --- exploration
    if (discovered >= 8) {
      out.push(`Somebody has been walking this whole valley end to end. ${discovered} places on the map that had nobody in them, and now somebody's been. That's how a place starts being a place again.`);
    } else if (discovered >= 3) {
      out.push(`Had a sighting out past the old highway — a lone figure, poking around ruins nobody's touched since the bombs. Curiosity like that either gets you killed or gets you remembered.`);
    }

    // --- factions
    if (st.factions && st.factions.forEach) {
      const notable = [];
      st.factions.forEach((value, key) => {
        if (Math.abs(value) >= 35) notable.push([key, value]);
      });
      if (notable.length) {
        const [faction, value] = notable[Math.floor(Math.random() * notable.length)];
        const label = ({
          brotherhood: 'the Brotherhood chapter out at the airfield',
          raiders: 'the raider crews',
          settlers: 'the settlements',
          enclave: 'those government men in the black armour',
          ghouls: 'the folks up in Ashcross',
        })[faction] || faction;
        out.push(value > 0
          ? `${label} have been saying kind things about a certain traveller. Kind things. From them. I'll let you sit with that.`
          : `Be advised: ${label} have put out word about a traveller in a blue jumpsuit, and it was not a compliment. Watch the crossroads.`);
      }
    }

    // --- condition
    if (rads > 400) {
      out.push(`Public service announcement, and this one's specific: if you've been drinking out of the crater ponds, stop. I don't care how thirsty you are. Rad-Away is cheaper than a funeral.`);
    }
    if (level >= 6 && chance(0.5)) {
      out.push(`They tell me our wanderer's getting hard to kill. Good. Stay that way.`);
    }

    // --- weather
    const weather = st.world && st.world.weather;
    if (weather === 'radstorm' || weather === 'storm') {
      out.push(`Storm warning. Get under something with a roof and stay there. The counter doesn't lie and neither do I.`);
    }

    // Do not repeat yourself two breaks running.
    const fresh = out.filter((l) => !this._lastLines.includes(l));
    const chosen = fresh.slice(0, 2);
    this._lastLines = chosen;
    return chosen;
  }

  // ----------------------------------------------------------------- delivery

  /**
   * @param {string} text
   * @param {(ok:boolean)=>void} onDone
   * @returns {number} estimated duration in seconds
   */
  speak(text, onDone) {
    this.cancel();
    this.speaking = true;

    const words = text.split(/\s+/).filter(Boolean).length;
    const estimate = clamp(words / 2.55 + 0.6, 1.2, 22);

    if (this.ctx && this.ctx.bus) {
      this.ctx.bus.emit('ui:subtitle', { text: `${DJ_NAME.toUpperCase()}: ${text}`, ms: Math.round(estimate * 1000) + 400 });
    }

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      this.speaking = false;
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      if (onDone) onDone(true);
    };

    let spoke = false;
    if (this.useSpeech) {
      try {
        const u = new window.SpeechSynthesisUtterance(text);
        const v = this._voice();
        if (v) u.voice = v;
        u.rate = 0.94;
        u.pitch = 0.78;
        u.volume = clamp(this.engine.getBusVolume('radio') * this.engine.getBusVolume('master') * 1.1, 0, 1);
        u.onend = done;
        u.onerror = done;
        this._utter = u;
        window.speechSynthesis.speak(u);
        spoke = true;
      } catch {
        spoke = false;
        this.useSpeech = false;
      }
    }

    if (!spoke) this._chatter(text, estimate);

    // Belt and braces: speechSynthesis silently drops utterances often enough
    // that we never rely on `onend` alone.
    this._timer = setTimeout(done, (estimate + (spoke ? 4 : 0.25)) * 1000);
    return estimate;
  }

  /** Vocoded radio chatter: syllables, cadence, no words. */
  _chatter(text, estimate) {
    if (!this.engine.ready) return;
    const p = new Patchlet(this.engine, this.out);
    this._patch = p;
    const ac = this.engine.ac;
    const t0 = ac.currentTime + 0.05;

    const words = text.split(/\s+/).filter(Boolean);
    const syllables = [];
    for (const w of words) {
      const groups = w.toLowerCase().replace(/[^a-z]/g, '').match(/[aeiouy]+/g);
      const n = Math.max(1, Math.min(4, groups ? groups.length : 1));
      for (let i = 0; i < n; i++) syllables.push({ last: i === n - 1, comma: /[,.;:!?]$/.test(w), end: /[.!?]$/.test(w) });
    }
    if (!syllables.length) return;

    const total = Math.min(estimate, 20);
    const per = total / syllables.length;
    const base = 108;
    let t = t0;
    let phrasePos = 0;

    const vowels = [[730, 1090, 2440], [530, 1840, 2480], [570, 840, 2410], [490, 1350, 1690], [300, 870, 2240]];

    for (let i = 0; i < syllables.length; i++) {
      const s = syllables[i];
      const dur = per * rand(0.55, 0.85);
      // sentence-level pitch contour: drift down, lift at commas
      phrasePos += 1;
      const decl = -phrasePos * 0.6;
      const f = base + decl + (s.end ? -14 : s.comma ? 8 : 0) + rand(-6, 6);

      const o = p.osc('sawtooth', Math.max(60, f), t, dur + 0.03);
      o.frequency.setValueAtTime(Math.max(60, f), t);
      o.frequency.linearRampToValueAtTime(Math.max(55, f + (s.end ? -12 : rand(-4, 6))), t + dur);

      const src = p.gain(1);
      o.connect(src);
      const br = p.noise('white', t, dur + 0.03);
      const brf = p.filter('bandpass', 2200, 1);
      const brg = p.gain(0.22);
      br.connect(brf); brf.connect(brg); brg.connect(src);

      const vw = vowels[Math.floor(Math.random() * vowels.length)];
      const sum = p.gain(1);
      vw.forEach((ff, k) => {
        const bf = p.filter('bandpass', ff * rand(0.94, 1.06), k === 0 ? 6 : 9);
        const g = p.gain([1, 0.6, 0.3][k]);
        src.connect(bf); bf.connect(g); g.connect(sum);
      });
      const direct = p.gain(0.12);
      src.connect(direct); direct.connect(sum);

      const g = p.gain(0.0001);
      p.env(g.gain, t, 0.12, 0.018, dur * 0.55, dur * 0.35);
      sum.connect(g); g.connect(this.out);

      t += per;
      if (s.end) { t += per * 1.6; phrasePos = 0; }
      else if (s.comma) { t += per * 0.8; phrasePos = Math.max(0, phrasePos - 3); }
    }
    p.finish();
  }

  cancel() {
    this.speaking = false;
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (this.useSpeech) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
    }
    this._utter = null;
    if (this._patch) { this._patch.kill(); this._patch = null; }
  }

  dispose() {
    this.cancel();
  }
}

export { STATION_NAME, DJ_NAME };

/** Bell for the top-of-the-hour ident — unrelated to the DJ, but his cue. */
export function stationChime(engine, out, when) {
  const p = new Patchlet(engine, out);
  const notes = [76, 72, 67];
  notes.forEach((n, i) => {
    const t = when + i * 0.34;
    const f = mtof(n);
    for (const [mult, amp, dec] of [[1, 1, 1.6], [2.02, 0.4, 1.1], [3.01, 0.2, 0.7]]) {
      const o = p.osc('sine', f * mult, t, dec + 0.1);
      const g = p.gain(0.0001);
      p.env(g.gain, t, 0.16 * amp, 0.003, dec);
      o.connect(g); g.connect(out);
    }
  });
  p.finish();
  return when + 1.6;
}
