// Shared shader pieces: uniforms every material can read, the noise texture, haze, the two-step sun
// shadow, and the "does this exist in the current year" test that runs on the graphics card.
import * as THREE from 'three';

function noiseTexture() {
  // tiling value noise at four scales, one per channel
  const n = 256, data = new Uint8Array(n * n * 4);
  let s = 12345;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  [8, 24, 64, 256].forEach((f, ch) => {
    const acc = new Float32Array(n * n); let amp = 1;
    for (let o = 0; o < (ch === 3 ? 1 : 3); o++) {
      const g = Math.min(256, f << o), lat = new Float32Array(g * g).map(rnd);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const fx = x / n * g, fy = y / n * g, i = fx | 0, j = fy | 0;
        let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const a = lat[j * g + i], b = lat[j * g + (i + 1) % g], c = lat[((j + 1) % g) * g + i], d = lat[((j + 1) % g) * g + (i + 1) % g];
        acc[y * n + x] += amp * ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v);
      }
      amp *= 0.5;
    }
    let lo = 1e9, hi = -1e9;
    for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) data[i * 4 + ch] = (acc[i] - lo) / (hi - lo) * 255;
  });
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export const U = {
  uTime: { value: 0 },
  uYear: { value: 2025 },
  uEra: { value: 7 },                       // index into YEARS
  uNoise: { value: noiseTexture() },
  uSnow: { value: 0 },                      // 0..1 how white the ground and roofs are
  uSnowDepth: { value: 0 },                 // meters, for modules that want it
  uConf: { value: 0 },                      // 1 while the "how sure are we" overlay is on
  uNight: { value: 0 },                     // 0 day .. 1 night
  uSoot: { value: 0 },
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
  uLamp: { value: Array.from({ length: 16 }, () => new THREE.Vector4()) },   // the nearest street lamps: place and reach, see Sky.lamps
  uLampC: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) },
  uLampN: { value: 0 },
};

export const GLSL_NOISE = /* glsl */`
uniform sampler2D uNoise; uniform float uTime, uYear, uEra, uSnow, uConf, uNight, uSoot; uniform vec3 uSunW;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 h23(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// filtered box: how much of a pixel of width w around x lies in [a, b]
float bx(float x, float a, float b, float w){ w = max(w, 1e-5); return clamp((x - a) / w + .5, 0., 1.) - clamp((x - b) / w + .5, 0., 1.); }
float st(float x, float a, float w){ return clamp((x - a) / max(w, 1e-5) + .5, 0., 1.); }
vec3 confTint(vec3 c, float k){ // 0 documented, 1 inferred, 2 imagined
  vec3 t = k < .5 ? vec3(.10, .45, .30) : k < 1.5 ? vec3(.80, .55, .10) : vec3(.55, .25, .60);
  return mix(c, t * (.35 + dot(c, vec3(.5))), uConf * .72);
}
`;

// Collapse geometry that does not exist in uYear. Needs `attribute vec2 aLife` (from, to).
export const LIFE_PARS = 'attribute vec2 aLife; uniform float uYear;';
export const LIFE_KILL = 'if (uYear < aLife.x || uYear >= aLife.y) gl_Position = vec4(2., 2., 2., 1.);';

// The sun is two directional lights with one direction. The first gives light and has the sharp
// shadow map near the player. The second has no strength and only carries a wide, soft map.
function patchChunks() {
  const C = THREE.ShaderChunk;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    /#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/,
    /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight;
  directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if ( receiveShadow ) {
    vec3 sc0 = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
    vec2 e0 = abs( sc0.xy - .5 );
    float in0 = 1. - smoothstep( .44, .495, max( e0.x, e0.y ) );
    float s = 1.;
    #if NUM_DIR_LIGHT_SHADOWS > 1
    if ( in0 < 1. ) {
      DirectionalLightShadow w1 = directionalLightShadows[ 1 ];
      vec3 sc1 = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
      vec2 e1 = abs( sc1.xy - .5 );
      float in1 = 1. - smoothstep( .46, .499, max( e1.x, e1.y ) );
      s = mix( 1., getShadow( directionalShadowMap[ 1 ], w1.shadowMapSize, w1.shadowIntensity, w1.shadowBias, w1.shadowRadius, vDirectionalShadowCoord[ 1 ] ), in1 );
    }
    #endif
    if ( in0 > 0. ) {
      DirectionalLightShadow w0 = directionalLightShadows[ 0 ];
      s = mix( s, getShadow( directionalShadowMap[ 0 ], w0.shadowMapSize, w0.shadowIntensity, w0.shadowBias, w0.shadowRadius, vDirectionalShadowCoord[ 0 ] ), in0 );
    }
    directLight.color *= s;
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`);
  // Street lamps on walls, trees and anything else that stands up. Furniture draws the light on the ground.
  C.lights_pars_begin += '\nuniform vec4 uLamp[16]; uniform vec3 uLampC[16]; uniform int uLampN;\n';
  C.lights_fragment_begin += /* glsl */`
#ifdef STANDARD
  if ( uLampN > 0 ) {
    mat3 toW = transpose( mat3( viewMatrix ) ); vec3 lp = cameraPosition - toW * vViewPosition, ln = toW * geometryNormal, sum = vec3( 0. );
    float up = 1. - smoothstep( .6, .9, ln.y );
    if ( up > 0. ) for ( int i = 0; i < 16; i ++ ) {
      if ( i >= uLampN ) break;
      vec3 d = uLamp[ i ].xyz - lp; float r2 = dot( d, d ), R2 = uLamp[ i ].w * uLamp[ i ].w; if ( r2 > R2 ) continue;
      float f = 1. - r2 / R2; sum += uLampC[ i ] * f * f / ( 2.2 + r2 * .04 ) * max( dot( ln, d ) / sqrt( r2 + .01 ) * .8 + .2, 0. );
    }
    reflectedLight.directDiffuse += sum * up * BRDF_Lambert( material.diffuseColor );
  }
#endif`;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHaze;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vHaze = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vHaze;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    float hazeAmount( vec3 r, float dens ) {   // thinner with height, integrated along the ray
      float d = length( r );
      float k = r.y / 260.;
      float f = abs( k ) < .001 ? 1. : ( 1. - exp( -k ) ) / k;
      f *= exp( -max( cameraPosition.y - 30., 0. ) / 260. );
      return 1. - exp( -dens * d * clamp( f, 0., 3. ) );
    }
  #endif`;
  // Haze goes in before tone mapping, so it matches the sky. Its color rides on the second light.
  C.fog_fragment = '';
  C.opaque_fragment += `
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float hz = hazeAmount( vHaze, fogDensity );
    #else
      float hz = smoothstep( fogNear, fogFar, length( vHaze ) );
    #endif
    #if ( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) ) && NUM_DIR_LIGHTS > 1
      vec3 hzc = directionalLights[ 1 ].color + directionalLights[ 0 ].color * .05 * pow( max( dot( normalize( transpose( mat3( viewMatrix ) ) * directionalLights[ 0 ].direction ), normalize( vHaze ) ), 0. ), 8. );
    #else
      vec3 hzc = pow( fogColor, vec3( 2.2 ) );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, hzc, hz );
  #endif`;
}
patchChunks();

// Patch a built-in material. parts: {vPars, vMain (after begin_vertex), vEnd (after project_vertex),
// vNormal (after beginnormal_vertex), fPars, fColor (after color_fragment), fRough, fNormal, fSpec, fEmissive}
export function patch(mat, parts, uniforms = {}, key = '') {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    const v = (at, code) => { if (code) s.vertexShader = s.vertexShader.replace(`#include <${at}>`, `#include <${at}>\n${code}`); };
    const f = (at, code) => { if (code) s.fragmentShader = s.fragmentShader.replace(`#include <${at}>`, `#include <${at}>\n${code}`); };
    v('common', parts.vPars); v('beginnormal_vertex', parts.vNormal); v('begin_vertex', parts.vMain); v('fog_vertex', parts.vEnd);
    if (!s.vertexShader.includes('#include <fog_vertex>')) v('project_vertex', parts.vEnd);
    f('common', parts.fPars); f('color_fragment', parts.fColor); f('roughnessmap_fragment', parts.fRough);
    f('normal_fragment_maps', parts.fNormal); f('lights_physical_fragment', parts.fSpec); f('emissivemap_fragment', parts.fEmissive);
    f('alphatest_fragment', parts.fDiscard); f('aomap_fragment', parts.fAO);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
