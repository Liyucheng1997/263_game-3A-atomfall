#!/usr/bin/env node
/**
 * ATOMFALL visual review harness.
 *
 * Drives the running dev server in headless Chromium, captures the canonical
 * shot list from tools/shots.config.mjs, and writes PNGs plus a machine
 * readable report a critic agent can act on.
 *
 *   node tools/shoot.mjs                          # all shots -> review/round-N/
 *   node tools/shoot.mjs --only 07-pipboy,10-vats
 *   node tools/shoot.mjs --round 3 --size 1920x1080
 *   node tools/shoot.mjs --url http://127.0.0.1:5173
 *
 * WebGL runs on SwiftShader, so absolute framerate here is meaningless — the
 * report records draw calls and triangle counts instead, which are the numbers
 * that actually transfer to real hardware.
 */
import { chromium } from 'playwright';
import { mkdir, writeFile, readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHOTS } from './shots.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = { url: 'http://127.0.0.1:5173', size: '1600x900', only: null, round: null, timeout: 60000 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') args.url = argv[++i];
    else if (a === '--size') args.size = argv[++i];
    else if (a === '--only') args.only = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--round') args.round = argv[++i];
    else if (a === '--timeout') args.timeout = Number(argv[++i]);
    else if (a === '--dev') args.dev = true;
  }
  return args;
}

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function run(cmd, cmdArgs, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, cmdArgs, { cwd: ROOT, shell: process.platform === 'win32', ...opts });
    let out = '';
    p.stdout?.on('data', (d) => (out += d));
    p.stderr?.on('data', (d) => (out += d));
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}\n${out.slice(-3000)}`))));
    p.on('error', reject);
  });
}

/**
 * Capture must run against a frozen artefact. Feature agents edit the tree
 * continuously, and Vite's HMR will reload the page mid-shot — which silently
 * produces a capture of the boot screen instead of the game.
 */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Serve the built bundle ourselves rather than shelling out to `vite preview`.
 * Parsing another tool's stdout to learn whether it started is a flaky way to
 * gate a long capture run, and a stale process holding the port turns into a
 * confusing 60s timeout instead of an obvious error.
 */
async function startFrozenPreview(port) {
  console.log('[shoot] building production bundle (capture must be immune to HMR)...');
  await run('npm', ['run', 'build']);
  console.log('[shoot] build ok — serving dist/');

  const dist = path.join(ROOT, 'dist');
  const server = createServer(async (req, res) => {
    try {
      const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
      let file = path.join(dist, url === '/' ? 'index.html' : url);
      if (!file.startsWith(dist)) { res.writeHead(403).end(); return; }
      if (!existsSync(file)) file = path.join(dist, 'index.html'); // SPA fallback
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch (err) {
      res.writeHead(500).end(String(err.message));
    }
  });

  // Port 0 = let the OS assign a free one. A fixed port means one orphaned
  // process from a previous run blocks every future review.
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server;
}

async function nextRoundDir(explicit) {
  const base = path.join(ROOT, 'review');
  await mkdir(base, { recursive: true });
  if (explicit) {
    const dir = path.join(base, `round-${explicit}`);
    await mkdir(dir, { recursive: true });
    return { dir, round: Number(explicit) };
  }
  const entries = await readdir(base, { withFileTypes: true });
  const rounds = entries
    .filter((e) => e.isDirectory() && /^round-\d+$/.test(e.name))
    .map((e) => Number(e.name.slice(6)));
  const round = (rounds.length ? Math.max(...rounds) : 0) + 1;
  const dir = path.join(base, `round-${round}`);
  await mkdir(dir, { recursive: true });
  return { dir, round };
}

async function main() {
  const args = parseArgs(process.argv);
  const [width, height] = args.size.split('x').map(Number);
  const { dir, round } = await nextRoundDir(args.round);
  const shots = args.only ? SHOTS.filter((s) => args.only.includes(s.id)) : SHOTS;

  let previewServer = null;
  if (!args.dev) {
    previewServer = await startFrozenPreview();
    args.url = `http://127.0.0.1:${previewServer.address().port}`;
    console.log(`[shoot] serving frozen build at ${args.url}`);
  }

  console.log(`[shoot] round ${round} -> ${path.relative(ROOT, dir)}  (${shots.length} shots @ ${width}x${height})`);

  // Hardware ANGLE/D3D11, not SwiftShader. Software rasterisation takes ~3.6s
  // per composited frame here, which blows every screenshot timeout on a scene
  // this heavy — and makes the captured FPS meaningless. `node tools/gpucheck.mjs`
  // re-probes the available backends if this ever needs revisiting.
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-angle=d3d11',
      '--ignore-gpu-blocklist',
      '--enable-gpu',
      '--enable-webgl',
      '--disable-frame-rate-limit',
      '--disable-gpu-vsync',
      '--hide-scrollbars',
      '--mute-audio',
    ],
  });

  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();

  /** @type {Array<{level:string,text:string}>} */
  const consoleLog = [];
  /** Modules that haven't landed yet 404 by design — tracked, not counted as defects. */
  const missingModules = new Set();
  page.on('response', (res) => {
    if (res.status() === 404) missingModules.add(new URL(res.url()).pathname);
  });

  page.on('console', (m) => {
    const t = m.type();
    if (t !== 'error' && t !== 'warning') return;
    const text = m.text().slice(0, 500);
    // The manifest loader probes for optional modules; a 404 there is expected.
    if (/Failed to load resource.*404/.test(text)) return;
    if (/\[boot\] module unavailable/.test(text)) return;
    consoleLog.push({ level: t, text });
  });
  page.on('pageerror', (e) => consoleLog.push({ level: 'pageerror', text: String(e.message).slice(0, 800) }));

  const report = { round, url: args.url, size: args.size, capturedAt: new Date().toISOString(), shots: [], console: consoleLog };

  try {
    await page.goto(args.url, { waitUntil: 'domcontentloaded', timeout: args.timeout });

    // Wait for the engine to finish booting all modules.
    await page.waitForFunction('window.__ATOMFALL_READY__ === true', null, { timeout: args.timeout });
    await page.evaluate('window.__atomfallDismissBoot__ && window.__atomfallDismissBoot__()');

    // Refuse to capture the boot terminal. If this element is still painting,
    // every subsequent shot is worthless.
    await page.waitForFunction(
      `document.getElementById('boot') === null`,
      null,
      { timeout: 30000 }
    );
    await page.waitForTimeout(2000);

    const services = await page.evaluate('[...(window.__ATOMFALL__?.services.keys() ?? [])]');
    const hooks = await page.evaluate(
      `Object.keys(window).filter(k => k.startsWith('__') && k.endsWith('__') && typeof window[k] !== 'undefined')`
    );
    report.services = services;
    report.debugHooks = hooks;
    console.log(`[shoot] services online: ${services.join(', ') || '(none)'}`);

    for (const shot of shots) {
      process.stdout.write(`[shoot]   ${shot.id} ... `);
      const entry = { id: shot.id, title: shot.title, critique: shot.critique };
      try {
        // A setup that throws means the shot does not depict what it claims —
        // e.g. a renamed debug hook leaving "golden hour" as plain daylight.
        // That is a failed shot, not a footnote.
        if (shot.setup) {
          try {
            await page.evaluate(`(async () => { ${shot.setup} })()`);
          } catch (e) {
            entry.setupError = String(e.message).slice(0, 400);
          }
        }
        await page.waitForTimeout(shot.settle ?? 800);

        // Read after a completed frame — the engine resets info before each
        // render, so sampling mid-frame reports zeros.
        const metrics = await page.evaluate(`(async () => {
          const e = window.__ATOMFALL__;
          if (!e) return null;
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          const r = e.renderer.info.render;
          const m = e.renderer.info.memory;
          return { calls: r.calls, triangles: r.triangles, geometries: m.geometries,
                   textures: m.textures, programs: e.renderer.info.programs?.length ?? 0,
                   fps: Math.round(e.time.fps) };
        })()`);
        entry.metrics = metrics;

        const file = path.join(dir, `${shot.id}.png`);
        // SwiftShader can stall a compositor frame when the HUD has running CSS
        // animations. Retry with animations frozen rather than losing the shot.
        try {
          await page.screenshot({ path: file, type: 'png', timeout: 45000 });
        } catch {
          await page.screenshot({ path: file, type: 'png', timeout: 45000, animations: 'disabled' });
          entry.note = 'captured with CSS animations disabled after a compositor stall';
        }
        entry.file = path.relative(ROOT, file).replace(/\\/g, '/');
        console.log(`ok  (calls ${metrics?.calls ?? '?'}, tris ${metrics?.triangles ?? '?'})`);
      } catch (err) {
        entry.error = String(err.message).slice(0, 400);
        console.log(`FAILED: ${entry.error}`);
      }
      report.shots.push(entry);
    }
  } catch (err) {
    report.fatal = String(err.stack ?? err).slice(0, 2000);
    console.error(`[shoot] fatal: ${err.message}`);
  } finally {
    await browser.close();
    if (previewServer) await new Promise((r) => previewServer.close(r));
  }

  const errors = consoleLog.filter((c) => c.level !== 'warning');
  report.summary = {
    captured: report.shots.filter((s) => s.file).length,
    failed: report.shots.filter((s) => s.error).length,
    // Captured, but not depicting the state they are named after.
    invalid: report.shots.filter((s) => s.setupError).length,
    consoleErrors: errors.length,
    consoleWarnings: consoleLog.length - errors.length,
    peakDrawCalls: Math.max(0, ...report.shots.map((s) => s.metrics?.calls ?? 0)),
    peakTriangles: Math.max(0, ...report.shots.map((s) => s.metrics?.triangles ?? 0)),
  };
  report.missingModules = [...missingModules].sort();

  await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');

  const md = [
    `# ATOMFALL visual review — round ${round}`,
    ``,
    `Captured ${report.summary.captured}/${shots.length} shots at ${args.size} on ${report.capturedAt}.`,
    `Peak draw calls **${report.summary.peakDrawCalls}**, peak triangles **${report.summary.peakTriangles}**.`,
    `Console: **${report.summary.consoleErrors} errors**, ${report.summary.consoleWarnings} warnings.`,
    ``,
    `Services online: ${(report.services ?? []).join(', ') || '_none_'}`,
    ``,
    `## Shots`,
    ``,
    ...report.shots.map(
      (s) =>
        `### ${s.id} — ${s.title}\n\n` +
        (s.file ? `![${s.id}](${path.basename(s.file)})\n\n` : `_capture failed: ${s.error}_\n\n`) +
        `**Judge on:** ${s.critique}\n\n` +
        (s.metrics ? `draw calls ${s.metrics.calls} · triangles ${s.metrics.triangles} · textures ${s.metrics.textures}\n\n` : '') +
        (s.setupError
          ? `> **INVALID — DO NOT REVIEW THIS IMAGE.** Its setup threw, so it does not\n` +
            `> depict the state named above:\n> \`${s.setupError}\`\n\n`
          : '')
    ),
    ...(errors.length
      ? [`## Console errors`, ``, '```', ...errors.slice(0, 40).map((e) => `[${e.level}] ${e.text}`), '```']
      : []),
  ].join('\n');
  await writeFile(path.join(dir, 'REVIEW.md'), md, 'utf8');

  console.log(
    `[shoot] done — ${report.summary.captured} captured, ${report.summary.failed} failed, ` +
      `${report.summary.invalid} INVALID (setup threw), ` +
      `${report.summary.consoleErrors} console errors. Report: review/round-${round}/REVIEW.md`
  );
  for (const s of report.shots.filter((x) => x.setupError)) {
    console.log(`[shoot]   INVALID ${s.id}: ${s.setupError}`);
  }

  if (!existsSync(path.join(dir, 'report.json'))) process.exitCode = 1;
}

main();
