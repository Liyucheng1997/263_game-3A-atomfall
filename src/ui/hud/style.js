/**
 * ATOMFALL HUD — the entire visual language, in one sheet.
 *
 * The HUD is not a UI panel floating in front of the player. It is the glow of
 * the Pip-Boy's cathode-ray tube bounced off the inside of the player's visor:
 * one phosphor colour, scanlines, bloom halo, chromatic fringe, and a faint
 * outward curve toward the screen corners as if projected onto curved glass.
 *
 * TYPE SCALE  (multiples of --u, never anything else)
 *   --t1  1.30u   micro captions        HP / AP / RAD / WG / CND labels
 *   --t2  1.62u   labels                weapon name, compass numerals
 *   --t3  2.00u   body                  notifications, subtitles, prompts
 *   --t4  2.90u   readouts              health number, ammo magazine
 *   --t5  4.60u   headings              stealth state, discovery banner
 *   --t6  7.20u   full-screen titles    YOU DIED, LEVEL UP
 *
 * SPACING       everything is n * --u. There is no other spacing value.
 *   --edge 3u    screen margin, identical on all four sides
 *   --gap  1u    intra-cluster gap
 *   --pad  1.5u  panel padding
 *
 * --u, --sw (segment width) and --sgap are written as whole pixels from JS on
 * every resize, so segmented bars and tick marks land on device pixels instead
 * of being smeared across two of them by sub-pixel flex layout.
 */


/* ---- one-shot keyframes, emitted as identical -a / -b twins -----------
   `replay()` restarts an animation by toggling .atf-alt, which changes
   animation-name. That is the only restart mechanism that costs no forced
   layout and no forced style flush. Bodies are written once here. */
const ONESHOT = {
  'atf-xpflash': `0% { background: var(--phos-hot); box-shadow: 0 0 10px rgba(var(--phos-rgb), 1); }
  100% { background: var(--phos-ghost); box-shadow: none; }`,
  'atf-hit': `0% { opacity: 0; transform: scale(0.5); }
  14% { opacity: 1; transform: scale(1.14); }
  100% { opacity: 0; transform: scale(1.55); }`,
  'atf-killtag': `0% { opacity: 0; transform: translate(-50%, 6px); }
  12% { opacity: 1; transform: translate(-50%, 0); }
  70% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -8px); }`,
  'atf-shake': `0%,100% { transform: translate(-50%, 0); }
  20% { transform: translate(calc(-50% - 3px), 1px); }
  40% { transform: translate(calc(-50% + 3px), -1px); }
  60% { transform: translate(calc(-50% - 2px), 1px); }
  80% { transform: translate(calc(-50% + 2px), 0); }`,
  'atf-arc': `0% { opacity: 0; }
  10% { opacity: 1; }
  100% { opacity: 0; }`,
  'atf-cripalert': `0% { opacity: 0; letter-spacing: 0.7em; }
  10% { opacity: 1; letter-spacing: 0.3em; }
  74% { opacity: 1; }
  75% { opacity: 0.2; }
  80% { opacity: 1; }
  100% { opacity: 0; }`,
  'atf-banner': `0% { opacity: 0; transform: translate(-50%, 8px); }
  9% { opacity: 1; transform: translate(-50%, 0); }
  76% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -10px); }`,
  'atf-lvl': `0% { opacity: 0; transform: translate(-50%, 14px) scale(0.9); }
  10% { opacity: 1; transform: translate(-50%, 0) scale(1); }
  70% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -10px) scale(1.03); }`,
};
const ONESHOT_CSS = Object.entries(ONESHOT)
  .map(([n, body]) => `@keyframes ${n}-a {${body}}\n@keyframes ${n}-b {${body}}`)
  .join('\n');

const CSS = `
.atf-hud {
  /* ---- geometry -------------------------------------------------------- */
  --u: 8px;
  --sw: 6px;
  --sgap: 2px;
  --scan: 3px;
  --cw: 528px;
  --blade: 14px;
  --edge: calc(var(--u) * 3);
  --gap: var(--u);
  --pad: calc(var(--u) * 1.5);

  --t1: calc(var(--u) * 1.3);
  --t2: calc(var(--u) * 1.62);
  --t3: calc(var(--u) * 2);
  --t4: calc(var(--u) * 2.9);
  --t5: calc(var(--u) * 4.6);
  --t6: calc(var(--u) * 7.2);

  /* ---- colour ---------------------------------------------------------- */
  --phos-rgb: 65, 255, 126;
  --phos: rgb(var(--phos-rgb));
  --phos-hot: #dcffe9;
  --phos-mid: rgba(var(--phos-rgb), 0.62);
  --phos-low: rgba(var(--phos-rgb), 0.26);
  --phos-ghost: rgba(var(--phos-rgb), 0.10);
  --amber-rgb: 255, 176, 58;
  --amber: rgb(var(--amber-rgb));
  --ruby-rgb: 255, 74, 68;
  --ruby: rgb(var(--ruby-rgb));
  --bone: #d9d2be;
  --plate: rgba(4, 10, 7, 0.42);
  --plate-hard: rgba(3, 8, 6, 0.82);

  --f-cond: "Bahnschrift", "DIN Alternate", "Roboto Condensed", "Oswald",
            "Arial Narrow", "Franklin Gothic Medium", "Haettenschweiler", sans-serif;
  --f-mono: "Consolas", "Andale Mono", "Lucida Console", "DejaVu Sans Mono",
            ui-monospace, monospace;

  position: fixed;
  inset: 0;
  z-index: 500;
  pointer-events: none;
  overflow: hidden;
  color: var(--phos);
  font-family: var(--f-cond);
  font-variation-settings: "wght" 500, "wdth" 82;
  font-size: var(--t2);
  letter-spacing: 0.11em;
  line-height: 1.15;
  text-transform: uppercase;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  text-shadow:
    0.5px 0 rgba(255, 40, 90, 0.30),
    -0.5px 0 rgba(40, 190, 255, 0.26),
    0 0 4px rgba(var(--phos-rgb), 0.55),
    0 0 13px rgba(var(--phos-rgb), 0.22);
  perspective: 1500px;
  perspective-origin: 50% 50%;
  contain: layout style;
  opacity: 1;
  transition: opacity 300ms ease;
}
.atf-hud * { box-sizing: border-box; }
.atf-hud.is-hidden { opacity: 0; }
/* Death and full-screen modals mute the readouts so the panel is the only
   thing on screen — nothing overlaps the moment you lose. */
.atf-hud.is-dying .atf-corner, .atf-hud.is-dying .atf-bc,
.atf-hud.is-dying .atf-centre, .atf-hud.is-dying .atf-cracks,
.atf-hud.is-modal .atf-centre, .atf-hud.is-modal .atf-corner,
.atf-hud.is-modal .atf-bc {
  opacity: 0; transition: opacity 700ms ease; pointer-events: none;
}
.atf-hud.is-modal .atf-corner, .atf-hud.is-modal .atf-bc { opacity: 0.18; }
.atf-hud.no-scan .atf-crt::after, .atf-hud.no-scan .atf-panel::after { display: none; }

/* V.A.T.S. shifts the whole grade to a cold clinical blue-white and the AP
   cluster becomes the only thing that matters on screen. */
.atf-hud.is-vats { --phos-rgb: 158, 232, 255; --phos-hot: #eafaff; }
.atf-hud.is-vats .atf-bl, .atf-hud.is-vats .atf-bc,
.atf-hud.is-vats .atf-tl, .atf-hud.is-vats .atf-tr { opacity: 0.42; }
.atf-hud.is-vats .atf-ap-block { transform: scale(1.16); }
.atf-hud.is-vats .atf-ap-block .atf-seg i.on { box-shadow: 0 0 7px rgba(var(--phos-rgb), 0.9); }

/* ---- CRT ---------------------------------------------------------------
   Scanlines belong to the HUD, never to the game image. They are drawn only
   inside .atf-crt clusters and inside the full-screen panels — the 3D viewport
   is left completely untouched, because banding across the sky reads as a
   rendering defect, not as styling. */
.atf-stage { position: absolute; inset: 0; animation: atf-flicker 6.7s infinite steps(1, end); }
.atf-crt { position: relative; }
/* Per-cluster CRT plate. ::before is the soft backing that lifts the readout
   off the wasteland; ::after lays scanlines back over the top. Both are
   masked to an ellipse so a cluster looks *projected onto* the visor rather
   than pasted into a rectangle. */
.atf-crt::before {
  content: ""; position: absolute; inset: calc(var(--u) * -1.6); pointer-events: none; z-index: -1;
  background: radial-gradient(ellipse 74% 86% at 50% 50%, rgba(2,7,5,0.72), transparent 100%);
}
/* The toast column and the status row grow and shrink, so their plates are
   anchored to the corner they hang from rather than centred on the content. */
.atf-tl::before { background: radial-gradient(ellipse 78% 88% at 34% 40%, rgba(2,7,5,0.7), transparent 100%); }
.atf-tr::before { background: radial-gradient(ellipse 78% 88% at 66% 40%, rgba(2,7,5,0.7), transparent 100%); }
.atf-crt::after {
  content: ""; position: absolute; inset: calc(var(--u) * -1.2); pointer-events: none; z-index: 6;
  background: repeating-linear-gradient(to bottom,
    rgba(0,0,0,0) 0, rgba(0,0,0,0) calc(var(--scan) * 0.5),
    rgba(0,0,0,0.62) calc(var(--scan) * 0.5), rgba(0,0,0,0.62) var(--scan));
  -webkit-mask-image: radial-gradient(ellipse 80% 92% at 50% 50%, #000 44%, transparent 100%);
  mask-image: radial-gradient(ellipse 80% 92% at 50% 50%, #000 44%, transparent 100%);
  opacity: 0.4;
}
/* Hairline instrument rows — the repeating structural motif of the whole HUD. */
.atf-inst { display: flex; align-items: center; gap: calc(var(--u) * 0.7);
            border-top: 1px solid rgba(var(--phos-rgb), 0.32);
            padding-top: calc(var(--u) * 0.45); }
.atf-inst.hp { align-items: flex-end; gap: var(--gap); }
.atf-inst-row { display: flex; align-items: stretch; gap: calc(var(--u) * 2); }
@keyframes atf-flicker {
  0%, 100% { opacity: 1; }
  17% { opacity: 0.955; }
  18% { opacity: 1; }
  46% { opacity: 0.972; }
  47% { opacity: 1; }
  63% { opacity: 0.94; }
  64.5% { opacity: 1; }
  91% { opacity: 0.965; }
  92% { opacity: 1; }
}

/* ---- corner clusters — the visor curvature ---------------------------- */
.atf-corner { position: absolute; display: flex; }
.atf-bl { left: var(--edge); bottom: var(--edge); transform-origin: left bottom;
          transform: rotateY(4deg) rotateX(-2.4deg); align-items: flex-end; gap: var(--gap); }
.atf-br { right: var(--edge); bottom: var(--edge); transform-origin: right bottom;
          transform: rotateY(-4deg) rotateX(-2.4deg); flex-direction: column;
          align-items: flex-end; gap: calc(var(--u) * 0.75); }
.atf-tl { left: var(--edge); top: var(--edge); transform-origin: left top;
          transform: rotateY(4deg) rotateX(2.4deg); flex-direction: column;
          gap: calc(var(--u) * 0.5); width: min(38ch, 34vw); }
.atf-tr { right: var(--edge); top: var(--edge); transform-origin: right top;
          transform: rotateY(-4deg) rotateX(2.4deg); flex-direction: column;
          align-items: flex-end; gap: var(--gap); }
.atf-bc { position: absolute; left: 50%; bottom: var(--edge); transform-origin: 50% 100%;
          transform: translateX(-50%) rotateX(-3.2deg); display: flex;
          flex-direction: column; align-items: center; gap: calc(var(--u) * 0.75); }

/* ---- shared primitives ------------------------------------------------ */
.atf-cap { font-size: var(--t1); letter-spacing: 0.22em; color: var(--phos-mid); }
.atf-val { font-family: var(--f-mono); letter-spacing: 0.02em; }
.atf-rule { height: 1px; background: linear-gradient(90deg,
            transparent, rgba(var(--phos-rgb), 0.7) 12%, rgba(var(--phos-rgb), 0.7) 88%, transparent); }
.atf-plate {
  background: var(--plate);
  border: 1px solid rgba(var(--phos-rgb), 0.22);
  box-shadow: inset 0 0 calc(var(--u) * 2) rgba(var(--phos-rgb), 0.06);
  padding: var(--pad);
}

/* segmented bars — period-correct blocks, never a gradient fill */
.atf-seg { display: flex; align-items: stretch; gap: var(--sgap); height: calc(var(--u) * 1.5); position: relative; }
.atf-seg i {
  display: block; width: var(--sw); flex: 0 0 var(--sw);
  background: var(--phos-ghost);
  border-top: 1px solid rgba(var(--phos-rgb), 0.14);
  transition: background-color 90ms linear;
}
.atf-seg i.on {
  background: var(--phos);
  border-top-color: var(--phos-hot);
  box-shadow: 0 0 3px rgba(var(--phos-rgb), 0.8);
}
.atf-seg i.gh { background: rgba(var(--ruby-rgb), 0.85); box-shadow: 0 0 5px rgba(var(--ruby-rgb), 0.7); }
.atf-seg.thin { height: calc(var(--u) * 0.75); }
.atf-seg.tall { height: calc(var(--u) * 2); }
.atf-seg.crit i.on { background: var(--ruby); border-top-color: #ffd9d5;
  box-shadow: 0 0 5px rgba(var(--ruby-rgb), 0.85); animation: atf-pulse 900ms infinite ease-in-out; }
.atf-seg.warn i.on { background: var(--amber); border-top-color: #ffe4b5; box-shadow: 0 0 4px rgba(var(--amber-rgb), 0.8); }
@keyframes atf-pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.55; } }

/* AP regeneration sheen — the refill has to read as *recovery* */
.atf-seg.regen::after {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(var(--phos-rgb), 0.55), transparent);
  width: 42%; animation: atf-sheen 700ms linear infinite;
}
@keyframes atf-sheen { from { transform: translateX(-110%); } to { transform: translateX(320%); } }

/* ==== BOTTOM-LEFT — vitals ============================================= */
.atf-limbs { width: calc(var(--u) * 7.4); flex: 0 0 auto; padding-bottom: calc(var(--u) * 0.3); }
.atf-limbs svg { width: 100%; height: auto; display: block; overflow: visible; }
.atf-limbs .lm { fill: var(--phos); stroke: rgba(var(--phos-rgb), 0.85); stroke-width: 0.7;
                 filter: drop-shadow(0 0 2px rgba(var(--phos-rgb), 0.55)); }
.atf-limbs .lm.crip { animation: atf-crip 620ms infinite steps(1, end); }
@keyframes atf-crip {
  0%, 49% { fill: rgba(var(--ruby-rgb), 0.9); stroke: #ffb9b5; }
  50%, 100% { fill: rgba(var(--ruby-rgb), 0.18); stroke: rgba(var(--ruby-rgb), 0.7); }
}
.atf-vit { display: flex; flex-direction: column; gap: calc(var(--u) * 0.8); }
.atf-vit-row { display: flex; align-items: flex-end; gap: var(--gap); }
.atf-hp-num { font-family: var(--f-mono); font-size: var(--t4); line-height: 0.86;
              color: var(--phos-hot); letter-spacing: -0.01em; }
.atf-hp-num.crit { color: var(--ruby); animation: atf-pulse 780ms infinite ease-in-out; }
.atf-hp-max { font-size: var(--t2); color: var(--phos-mid); }

.atf-rad { display: flex; align-items: center; gap: calc(var(--u) * 0.6); }
.atf-rad svg { width: calc(var(--u) * 8.6); height: auto; display: block; overflow: visible; }
.atf-rad .gauge-face { fill: none; stroke: rgba(var(--phos-rgb), 0.45); stroke-width: 1.1; }
.atf-rad .gauge-hot { fill: none; stroke: rgba(var(--ruby-rgb), 0.8); stroke-width: 2.4; }
.atf-rad .gauge-tick { stroke: rgba(var(--phos-rgb), 0.6); stroke-width: 1; }
.atf-rad .gauge-tick.maj { stroke: var(--phos); stroke-width: 1.6; }
.atf-rad .needle { stroke: var(--phos-hot); stroke-width: 1.6; stroke-linecap: round;
                   transform-box: view-box; transform-origin: 42px 41px;
                   filter: drop-shadow(0 0 3px rgba(var(--phos-rgb), 0.9)); }
.atf-rad.hot .needle { stroke: #ffdad7; filter: drop-shadow(0 0 4px rgba(var(--ruby-rgb), 0.95)); }
.atf-rad .hub { fill: var(--phos-hot); }
.atf-rad-val { font-family: var(--f-mono); font-size: var(--t2); color: var(--phos-hot); }
.atf-rad.hot .atf-rad-val { color: var(--ruby); }

.atf-wt { display: flex; align-items: center; gap: calc(var(--u) * 0.5); }
.atf-wt.over { color: var(--ruby); animation: atf-pulse 1s infinite ease-in-out; }
.atf-wt.over .atf-cap { color: var(--ruby); }

/* ==== BOTTOM-RIGHT — ammo + AP ========================================= */
.atf-wpn { display: flex; flex-direction: column; align-items: flex-end; gap: calc(var(--u) * 0.45); }
.atf-wpn-name { font-size: var(--t2); letter-spacing: 0.2em; color: var(--phos-hot); }
.atf-wpn-mode { font-size: var(--t1); letter-spacing: 0.26em; color: var(--phos-mid);
                border: 1px solid rgba(var(--phos-rgb), 0.35); padding: 1px calc(var(--u) * 0.5); }
.atf-wpn-meta { display: flex; align-items: center; gap: calc(var(--u) * 0.75); }
.atf-ammo-row { display: flex; align-items: baseline; gap: calc(var(--u) * 0.5); }
.atf-ammo-mag { font-family: var(--f-mono); font-size: var(--t4); line-height: 0.86; color: var(--phos-hot); }
.atf-ammo-mag.low { color: var(--amber); }
.atf-ammo-mag.empty { color: var(--ruby); animation: atf-pulse 620ms infinite ease-in-out; }
.atf-ammo-sep { font-size: var(--t3); color: var(--phos-low); }
.atf-ammo-res { font-family: var(--f-mono); font-size: var(--t3); color: var(--phos-mid); }
.atf-reload { display: flex; align-items: center; gap: calc(var(--u) * 0.6); }
.atf-reloading { font-size: var(--t1); letter-spacing: 0.3em; color: var(--amber);
                 animation: atf-blink 480ms infinite steps(2, start); }
.atf-reload-bar { width: calc(var(--u) * 9); height: 3px; background: rgba(var(--amber-rgb), 0.18); }
.atf-reload-bar i { display: block; width: 100%; height: 100%; background: var(--amber);
  transform-origin: left center; transform: scaleX(0);
  box-shadow: 0 0 5px rgba(var(--amber-rgb), 0.8); }
@keyframes atf-blink { to { opacity: 0.15; } }
.atf-ap-block { display: flex; flex-direction: column; align-items: flex-end;
                gap: calc(var(--u) * 0.4); transform-origin: right bottom;
                transition: transform 220ms cubic-bezier(.2,.9,.3,1.2); }

/* ==== BOTTOM-CENTRE — compass + XP ===================================== */
.atf-compass { position: relative; width: var(--cw); height: calc(var(--u) * 4.4); overflow: hidden; }
.atf-cmp-fade { position: absolute; inset: 0; z-index: 4; pointer-events: none;
  background:
    linear-gradient(90deg, rgba(3,8,6,0.9), transparent calc(var(--u) * 5)),
    linear-gradient(270deg, rgba(3,8,6,0.9), transparent calc(var(--u) * 5)); }
.atf-cmp-tape { position: absolute; left: 0; top: 0; bottom: 0; will-change: transform; }
.atf-cmp-minor { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--u) * 0.95);
  background: repeating-linear-gradient(90deg,
    rgba(var(--phos-rgb), 0.6) 0 1px, transparent 1px var(--minor)); }
.atf-cmp-major { position: absolute; left: 0; right: 0; bottom: 0; height: calc(var(--u) * 1.85);
  background: repeating-linear-gradient(90deg,
    var(--phos) 0 1px, transparent 1px calc(var(--minor) * 3)); }
.atf-cmp-base { position: absolute; left: 0; right: 0; bottom: 0; height: 1px;
  background: rgba(var(--phos-rgb), 0.42); }
.atf-cmp-lab { position: absolute; bottom: calc(var(--u) * 2.05); transform: translateX(-50%);
               font-size: var(--t2); letter-spacing: 0.06em; color: var(--phos-mid); }
.atf-cmp-lab.card { font-size: var(--t3); color: var(--phos-hot); letter-spacing: 0.1em; }
.atf-cmp-lab.card.n { color: var(--amber); }
.atf-cmp-head { position: absolute; left: 50%; top: 0; width: 1px; bottom: 0;
                background: linear-gradient(180deg, var(--phos-hot), transparent);
                box-shadow: 0 0 5px rgba(var(--phos-rgb), 0.9); z-index: 5; }
.atf-cmp-head::before { content: ""; position: absolute; left: -4px; top: 0;
  border-left: 4px solid transparent; border-right: 4px solid transparent;
  border-top: 5px solid var(--phos-hot); }

.atf-mk { position: absolute; top: calc(var(--u) * 0.1); width: 0; height: 0; z-index: 3;
          will-change: transform, opacity; transition: opacity 220ms linear; }
.atf-mk b { position: absolute; left: -5px; top: 0; width: 10px; height: 9px; display: block;
            border-left: 5px solid transparent; border-right: 5px solid transparent;
            border-top: 9px solid var(--phos-mid);
            filter: drop-shadow(0 0 3px rgba(var(--phos-rgb), 0.7)); }
.atf-mk.discovered b { border-top-color: var(--phos-hot); }
.atf-mk.quest b { border-top: 0; border-left: 0; border-right: 0;
  left: -5px; width: 10px; height: 10px; background: var(--amber); transform: rotate(45deg);
  filter: drop-shadow(0 0 4px rgba(var(--amber-rgb), 0.8)); }
.atf-mk.enemy b { border-top-color: var(--bone); height: 7px; }
.atf-mk.enemy.aware b { border-top-color: var(--ruby);
  filter: drop-shadow(0 0 5px rgba(var(--ruby-rgb), 0.9));
  animation: atf-pulse 620ms infinite ease-in-out; }
.atf-mk.clamped b { opacity: 0.5; }

.atf-xp { position: relative; display: flex; align-items: center; gap: var(--gap); width: var(--cw); }
.atf-xp-lvl { font-size: var(--t1); letter-spacing: 0.2em; color: var(--phos-mid); white-space: nowrap; }
.atf-xp-lvl b { font-family: var(--f-mono); font-size: var(--t3); color: var(--phos-hot); font-weight: 400; }
.atf-xp .atf-seg { flex: 1 1 auto; justify-content: space-between; }
.atf-xp .atf-seg i { flex: 1 1 auto; width: auto; }
.atf-xp.flourish .atf-seg i { animation: atf-xpflash-a 900ms ease-out; }
.atf-xp.flourish.atf-alt .atf-seg i { animation-name: atf-xpflash-b; }


/* ==== CENTRE — crosshair, stealth, prompt ============================== */
.atf-centre { position: absolute; left: 50%; top: 50%; width: 0; height: 0; }
.atf-cross { position: absolute; left: 0; top: 0; width: 0; height: 0;
             transition: opacity 130ms linear; }
.atf-cross.off { opacity: 0; }
.atf-cross u { position: absolute; display: block; background: var(--phos-hot);
               box-shadow: 0 0 5px rgba(var(--phos-rgb), 1), 0 0 13px rgba(var(--phos-rgb), 0.5),
                           0 0 2px rgba(0,0,0,0.9);
               will-change: transform; }
.atf-cross u.v { width: 2px; height: var(--blade); left: -1px; }
.atf-cross u.h { height: 2px; width: var(--blade); top: -1px; }
.atf-cross .dot { position: absolute; width: 3px; height: 3px; left: -1.5px; top: -1.5px;
                  background: var(--phos-hot); border-radius: 50%;
                  box-shadow: 0 0 6px rgba(var(--phos-rgb), 1), 0 0 2px rgba(0,0,0,0.9); }
.atf-cross.interact u { background: var(--amber); box-shadow: 0 0 5px rgba(var(--amber-rgb), 0.95); }

.atf-hitmk { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; }
.atf-hitmk u { position: absolute; display: block; width: calc(var(--u) * 1.4); height: 2px;
               background: var(--bone); box-shadow: 0 0 5px rgba(255,255,255,0.7);
               transform-origin: 0 50%; }
.atf-hitmk.on { animation: atf-hit-a 340ms ease-out; }
.atf-hitmk.on.atf-alt { animation-name: atf-hit-b; }
.atf-hitmk.crit u { background: var(--amber); box-shadow: 0 0 7px rgba(var(--amber-rgb), 1); height: 2.5px; }
.atf-hitmk.head u { background: var(--ruby); box-shadow: 0 0 8px rgba(var(--ruby-rgb), 1); height: 3px; }
.atf-hitmk.kill u { background: var(--ruby); height: 3px; width: calc(var(--u) * 2.2); }

.atf-killtag { position: absolute; left: 0; top: calc(var(--u) * -5); transform: translateX(-50%);
               font-size: var(--t2); letter-spacing: 0.34em; color: var(--ruby); opacity: 0;
               white-space: nowrap; }
.atf-killtag.on { animation: atf-killtag-a 1500ms ease-out; }
.atf-killtag.on.atf-alt { animation-name: atf-killtag-b; }

.atf-dmgnum { position: absolute; font-family: var(--f-mono); font-size: var(--t3);
              color: var(--bone); opacity: 0; white-space: nowrap;
              text-shadow: 0 0 6px rgba(0,0,0,0.9); will-change: transform, opacity; }
.atf-dmgnum.crit { color: var(--amber); font-size: var(--t4); }

.atf-stealth { position: absolute; left: 0; top: calc(var(--u) * -12); transform: translateX(-50%);
               font-size: var(--t5); letter-spacing: 0.42em; text-indent: 0.42em;
               font-variation-settings: "wght" 600, "wdth" 78;
               white-space: nowrap; opacity: 0; transition: opacity 200ms linear, color 260ms linear;
               color: var(--phos-mid); }
.atf-stealth.show { opacity: 1; }
.atf-stealth.hidden-s { color: rgba(var(--phos-rgb), 0.55); }
.atf-stealth.caution { color: var(--phos-hot); }
.atf-stealth.danger { color: var(--amber); }
.atf-stealth.detected { color: var(--ruby); animation: atf-shake-a 340ms ease-out 2; }
.atf-stealth.detected.atf-alt { animation-name: atf-shake-b; }
.atf-stealth em { font-style: normal; opacity: 0.45; }
/* The 0..1 detection ramp from ai:stealthState, under the label. */
.atf-stealth-meter { position: absolute; left: 12%; right: 12%; bottom: calc(var(--u) * -0.9);
  height: 2px; background: rgba(var(--phos-rgb), 0.16); }
.atf-stealth-meter i { display: block; height: 100%; width: 100%;
  transform-origin: left center; transform: scaleX(0);
  background: currentColor; box-shadow: 0 0 5px currentColor; }


.atf-prompt { position: absolute; left: 0; top: calc(var(--u) * 5.5); transform: translateX(-50%);
              display: flex; align-items: center; gap: calc(var(--u) * 0.9);
              white-space: nowrap; opacity: 0; transition: opacity 140ms linear;
              padding: calc(var(--u) * 0.6) calc(var(--u) * 1.2);
              background: var(--plate); border: 1px solid rgba(var(--phos-rgb), 0.28); }
.atf-prompt.on { opacity: 1; }
.atf-prompt .key { font-family: var(--f-mono); font-size: var(--t3); color: var(--phos-hot);
                   border: 1px solid var(--phos-mid); padding: 0 calc(var(--u) * 0.6);
                   box-shadow: 0 0 6px rgba(var(--phos-rgb), 0.25) inset; }
.atf-prompt .txt { font-size: var(--t3); letter-spacing: 0.16em; }
.atf-prompt svg { width: calc(var(--u) * 2); height: calc(var(--u) * 2); display: block;
                  fill: none; stroke: var(--phos-mid); stroke-width: 1.4; }

/* ==== TOP-LEFT — teletype notifications ================================ */
.atf-toast { display: flex; align-items: baseline; gap: calc(var(--u) * 0.75);
             font-size: var(--t3); letter-spacing: 0.09em; line-height: 1.3;
             padding: calc(var(--u) * 0.3) 0; overflow: hidden; max-height: 8em;
             animation: atf-toastin 200ms ease-out; }
.atf-toast.out { animation: atf-toastout 380ms ease-in forwards; }
@keyframes atf-toastin { from { opacity: 0; transform: translateX(-10px); } }
/* Collapsing max-height keeps the stack from jumping when a line retires. */
@keyframes atf-toastout {
  0% { opacity: 1; max-height: 8em; }
  55% { opacity: 0; transform: translateX(-14px); max-height: 8em; }
  100% { opacity: 0; transform: translateX(-14px); max-height: 0; padding: 0; }
}
/* Kind glyphs are drawn in CSS, not typed — no font fallback can break them
   and they stay pin-sharp at any DPR. */
.atf-toast i { position: relative; flex: 0 0 auto; align-self: flex-start; display: block;
               width: calc(var(--u) * 1.5); height: calc(var(--u) * 2); }
.atf-toast i::before, .atf-toast i::after {
  content: ""; position: absolute; left: 50%; top: calc(var(--u) * 0.85);
  transform: translate(-50%, -50%); }
.atf-toast.k-info i::before { width: 0; height: 0; border-left: calc(var(--u) * 0.8) solid currentColor;
  border-top: calc(var(--u) * 0.5) solid transparent; border-bottom: calc(var(--u) * 0.5) solid transparent; }
.atf-toast.k-xp i::before { width: calc(var(--u) * 1.1); height: 2px; background: currentColor; }
.atf-toast.k-xp i::after { width: 2px; height: calc(var(--u) * 1.1); background: currentColor; }
.atf-toast.k-quest i::before { width: calc(var(--u) * 0.8); height: calc(var(--u) * 0.8);
  background: currentColor; transform: translate(-50%, -50%) rotate(45deg); }
.atf-toast.k-discovery i::before { width: calc(var(--u) * 0.9); height: calc(var(--u) * 0.9);
  border: 1.5px solid currentColor; transform: translate(-50%, -50%) rotate(45deg); }
.atf-toast.k-item i::before { width: calc(var(--u) * 0.75); height: calc(var(--u) * 0.75); background: currentColor; }
.atf-toast.k-warning i::before, .atf-toast.k-danger i::before {
  width: 0; height: 0; border-bottom: calc(var(--u) * 1.1) solid currentColor;
  border-left: calc(var(--u) * 0.62) solid transparent; border-right: calc(var(--u) * 0.62) solid transparent;
  transform: translate(-50%, -60%); }
.atf-toast.k-danger i::after { width: 2px; height: calc(var(--u) * 0.42);
  background: #180404; transform: translate(-50%, -25%); }
.atf-toast span { display: block; }
.atf-toast span::after { content: "_"; opacity: 0.8; animation: atf-blink 520ms infinite steps(2, start); }
.atf-toast.done span::after { content: ""; }
.atf-toast.k-warning { color: var(--amber); }
.atf-toast.k-warning i { color: var(--amber); }
.atf-toast.k-danger { color: var(--ruby); }
.atf-toast.k-danger i { color: var(--ruby); }
.atf-toast.k-xp span, .atf-toast.k-discovery span { color: var(--phos-hot); }
.atf-toast.k-item { color: var(--bone); }
.atf-toast.k-quest { color: var(--phos-hot); }
.atf-toast.strike span { position: relative; }
.atf-toast.strike span::before {
  content: ""; position: absolute; left: 0; top: 52%; height: 1px; width: 0;
  background: currentColor; box-shadow: 0 0 4px currentColor;
  animation: atf-strike 420ms 120ms ease-out forwards; }
@keyframes atf-strike { to { width: 100%; } }

/* ==== TOP-RIGHT — status effects + perf ================================ */
.atf-fx { display: flex; gap: calc(var(--u) * 0.75); align-items: flex-start; }
.atf-fx-item { display: flex; flex-direction: column; align-items: center; gap: 2px;
               padding: calc(var(--u) * 0.4); border: 1px solid rgba(var(--phos-rgb), 0.25);
               background: var(--plate); min-width: calc(var(--u) * 3.6);
               animation: atf-toastin 220ms ease-out; }
.atf-fx-item svg { width: calc(var(--u) * 2.1); height: calc(var(--u) * 2.1); display: block;
                   fill: none; stroke: var(--phos); stroke-width: 1.5; }
.atf-fx-item.bad svg { stroke: var(--ruby); }
.atf-fx-item.bad { border-color: rgba(var(--ruby-rgb), 0.5); }
.atf-fx-item.good svg { stroke: var(--phos-hot); }
.atf-fx-item u { font-style: normal; font-family: var(--f-mono); font-size: var(--t1);
                 color: var(--phos-mid); text-decoration: none; }
.atf-fx-item.bad u { color: var(--ruby); }

.atf-perf { display: none; font-family: var(--f-mono); font-size: var(--t1); letter-spacing: 0.05em;
            color: var(--phos-mid); text-align: right; line-height: 1.5; white-space: pre; }
.atf-perf.on { display: block; }

/* ==== damage + status feedback ========================================= */
.atf-vig { position: absolute; inset: 0; pointer-events: none; opacity: 0;
           transition: opacity 320ms linear; z-index: 2;
           background:
             radial-gradient(ellipse 78% 72% at 50% 50%, transparent 42%, rgba(78,33,28,0.72) 100%),
             radial-gradient(ellipse 120% 90% at 50% 118%, rgba(125,31,25,0.5), transparent 55%); }
.atf-vig.beat { animation: atf-heart 1150ms infinite ease-in-out; }
@keyframes atf-heart { 0%,100% { filter: brightness(1); } 40% { filter: brightness(1.5); } }
.atf-cracks { position: absolute; inset: 0; opacity: 0; transition: opacity 400ms linear; z-index: 3;
  -webkit-mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, transparent 42%, #000 96%);
  mask-image: radial-gradient(ellipse 62% 58% at 50% 50%, transparent 42%, #000 96%); }
.atf-cracks svg { width: 100%; height: 100%; display: block; }
.atf-cracks path { fill: none; stroke: rgba(238, 232, 226, 0.42); stroke-width: 1; }
.atf-cracks path.hair { stroke: rgba(238, 232, 226, 0.22); stroke-width: 0.6; }

.atf-arcs { position: absolute; left: 50%; top: 50%; width: 0; height: 0; z-index: 3; }
.atf-arc { position: absolute; left: 0; top: 0; width: 0; height: 0; opacity: 0; }
.atf-arc i { position: absolute; display: block;
             width: calc(var(--u) * 26); height: calc(var(--u) * 26);
             left: calc(var(--u) * -13); top: calc(var(--u) * -13);
             border-radius: 50%; border: calc(var(--u) * 0.5) solid transparent;
             border-top-color: rgba(var(--ruby-rgb), 0.92);
             filter: blur(1px) drop-shadow(0 0 6px rgba(var(--ruby-rgb), 0.6));
             clip-path: polygon(28% 0, 72% 0, 62% 22%, 38% 22%); }
.atf-arc.on { animation: atf-arc-a 900ms ease-out forwards; }
.atf-arc.on.atf-alt { animation-name: atf-arc-b; }


.atf-crip-alert { position: absolute; left: 50%; top: 38%; transform: translateX(-50%);
                  font-size: var(--t5); letter-spacing: 0.3em; color: var(--ruby);
                  opacity: 0; white-space: nowrap; z-index: 4; }
.atf-crip-alert.on { animation: atf-cripalert-a 2000ms ease-out; }
.atf-crip-alert.on.atf-alt { animation-name: atf-cripalert-b; }


/* ==== subtitles + discovery banner ===================================== */
.atf-sub { max-width: min(74ch, 62vw); text-align: center; font-size: var(--t3);
           letter-spacing: 0.07em; line-height: 1.36; color: var(--bone);
           text-transform: none; opacity: 0; transition: opacity 200ms linear;
           padding: calc(var(--u) * 0.5) var(--u); background: rgba(3, 8, 6, 0.55); }
.atf-sub.on { opacity: 1; }
.atf-sub b { display: block; font-family: var(--f-cond); font-weight: 400; text-transform: uppercase;
             font-size: var(--t2); letter-spacing: 0.24em; color: var(--phos); }

.atf-banner { position: absolute; left: 50%; top: 26%; transform: translate(-50%, 0);
              display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 0.9);
              opacity: 0; white-space: nowrap; z-index: 4; }
.atf-banner .kicker { font-size: var(--t2); letter-spacing: 0.5em; text-indent: 0.5em; color: var(--phos-mid); }
.atf-banner .name { font-size: var(--t5); letter-spacing: 0.2em; text-indent: 0.2em; color: var(--phos-hot);
                    font-variation-settings: "wght" 600, "wdth" 80; }
.atf-banner .atf-rule { width: calc(var(--u) * 44); }
.atf-banner.on { animation: atf-banner-a 4200ms ease-out; }
.atf-banner.on.atf-alt { animation-name: atf-banner-b; }


/* ==== full-screen states =============================================== */
.atf-full { position: absolute; inset: 0; display: none; z-index: 20;
            align-items: center; justify-content: center; }
.atf-full.on { display: flex; }
.atf-full.interactive { pointer-events: auto; }

/* death */
.atf-death { background: rgba(2, 3, 3, 0.34);
  -webkit-backdrop-filter: saturate(0.05) brightness(0.5) contrast(1.08);
  backdrop-filter: saturate(0.05) brightness(0.5) contrast(1.08); }
.atf-death .closer { position: absolute; left: 50%; top: 50%; width: 300vmax; height: 300vmax;
  margin: -150vmax 0 0 -150vmax; background: radial-gradient(circle, transparent 18%, #000 54%);
  transform: scale(2.8); }
.atf-death.on .closer { animation: atf-closer 3400ms cubic-bezier(.4,0,.3,1) forwards; }
@keyframes atf-closer { to { transform: scale(0.42); } }
.atf-death-card { position: relative; z-index: 2; text-align: center; opacity: 0;
                  display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * 1.6); }
.atf-death.on .atf-death-card { animation: atf-fadein 2400ms 1900ms ease-out forwards; }
@keyframes atf-fadein { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
.atf-death-card h1 { font-size: var(--t6); font-weight: 400; letter-spacing: 0.56em; text-indent: 0.56em;
                     color: var(--bone); font-variation-settings: "wght" 300, "wdth" 90;
                     text-shadow: 0 0 24px rgba(217, 210, 190, 0.22); }
.atf-death-card .atf-rule { width: calc(var(--u) * 52); }
.atf-death-stats { font-family: var(--f-mono); font-size: var(--t3); line-height: 1.85;
                   color: var(--phos-mid); text-align: left; }
.atf-death-stats b { color: var(--phos-hot); font-weight: 400; }
.atf-death-cta { font-size: var(--t3); letter-spacing: 0.24em; color: var(--phos);
                 animation: atf-blink 1500ms infinite steps(2, start); }

/* level-up + settings share the terminal panel chrome */
.atf-panel { position: relative; z-index: 2; width: min(74ch, 82vw);
             background: var(--plate-hard); border: 1px solid rgba(var(--phos-rgb), 0.4);
             box-shadow: 0 0 calc(var(--u) * 6) rgba(var(--phos-rgb), 0.12),
                         inset 0 0 calc(var(--u) * 8) rgba(var(--phos-rgb), 0.05);
             padding: calc(var(--u) * 3); display: flex; flex-direction: column; gap: calc(var(--u) * 1.6); }
.atf-panel h2 { font-size: var(--t5); font-weight: 400; letter-spacing: 0.3em; color: var(--phos-hot);
                font-variation-settings: "wght" 600, "wdth" 80; }
.atf-panel .sub { font-size: var(--t2); letter-spacing: 0.2em; color: var(--phos-mid); }
.atf-panel .foot { font-size: var(--t1); letter-spacing: 0.22em; color: var(--phos-low); }
.atf-full .atf-panel { animation: atf-panelin 260ms ease-out; }
@keyframes atf-panelin { from { opacity: 0; transform: translateY(12px) scale(0.985); } }
/* Panels carry their own scanlines, clipped to the panel — the viewport behind
   them stays clean. */
.atf-panel::after, .atf-death-card::after {
  content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 3;
  background: repeating-linear-gradient(to bottom,
    rgba(0,0,0,0) 0, rgba(0,0,0,0) calc(var(--scan) * 0.5),
    rgba(0,0,0,0.62) calc(var(--scan) * 0.5), rgba(0,0,0,0.62) var(--scan));
  opacity: 0.32;
}
.atf-death-card::after { inset: calc(var(--u) * -2); opacity: 0.26; }

.atf-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: calc(var(--u) * 0.4) calc(var(--u) * 3); }
.atf-alloc { display: flex; align-items: center; gap: var(--gap); font-size: var(--t2);
             padding: calc(var(--u) * 0.35) calc(var(--u) * 0.6); cursor: pointer; }
.atf-alloc:hover { background: rgba(var(--phos-rgb), 0.10); }
.atf-alloc.sel { background: rgba(var(--phos-rgb), 0.20); color: var(--phos-hot); }
.atf-alloc .nm { flex: 1 1 auto; letter-spacing: 0.14em; }
.atf-alloc .cost { font-family: var(--f-mono); font-size: var(--t1); color: var(--phos-low); }
.atf-alloc .vl { font-family: var(--f-mono); font-size: var(--t3); color: var(--phos-hot); min-width: 3ch; text-align: right; }
.atf-alloc .dl { font-family: var(--f-mono); font-size: var(--t2); color: var(--amber); min-width: 3ch; }
.atf-points { font-size: var(--t3); letter-spacing: 0.2em; }
.atf-points b { font-family: var(--f-mono); font-size: var(--t4); color: var(--phos-hot); font-weight: 400; }

.atf-opt { display: flex; align-items: center; gap: var(--gap); font-size: var(--t2); letter-spacing: 0.14em; }
.atf-opt .lbl { flex: 0 0 26ch; color: var(--phos-mid); white-space: nowrap; }
.atf-opt .val { min-width: 6ch; color: var(--phos-hot); }
.atf-opt.mid { justify-content: center; }
.atf-range { pointer-events: auto; appearance: none; -webkit-appearance: none; width: 22ch; height: 3px; background: var(--phos-mid); outline: none; cursor: pointer; }
.atf-range::-webkit-slider-thumb { -webkit-appearance: none; width: 11px; height: 19px; background: var(--phos-hot); border: 0; }
.atf-range::-moz-range-thumb { width: 11px; height: 19px; background: var(--phos-hot); border: 0; border-radius: 0; }
.atf-keys { display: grid; grid-template-columns: auto 1fr auto 1fr; gap: .5em 1.6em; font-size: var(--t2); letter-spacing: .1em; }
.atf-keys b { color: var(--phos-hot); font-weight: inherit; text-align: right; white-space: nowrap; }
.atf-keys span { color: var(--phos); white-space: nowrap; }
.atf-btn { pointer-events: auto; cursor: pointer; font: inherit; text-transform: uppercase;
           letter-spacing: 0.16em; color: var(--phos); background: transparent;
           border: 1px solid rgba(var(--phos-rgb), 0.42); padding: calc(var(--u) * 0.35) var(--u); }
.atf-btn:hover { background: rgba(var(--phos-rgb), 0.14); }
.atf-btn.on { background: var(--phos); color: #04120a; border-color: var(--phos-hot);
              text-shadow: none; box-shadow: 0 0 var(--u) rgba(var(--phos-rgb), 0.5); }

.atf-lvl-flourish { position: absolute; left: 50%; top: 34%; transform: translate(-50%, 0);
                    text-align: center; opacity: 0; z-index: 5; white-space: nowrap; }
.atf-lvl-flourish .big { font-size: var(--t6); letter-spacing: 0.28em; text-indent: 0.28em;
                         color: var(--phos-hot); font-variation-settings: "wght" 600, "wdth" 78; }
.atf-lvl-flourish .small { font-size: var(--t3); letter-spacing: 0.44em; color: var(--phos); }
.atf-lvl-flourish.on { animation: atf-lvl-a 2600ms ease-out; }
.atf-lvl-flourish.on.atf-alt { animation-name: atf-lvl-b; }


@media (prefers-reduced-motion: reduce) {
  .atf-stage { animation: none; }
  .atf-seg.crit i.on, .atf-limbs .lm.crip, .atf-vig.beat { animation: none; }
}
`;

let styleEl = null;
let refs = 0;

/** Injects the sheet once, reference-counted so dispose() can clean up. */
export function injectStyle() {
  refs++;
  if (styleEl) return styleEl;
  styleEl = document.createElement('style');
  styleEl.id = 'atomfall-hud-style';
  styleEl.textContent = `${CSS}\n${ONESHOT_CSS}`;
  document.head.appendChild(styleEl);
  return styleEl;
}

export function releaseStyle() {
  refs = Math.max(0, refs - 1);
  if (refs === 0 && styleEl) {
    styleEl.remove();
    styleEl = null;
  }
}
