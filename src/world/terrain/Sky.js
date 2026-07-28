import * as THREE from 'three';

/**
 * Sky dome.
 *
 * A horizon that fades to flat fog is the fastest way to make a big map feel
 * small, so the wasteland gets an actual sky: a three-stop vertical gradient,
 * a bright dust band sitting on the horizon, aerial-perspective glow around
 * the sun, and two layers of thin high cloud generated in the shader. It is
 * one draw call and no textures.
 *
 * RENDER owns time of day; it drives `setSun()` and the colour stops, and may
 * replace this entirely — the dome checks for an existing sky before adding.
 */

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w;      // force to the far plane
}
`;

const FRAG = /* glsl */`
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uSunSize;
uniform float uCloud;
uniform float uTime;

float hash( vec2 p ) {
  p = fract( p * vec2( 234.34, 435.345 ) );
  p += dot( p, p + 34.23 );
  return fract( p.x * p.y );
}
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = hash( i ), b = hash( i + vec2( 1.0, 0.0 ) );
  float c = hash( i + vec2( 0.0, 1.0 ) ), d = hash( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
float fbm( vec2 p ) {
  float s = 0.0, a = 0.5;
  for ( int i = 0; i < 5; i ++ ) { s += a * vnoise( p ); p *= 2.03; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize( vDir );
  float h = clamp( d.y, -1.0, 1.0 );

  // Vertical gradient: a tight bright band at the horizon, cool overhead.
  float t = pow( clamp( h, 0.0, 1.0 ), 0.55 );
  vec3 col = mix( uHorizon, uZenith, t );
  float band = exp( -abs( h ) * 11.0 );
  col = mix( col, uHaze, band * 0.72 );
  // Below the horizon fades into ground haze rather than showing sky.
  col = mix( col, uHaze * 0.82, clamp( -h * 3.0, 0.0, 1.0 ) );

  // Sun: a small hard disc in a wide warm scatter, which is what sells a
  // low, hazy, dusty afternoon.
  float sd = max( dot( d, normalize( uSunDir ) ), 0.0 );
  col += uSunColor * pow( sd, 380.0 ) * 3.4 * uSunSize;
  col += uSunColor * pow( sd, 9.0 ) * 0.42;
  col += uSunColor * pow( sd, 2.0 ) * 0.10;

  // Thin high cloud, sheared into bands and flattened toward the horizon.
  if ( h > -0.02 ) {
    vec2 uv = d.xz / max( 0.09, h + 0.09 );
    float c1 = fbm( uv * 0.55 + vec2( uTime * 0.004, uTime * 0.002 ) );
    float c2 = fbm( uv * 1.7 - vec2( uTime * 0.008, 0.0 ) );
    float cl = smoothstep( 0.48, 0.86, c1 * 0.7 + c2 * 0.4 );
    cl *= smoothstep( 0.0, 0.22, h );
    // Cloud picks up the sun on its underside.
    vec3 cc = mix( uHaze * 1.06, uSunColor * 1.25, pow( sd, 2.5 ) * 0.7 );
    col = mix( col, cc, cl * uCloud );
  }

  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createSky(scene, { radius = 3400 } = {}) {
  // If another module already installed a sky, do not fight it.
  const existing = scene.children.find((c) => /sky/i.test(c.name ?? ''));
  if (existing) return null;

  const uniforms = {
    uZenith: { value: new THREE.Color(0x4d6478).convertSRGBToLinear() },
    uHorizon: { value: new THREE.Color(0xa9a294).convertSRGBToLinear() },
    uHaze: { value: new THREE.Color(0xd6c4a2).convertSRGBToLinear() },
    uSunColor: { value: new THREE.Color(0xffd8a0).convertSRGBToLinear() },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.24, 0.8).normalize() },
    uSunSize: { value: 1.0 },
    uCloud: { value: 0.42 },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
  });
  mat.name = 'world:sky';

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 32, 20), mat);
  mesh.name = 'world:sky';
  mesh.frustumCulled = false;
  // Drawn after the opaque pass so the terrain rejects most of its pixels.
  mesh.renderOrder = 999;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);

  return {
    mesh,
    uniforms,
    setSun(dir, color) {
      uniforms.uSunDir.value.copy(dir).normalize();
      if (color) uniforms.uSunColor.value.copy(color);
    },
    setPalette({ zenith, horizon, haze }) {
      if (zenith) uniforms.uZenith.value.set(zenith).convertSRGBToLinear();
      if (horizon) uniforms.uHorizon.value.set(horizon).convertSRGBToLinear();
      if (haze) uniforms.uHaze.value.set(haze).convertSRGBToLinear();
    },
    update(t, cameraPos) {
      uniforms.uTime.value = t;
      // The dome rides with the camera so it never clips the far plane.
      mesh.position.set(cameraPos.x, 0, cameraPos.z);
      mesh.updateMatrix();
    },
    dispose() {
      mesh.geometry.dispose();
      mat.dispose();
      scene.remove(mesh);
    },
  };
}
