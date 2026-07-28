/**
 * One stylesheet for every surface this module paints: conversation, terminal,
 * lockpick, barks, interaction prompt.
 *
 * The visual language is the project's phosphor CRT (CONTRACTS §5): monospace,
 * acid green on near-black, bloom via text-shadow, scanlines via a repeating
 * gradient, and a barrel vignette. Nothing here is pure white and nothing is
 * pure black — a CRT never managed either.
 */

const PHOSPHOR = '#3bff78';
const PHOSPHOR_DIM = '#1f8f48';
const PHOSPHOR_GLOW = '#b6ffd0';
const AMBER = '#ff9a3c';
const RUBY = '#ff4a44';

export const DLG_COLORS = { PHOSPHOR, PHOSPHOR_DIM, PHOSPHOR_GLOW, AMBER, RUBY };

const CSS = `
.af-dlg-layer, .af-dlg-modal {
  position: fixed; inset: 0; z-index: 820;
  font-family: "Courier New", ui-monospace, monospace;
  color: ${PHOSPHOR};
  pointer-events: none;
  -webkit-font-smoothing: none;
}
.af-dlg-modal { z-index: 860; }

/* ---------------------------------------------------------------- scanlines */
.af-scan::after {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: repeating-linear-gradient(to bottom,
    rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px,
    rgba(0,0,0,0.34) 3px, rgba(0,0,0,0.34) 4px);
  mix-blend-mode: multiply;
}
.af-vig::before {
  content: ""; position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(ellipse at center,
    rgba(0,0,0,0) 38%, rgba(0,0,0,0.55) 88%, rgba(0,0,0,0.85) 100%);
}
/* The dialogue layer is fixed to the full viewport and stays mounted for the
   whole session, so its scanline and vignette pseudo-elements were painting
   over the entire game image at all times — the horizontal banding across the
   sky and terrain in every review capture traced here, not to the HUD. Paint
   the CRT treatment only while a conversation is actually open. The terminal
   and lockpick modals keep theirs: those are scoped to their own screens. */
.af-dlg-layer:not(.open)::after,
.af-dlg-layer:not(.open)::before { display: none; }

@keyframes af-flicker { 0%,100%{opacity:1} 47%{opacity:.97} 48%{opacity:.88} 49%{opacity:1} 92%{opacity:.94} }

/* ================================================================ DIALOGUE  */
.af-dlg-layer.open { pointer-events: auto; }
.af-dlg-fade {
  position: absolute; inset: 0;
  background:
    linear-gradient(to top, rgba(3,7,5,0.94) 0%, rgba(3,7,5,0.72) 30%, rgba(3,7,5,0.0) 58%),
    linear-gradient(to bottom, rgba(3,7,5,0.5) 0%, rgba(3,7,5,0.0) 22%);
  opacity: 0; transition: opacity 260ms ease;
}
.af-dlg-layer.open .af-dlg-fade { opacity: 1; }

.af-dlg-panel {
  position: absolute; left: 50%; transform: translateX(-50%);
  bottom: 4.2vh; width: min(112ch, 88vw);
  opacity: 0; transition: opacity 200ms ease, transform 240ms ease;
}
.af-dlg-layer.open .af-dlg-panel { opacity: 1; }

.af-dlg-speaker {
  font-size: clamp(13px, 1.35vw, 20px);
  letter-spacing: 0.26em; text-transform: uppercase;
  color: ${PHOSPHOR_GLOW};
  text-shadow: 0 0 8px rgba(59,255,120,0.75), 0 0 26px rgba(59,255,120,0.28);
  margin-bottom: 0.15em;
}
.af-dlg-title {
  font-size: clamp(10px, 0.95vw, 13px); letter-spacing: 0.2em;
  color: ${PHOSPHOR_DIM}; text-transform: uppercase; margin-bottom: 0.7em;
}
.af-dlg-line {
  font-size: clamp(15px, 1.6vw, 23px); line-height: 1.5;
  color: ${PHOSPHOR_GLOW};
  text-shadow: 0 0 7px rgba(59,255,120,0.5), 0 0 22px rgba(59,255,120,0.18);
  min-height: 3.1em; white-space: pre-wrap;
  border-left: 2px solid rgba(59,255,120,0.35); padding-left: 0.8em;
  animation: af-flicker 7s infinite;
}
.af-dlg-emotion {
  float: right; font-size: clamp(9px,0.85vw,12px); letter-spacing: 0.22em;
  color: rgba(59,255,120,0.45); text-transform: uppercase;
}

.af-dlg-rule {
  height: 1px; margin: 1.05em 0 0.7em;
  background: linear-gradient(to right, rgba(59,255,120,0.55), rgba(59,255,120,0.05));
}

.af-dlg-choices { list-style: none; display: flex; flex-direction: column; gap: 0.14em; }
.af-dlg-choice {
  display: flex; align-items: baseline; gap: 0.55em;
  font-size: clamp(13px, 1.28vw, 18px); line-height: 1.38;
  padding: 0.24em 0.6em 0.24em 0.5em;
  color: ${PHOSPHOR}; cursor: pointer;
  border-left: 2px solid transparent;
  transition: background 90ms linear, border-color 90ms linear;
}
.af-dlg-choice .num { color: ${PHOSPHOR_DIM}; min-width: 2.1em; }
.af-dlg-choice .body { flex: 1; }
.af-dlg-choice:hover, .af-dlg-choice.sel {
  background: rgba(59,255,120,0.13);
  border-left-color: ${PHOSPHOR};
  color: ${PHOSPHOR_GLOW};
  text-shadow: 0 0 9px rgba(59,255,120,0.65);
}
.af-dlg-choice.sel .num { color: ${PHOSPHOR_GLOW}; }
.af-dlg-choice.locked {
  color: rgba(120,150,130,0.42); cursor: not-allowed;
  text-shadow: none;
}
.af-dlg-choice.locked:hover { background: rgba(120,150,130,0.06); border-left-color: rgba(120,150,130,0.3); color: rgba(120,150,130,0.5); }
.af-dlg-choice.exit .body { color: rgba(59,255,120,0.7); }

.af-dlg-tag {
  color: ${AMBER}; letter-spacing: 0.08em;
  text-shadow: 0 0 8px rgba(255,154,60,0.45);
}
.af-dlg-choice.locked .af-dlg-tag { color: rgba(160,130,90,0.42); text-shadow: none; }
.af-dlg-check { color: #8fd8ff; text-shadow: 0 0 8px rgba(143,216,255,0.4); }
.af-dlg-check.hard { color: ${AMBER}; text-shadow: 0 0 8px rgba(255,154,60,0.4); }
.af-dlg-choice.locked .af-dlg-check { color: rgba(120,150,170,0.45); text-shadow: none; }
.af-dlg-odds { opacity: 0.62; font-size: 0.86em; }

.af-dlg-feedback {
  margin-top: 0.5em; font-size: clamp(12px,1.1vw,16px); letter-spacing: 0.2em;
}
.af-dlg-feedback.ok  { color: ${PHOSPHOR_GLOW}; text-shadow: 0 0 12px rgba(59,255,120,0.8); }
.af-dlg-feedback.bad { color: ${RUBY}; text-shadow: 0 0 12px rgba(255,74,68,0.7); }

.af-dlg-hint {
  margin-top: 0.85em; font-size: clamp(9px,0.85vw,12px);
  letter-spacing: 0.22em; color: rgba(59,255,120,0.42); text-transform: uppercase;
}
.af-caret { animation: af-blink 1.05s steps(2,start) infinite; }
@keyframes af-blink { to { visibility: hidden; } }

/* =================================================================== BARK   */
.af-bark {
  position: fixed; left: 50%; transform: translateX(-50%);
  bottom: 15vh; z-index: 810; pointer-events: none;
  font-family: "Courier New", ui-monospace, monospace;
  font-size: clamp(12px,1.15vw,17px); text-align: center;
  color: ${PHOSPHOR_GLOW}; text-shadow: 0 0 8px rgba(59,255,120,0.6);
  max-width: 70ch; opacity: 0; transition: opacity 200ms ease;
}
.af-bark.on { opacity: 1; }
.af-bark b { color: ${PHOSPHOR}; font-weight: normal; letter-spacing: 0.16em; }

/* ================================================================= PROMPT   */
.af-prompt {
  position: fixed; left: 50%; top: 56%; transform: translateX(-50%);
  z-index: 805; pointer-events: none;
  font-family: "Courier New", ui-monospace, monospace;
  font-size: clamp(12px,1.1vw,16px); letter-spacing: 0.16em;
  color: ${PHOSPHOR}; text-shadow: 0 0 8px rgba(59,255,120,0.6);
  opacity: 0; transition: opacity 130ms ease; text-transform: uppercase;
}
.af-prompt.on { opacity: 1; }
.af-prompt em {
  font-style: normal; border: 1px solid ${PHOSPHOR_DIM}; padding: 0 0.42em;
  margin-right: 0.5em; color: ${PHOSPHOR_GLOW};
}

/* ================================================================ TERMINAL  */
.af-dlg-modal.open { pointer-events: auto; }
.af-term-bg { position: absolute; inset: 0; background: rgba(1,3,2,0.94); opacity: 0; transition: opacity 240ms ease; }
.af-dlg-modal > .af-lock-stage.af-vig::before { display: none; }
.af-dlg-modal.open .af-term-bg { opacity: 1; }
.af-term-screen {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%);
  width: min(104ch, 92vw); height: auto; max-height: 92vh; min-height: 30em;
  background:
    radial-gradient(ellipse at 50% 45%, rgba(20,70,40,0.30), rgba(2,7,4,0.96) 78%),
    #020604;
  border: 2px solid #17361f;
  border-radius: 14px / 20px;
  box-shadow: 0 0 0 8px #0a0d0a, 0 0 40px rgba(59,255,120,0.16), inset 0 0 90px rgba(0,0,0,0.85);
  padding: 2.4em 2.8em 2.8em; overflow: hidden;
  opacity: 0; transform: translate(-50%,-50%) scale(0.985);
  transition: opacity 200ms ease, transform 220ms ease;
}
.af-dlg-modal.open .af-term-screen { opacity: 1; transform: translate(-50%,-50%) scale(1); }
.af-term-inner {
  position: relative; overflow: hidden;
  font-size: clamp(12px, 1.16vw, 18px); line-height: 1.46;
  letter-spacing: 0.055em; color: ${PHOSPHOR};
  text-shadow: 0 0 6px rgba(59,255,120,0.62), 0 0 20px rgba(59,255,120,0.2);
  animation: af-flicker 9s infinite;
}
.af-term-head { white-space: pre; margin-bottom: 0.9em; color: ${PHOSPHOR_GLOW}; }
.af-term-attempts { letter-spacing: 0.3em; }
.af-term-cols { display: flex; gap: 1.6em; white-space: pre; }
.af-term-col { display: flex; gap: 0.85em; }
.af-term-addr { color: ${PHOSPHOR_DIM}; }
.af-term-dump { position: relative; }
.af-term-dump span.hot { background: ${PHOSPHOR}; color: #041007; text-shadow: none; }
.af-term-dump span.used { color: rgba(59,255,120,0.28); }
.af-term-log {
  flex: 1; min-width: 22ch; padding-left: 1.2em;
  border-left: 1px solid rgba(59,255,120,0.18);
  white-space: pre-wrap; align-self: stretch;
}
.af-term-log div { min-height: 1.42em; }
.af-term-log .bad { color: ${RUBY}; }
.af-term-body { white-space: pre-wrap; max-height: 100%; overflow: hidden; }
.af-term-menu { list-style: none; }
.af-term-menu li { padding: 0.12em 0.6em; cursor: pointer; }
.af-term-menu li.sel, .af-term-menu li:hover {
  background: ${PHOSPHOR}; color: #041007; text-shadow: none;
}
.af-term-menu li.done { color: rgba(59,255,120,0.45); }
.af-term-lock { color: ${RUBY}; text-shadow: 0 0 10px rgba(255,74,68,0.6); white-space: pre; text-align: center; margin-top: 20%; }

/* ================================================================ LOCKPICK  */
.af-lock-stage {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%);
  width: min(62vh, 78vw); aspect-ratio: 1 / 1;
  opacity: 0; transition: opacity 220ms ease;
}
.af-dlg-modal.open .af-lock-stage { opacity: 1; }
.af-lock-stage canvas { width: 100%; height: 100%; display: block; }
.af-lock-hud {
  position: absolute; left: 50%; transform: translateX(-50%); bottom: 6vh;
  text-align: center; font-size: clamp(11px,1vw,15px); letter-spacing: 0.2em;
  color: ${PHOSPHOR}; text-shadow: 0 0 8px rgba(59,255,120,0.55); text-transform: uppercase;
  opacity: 0; transition: opacity 220ms ease;
}
.af-dlg-modal.open .af-lock-hud { opacity: 1; }
.af-lock-hud .warn { color: ${AMBER}; }
.af-lock-hud .bad { color: ${RUBY}; }
`;

let installed = false;

export function installStyles() {
  if (installed) return;
  installed = true;
  const el = document.createElement('style');
  el.id = 'atomfall-dialogue-style';
  el.textContent = CSS;
  document.head.appendChild(el);
}
