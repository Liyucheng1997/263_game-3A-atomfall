/**
 * Probe which WebGL backend headless Chromium can actually get on this machine.
 * SwiftShader cannot composite the full scene inside a screenshot timeout, so
 * knowing whether a hardware path exists decides how the review harness runs.
 */
import { chromium } from 'playwright';

const CONFIGS = {
  swiftshader: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  d3d11: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl'],
  gl: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-webgl'],
  default: ['--ignore-gpu-blocklist', '--enable-gpu'],
};

for (const [name, args] of Object.entries(CONFIGS)) {
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args });
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const info = await page.evaluate(() => {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return { ok: false, reason: 'no webgl context' };
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        ok: true,
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      };
    });

    // Time a screenshot with a non-trivial fragment load, which is what
    // actually times out in the real harness.
    let shotMs = null;
    if (info.ok) {
      await page.setContent(`<canvas id=c width=800 height=600></canvas><script>
        const gl = document.getElementById('c').getContext('webgl2');
        const vs = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(vs, '#version 300 es\\nin vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }'); gl.compileShader(vs);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(fs, '#version 300 es\\nprecision highp float; out vec4 o; void main(){ float a=0.; for(int i=0;i<600;i++){ a+=sin(float(i)+gl_FragCoord.x)*cos(float(i)+gl_FragCoord.y);} o=vec4(fract(a),0.3,0.5,1.); }');
        gl.compileShader(fs);
        const pr = gl.createProgram(); gl.attachShader(pr,vs); gl.attachShader(pr,fs); gl.linkProgram(pr); gl.useProgram(pr);
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
        function f(){ gl.drawArrays(gl.TRIANGLES,0,3); requestAnimationFrame(f); } f();
      <\/script>`);
      await page.waitForTimeout(500);
      const t0 = Date.now();
      try {
        await page.screenshot({ timeout: 20000 });
        shotMs = Date.now() - t0;
      } catch {
        shotMs = 'TIMEOUT >20s';
      }
    }
    console.log(`${name.padEnd(12)} ${info.ok ? `${info.renderer}` : info.reason}`);
    console.log(`${''.padEnd(12)} screenshot: ${shotMs}`);
  } catch (err) {
    console.log(`${name.padEnd(12)} launch failed: ${err.message.slice(0, 120)}`);
  } finally {
    await browser?.close();
  }
}
