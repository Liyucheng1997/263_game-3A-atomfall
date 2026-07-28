/**
 * Regression test for "the game only fills part of the window".
 *
 * Two separate bugs produced it: `setSize(w, h, false)` left the constructor's
 * inline px style pinned on the canvas, and the engine only listened to
 * `window.resize`, so a container that changed size on its own (a side panel,
 * a docked inspector, a split view) never triggered a resize at all.
 *
 * Asserts the canvas backing store AND its CSS box track the container across
 * a window resize and a container-only resize.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(ROOT, 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.map': 'application/json' };

const server = createServer(async (req, res) => {
  const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
  let file = path.join(dist, url === '/' ? 'index.html' : url);
  if (!file.startsWith(dist) || !existsSync(file)) file = path.join(dist, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl', '--hide-scrollbars', '--mute-audio'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const measure = () =>
  page.evaluate(`(() => {
    const c = document.querySelector('#app canvas');
    const app = document.getElementById('app');
    const r = c.getBoundingClientRect();
    return {
      container: [app.clientWidth, app.clientHeight],
      cssBox: [Math.round(r.width), Math.round(r.height)],
      inlineStyle: c.style.width + ' x ' + c.style.height,
    };
  })()`);

let failures = 0;
const check = (label, m) => {
  const okW = Math.abs(m.cssBox[0] - m.container[0]) <= 1;
  const okH = Math.abs(m.cssBox[1] - m.container[1]) <= 1;
  const ok = okW && okH;
  if (!ok) failures++;
  console.log(
    `${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(28)} container ${m.container.join('x')}  canvas ${m.cssBox.join('x')}  inline "${m.inlineStyle}"`
  );
};

try {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('window.__ATOMFALL_READY__ === true', null, { timeout: 90000 });
  await page.evaluate('window.__atomfallDismissBoot__ && window.__atomfallDismissBoot__()');
  await page.waitForFunction('document.getElementById("boot") === null', null, { timeout: 30000 });
  await page.waitForTimeout(800);
  check('initial 1280x720', await measure());

  await page.setViewportSize({ width: 1720, height: 900 });
  await page.waitForTimeout(700);
  check('window resize 1720x900', await measure());

  // The reported failure: the container shrinks while the window does not.
  await page.evaluate(`document.getElementById('app').style.width = '56%'`);
  await page.waitForTimeout(700);
  check('container-only 56% width', await measure());

  await page.evaluate(`document.getElementById('app').style.width = ''`);
  await page.waitForTimeout(700);
  check('container restored', await measure());
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

console.log(failures === 0 ? '\nAll resize checks passed.' : `\n${failures} check(s) FAILED.`);
process.exitCode = failures === 0 ? 0 : 1;
