// Sky, sun, clouds, haze and shadows. Time of day is in clock hours; the date is a day in mid May.
import * as THREE from 'three';
import { U } from './shared.js';
import { MOODS, eraIndex } from './config.js';

export const skyUniforms = {
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uDisk: { value: new THREE.Color() },
  uSunS: { value: new THREE.Vector3(0, 1, 0) }, uCloud: { value: 0.4 }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() }, uStars: { value: 0 }, uDrift: { value: 0 },
};
// skyAt(direction, 1 for the visible dome with sun disk and clouds)
export const GLSL_SKY = /* glsl */`
uniform vec3 uZen, uHor, uGlow, uDisk, uSunS, uCloudLit, uCloudShade; uniform float uCloud, uStars, uDrift;
#ifndef NOISE_READY
uniform sampler2D uNoise;
#endif
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.), s = max(dot(d, uSunS), 0.);
  vec3 c = mix(uHor, uZen, 1. - pow(1. - h, 3.2)); c = mix(c, uHor, exp(-h * 9.) * .55);
  float low = exp(-h * 5.); c += uGlow * (pow(s, 5.) * .10 + pow(s, 40.) * .18) * (.4 + low) + uGlow * low * pow(s * .5 + .5, 3.) * .12; return c; }
vec3 skyAt(vec3 d, float full){
  vec3 c = skyBase(d);
  if (d.y > .015) {
    vec2 p = d.xz / (d.y + .12); vec2 q = p * .16 + vec2(uDrift, uDrift * .4);
    float a = texture2D(uNoise, q * .5).r * .55 + texture2D(uNoise, q * 1.3 + .3).g * .3 + texture2D(uNoise, q * 3.1).b * .15; a += (texture2D(uNoise, q * 7.).b - .5) * .07;
    float k = smoothstep(1. - uCloud * 1.05, 1. - uCloud * 1.05 + .22, a + .12); 
    vec2 tw = normalize(uSunS.xz + 1e-4) * .02; float b = texture2D(uNoise, (q + tw) * .5).r * .55 + texture2D(uNoise, (q + tw) * 1.3 + .3).g * .3 + texture2D(uNoise, (q + tw) * 3.1).b * .15;
    float lit = clamp(.62 + (a - b) * 5. - k * .28, 0., 1.); vec3 cc = mix(uCloudShade, uCloudLit, lit);
    c = mix(c, mix(cc, c, .12), k * smoothstep(.015, .16, d.y) * .94);
    if (full > .5) { float g = fract(sin(dot(floor(d.xz / (d.y + .3) * 160.), vec2(12.9898, 78.233))) * 43758.5453); c += uStars * step(.9975, g) * (1. - k) * .5; }
    if (full > .5) c += uDisk * smoothstep(.99985, .99993, dot(d, uSunS)) * (1. - k * .9);
  }
  return c; }
`;
const VS = 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }';

const lampColor = new THREE.Color();
export class Sky {
  constructor(renderer, scene, q) {
    this.r = renderer; this.scene = scene; this.q = q; this.tod = 15.5; this.year = 2025;
    const mk = (full) => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: full, fog: false, uniforms: { ...skyUniforms, uNoise: U.uNoise, uNight: U.uNight, uSnow: U.uSnow }, vertexShader: VS,
      fragmentShader: GLSL_SKY + (full ? 'varying vec3 vD; void main(){ gl_FragColor = vec4(skyAt(normalize(vD), 1.), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
        : 'uniform float uNight, uSnow; varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 g = (uHor * .55 + uGlow * .06) * mix(vec3(.42, .43, .33), vec3(.86, .92, 1.02), uSnow); vec3 c = d.y > 0. ? skyAt(d, 0.) : g; c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(1.03, 1., .96), .62 - .4 * uNight); c = mix(g, c, smoothstep(-.06, .04, d.y)); gl_FragColor = vec4(c, 1.); }') });
    const geo = new THREE.SphereGeometry(1, 48, 24);
    this.dome = new THREE.Mesh(geo, mk(true)); this.dome.frustumCulled = false; this.dome.renderOrder = 1000; this.dome.name = 'sky'; scene.add(this.dome);
    this.envScene = new THREE.Scene(); const e = new THREE.Mesh(geo, mk(false)); e.scale.setScalar(50); this.envScene.add(e);
    this.pm = new THREE.PMREMGenerator(renderer);
    scene.fog = new THREE.FogExp2(0xc0d0dc, 0.0002);
    // See js/shared.js: light one shines and has the sharp shadows, light two only carries the wide ones
    const s = this.sun = new THREE.DirectionalLight(0xffffff, 3), w = this.wide = new THREE.DirectionalLight(0xffffff, 1);
    s.castShadow = true; s.shadow.mapSize.setScalar(q.shadow); s.shadow.bias = -0.0002; s.shadow.normalBias = 0.035;
    w.castShadow = q.wide > 0; if (q.wide) { w.shadow.mapSize.setScalar(q.wide); w.shadow.bias = -0.0006; w.shadow.normalBias = 0.5; w.shadow.autoUpdate = false; }
    scene.add(s, s.target, w, w.target);
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.center = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3();
  }
  // Sun position for Boston in mid May; clock noon is about 12:40 by the sun
  sunDir(h, out) { const lat = 42.35 * Math.PI / 180, dec = (this.winter ? this.winter.dec : 18.5) * Math.PI / 180, H = (h - (this.winter ? this.winter.noon : 12.68)) * Math.PI / 12 /* snow.js: winter sun */, sinE = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H); const e = -Math.cos(dec) * Math.sin(H), n = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H); return out.set(e, sinE, -n).normalize(); }
  set(tod, year) {
    this.tod = tod; this.year = year; const m = this.winter ? this.winter.mood(MOODS[year]) : MOODS[year] /* snow.js: winter air */, u = skyUniforms, d = this.sunDir(tod, new THREE.Vector3());
    const el = Math.asin(d.y) * 180 / Math.PI, day = THREE.MathUtils.smoothstep(el, -8, 6), dim = [0.78, 0.82, 0.92, 1, 1, 1, 1, 1][eraIndex(year)], high = THREE.MathUtils.smoothstep(el, 2, 28), night = 1 - THREE.MathUtils.smoothstep(el, -8, 2);
    u.uSunS.value.copy(d); this.night = night; U.uNight.value = 1 - THREE.MathUtils.smoothstep(el, -4, 7);
    const lin = (h) => new THREE.Color(h), sunC = lin(m.sun).lerp(new THREE.Color(1, 0.36, 0.1), (1 - high) * 0.75);
    const zen = lin(m.zenith).multiplyScalar(1.15).lerp(new THREE.Color(0.42, 0.52, 0.6), 0.16).lerp(new THREE.Color(0.10, 0.13, 0.27), (1 - high) * 0.55).multiplyScalar(0.06 + 0.94 * day).lerp(new THREE.Color(0.030, 0.052, 0.125).multiplyScalar(dim), night);
    const hor = lin(m.tint).multiplyScalar(1.12).lerp(new THREE.Color(0.80, 0.47, 0.30), (1 - high) * 0.5).multiplyScalar(0.04 + 0.96 * day).lerp(new THREE.Color(0.085, 0.115, 0.205).multiplyScalar(dim), night);
    u.uZen.value.copy(zen); u.uHor.value.copy(hor); u.uGlow.value.copy(sunC).multiplyScalar(2.2 * day); u.uDisk.value.copy(sunC).multiplyScalar(40 * day);
    u.uCloud.value = m.cloud; u.uStars.value = night; u.uCloudLit.value.copy(sunC).lerp(new THREE.Color(1, 1, 1), 0.45).multiplyScalar(1.25 * day + 0.012); u.uCloudShade.value.copy(hor).lerp(zen, 0.35).multiplyScalar(0.8);
    this.dir.copy(d); if (el < -3) this.dir.set(-0.4, 0.62, 0.5).normalize(); else if (d.y < 0.05) { this.dir.y = 0.05; this.dir.normalize(); } // moon
    U.uSunW.value.copy(this.dir);
    this.sun.color.copy(el < -3 ? new THREE.Color(0.42, 0.55, 0.9) : sunC); this.sun.intensity = el < -3 ? 1.5 * dim * THREE.MathUtils.smoothstep(-el, 3, 9) : 3.9 * THREE.MathUtils.smoothstep(el, -3, 16);
    this.wide.color.copy(hor).lerp(zen, 0.12); this.wide.intensity = 1; // carries the haze color
    if (this.winter) this.winter.light(this, u); // snow.js: a storm hides the sun
    this.scene.fog.color.copy(this.wide.color); this.scene.fog.density = m.fog * (1 + (1 - high) * 0.4); U.uSoot.value = m.soot;
    const old = this.scene.environment && this.env; this.env = this.pm.fromScene(this.envScene, 0, 0.1, 100); this.scene.environment = this.env.texture; if (old) old.dispose();
    this.scene.environmentIntensity = 1.3 + 0.9 * (1 - THREE.MathUtils.smoothstep(el, 0, 14)); /* eyes get used to the dark */ this.right.set(0, 0, 0); this.center.x = 1e9;
  }
  // keep the shadow maps around what the player sees. size = half width of the sharp map in meters
  follow(cam, focus, size) {
    this.dome.position.copy(cam.position);
    const d = this.dir; if (this.right.lengthSq() === 0) { this.right.set(-d.z, 0, d.x).normalize(); this.up.crossVectors(d, this.right).normalize(); }
    const place = (l, half, c) => { const sc = l.shadow.camera, t = 2 * half / l.shadow.mapSize.x; if (sc.right !== half) { sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half; sc.near = 1; sc.far = 900 + half; sc.updateProjectionMatrix(); }
      sc.up.copy(this.up); const a = Math.round(c.dot(this.right) / t) * t, b = Math.round(c.dot(this.up) / t) * t, e = c.dot(d); const p = l.target.position; p.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(d, e); l.position.copy(p).addScaledVector(d, 450 + half * 0.5); l.updateMatrixWorld(); l.target.updateMatrixWorld(); };
    this.sun.shadow.normalBias = 0.02 + size * 0.0006; place(this.sun, size, focus);
    if (this.q.wide) { const half = Math.max(420, size * 4); if (this.center.distanceTo(focus) > half * 0.18 || this.refresh > 0) { if (this.refresh > 0) this.refresh--; this.center.copy(focus); place(this.wide, half, focus); this.wide.shadow.needsUpdate = true; } else { this.wide.position.copy(this.wide.target.position).addScaledVector(d, 450 + half * 0.5); } }
  }
  // the street lamps nearest the player, for light on walls. list: [{x, y, z, r, s, col}]
  lamps(list, x, z) {
    const n = Math.min(this.q.wide ? 16 : 8, list.length), near = list.map((l) => [Math.hypot(l.x - x, l.z - z), l]).sort((a, b) => a[0] - b[0]), edge = near.length > n ? near[n][0] : 1e9;
    for (let i = 0; i < n; i++) { const [d, l] = near[i]; U.uLamp.value[i].set(l.x, l.y, l.z, l.r * 2.2); const c = lampColor.set(l.col), k = l.s * 11 * this.lampOn * (1 - THREE.MathUtils.smoothstep(d, edge * 0.75, edge)); U.uLampC.value[i].set(c.r * k, c.g * k, c.b * k); }
    U.uLampN.value = n;
  }
  get lampOn() { return THREE.MathUtils.smoothstep(U.uNight.value, 0.3, 0.8); }
  touch() { this.refresh = 1; }  // something big changed: redraw the wide shadow map
}
