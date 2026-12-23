// The Charles and the ponds: ripples, depth color by the bank, sun glitter, and a mirror image of
// the banks when the player is close enough to see it.
import * as THREE from 'three';
import { U } from './shared.js';
import { GLSL_SKY, skyUniforms } from './sky.js';

export class Water {
  constructor(scene, terrain, q) {
    this.scene = scene; this.t = terrain; this.q = q; this.ponds = new THREE.Group(); scene.add(this.ponds);
    this.un = { ...skyUniforms, uNoise: U.uNoise, uTime: U.uTime, uSunW: U.uSunW, uH: { value: null }, uGrid: { value: new THREE.Vector4() }, uDim: { value: new THREE.Vector4() }, uMir: { value: null }, uMirOn: { value: 0 }, uMirM: { value: new THREE.Matrix4() }, uFogC: { value: new THREE.Color() }, uFogD: { value: 0 }, uSunC: { value: new THREE.Color() }, uTidal: { value: 0 }, uSnowW: U.uSnow };
    this.mat = this.material(1); this.pondMat = this.material(0);
    const g = new THREE.PlaneGeometry(26000, 26000).rotateX(-Math.PI / 2); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.name = 'river'; this.mesh.position.set((terrain.x0 + terrain.x1) / 2, terrain.waterY, (terrain.z0 + terrain.z1) / 2); this.mesh.frustumCulled = false; scene.add(this.mesh);
    if (q.mirror) { this.rt = new THREE.WebGLRenderTarget(q.mirror, q.mirror / 2, { type: THREE.HalfFloatType, samples: 0 }); this.cam = new THREE.PerspectiveCamera(); this.un.uMir.value = this.rt.texture; }
  }
  material(river) {
    return new THREE.ShaderMaterial({ uniforms: this.un, vertexShader: 'varying vec3 vW; varying vec4 vM; uniform mat4 uMirM; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vM = uMirM * w; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: GLSL_SKY + `#define RIVER ${river}\n` + /* glsl */`
      varying vec3 vW; varying vec4 vM; uniform float uTime, uMirOn, uFogD, uTidal, uSnowW; uniform vec3 uSunW, uFogC, uSunC; uniform sampler2D uH, uMir; uniform vec4 uGrid, uDim;
      void main(){
        vec2 p = vW.xz; vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
        float depth = 1.5;
        #if RIVER
          vec2 q = (p - uGrid.xy) / uGrid.z; if (q.x > 0. && q.y > 0. && q.x < uDim.x && q.y < uDim.y) depth = vW.y - texture2D(uH, (q + .5) / uDim.xy).r; else if (q.y > uDim.y || q.x < 0.) discard;
        #endif
        float t = uTime; vec2 w = vec2(.8, .3);
        vec2 n = (texture2D(uNoise, p / 31. + w * t * .013).rg - .5) * .55 + (texture2D(uNoise, p.yx / 11. - w * t * .022).gb - .5) * .5 + (texture2D(uNoise, p / 3.3 + w.yx * t * .05).gb - .5) * .45 + (texture2D(uNoise, p.yx / .9 - w * t * .11).bg - .5) * .28 * exp(-dist / 40.);
        float gust = .45 + .9 * texture2D(uNoise, p / 420. + t * .002).r; float fl = 1. / (1. + dist * .0035); n *= .30 * gust * fl * smoothstep(-.1, .8, depth);
        vec3 N = normalize(vec3(n.x, 1., n.y)); vec3 r = reflect(v, N); r.y = abs(r.y) + .01;
        float cs = max(dot(-v, N), 0.); float F = .02 + .98 * pow(1. - cs, 5.); F = min(F, .92);
        vec3 refl = skyAt(normalize(r), 0.);
        if (uMirOn > .5) { vec2 m = vM.xy / vM.w * .5 + .5; m += n * vec2(.35, .55) * min(1., 14. / dist + .25); vec4 k = texture2D(uMir, clamp(m, .002, .998)); refl = mix(refl, k.rgb, k.a); }
        float d = 1. - exp(-max(depth, 0.) * 1.1); vec3 light = uHor * .55 + uSunC * max(uSunW.y, 0.) * .16;
        vec3 body = mix(vec3(.15, .125, .07), vec3(.028, .05, .042), d) * light; if (uTidal > .5) body = mix(body, vec3(.10, .095, .06) * light, .35);
        vec3 c = mix(body, refl, F); float s = max(dot(normalize(r), uSunW), 0.); c += uSunC * (pow(s, 700.) * 9. + pow(s, 90.) * .22) * F * 3.;
        float lap = smoothstep(.10, .0, abs(depth - .05 - .03 * sin(t * .8 + p.x * .3 + p.y * .2))) * texture2D(uNoise, p / 2.3 + t * .01).b; c = mix(c, light * .8, lap * .35);
        float ice = smoothstep(.55, .8, uSnowW + (texture2D(uNoise, p / 60.).r - .5) * .4); c = mix(c, vec3(.72, .78, .85) * light * 1.3, ice * .9);
        float ky = v.y * dist / 260.; float hf = abs(ky) < .001 ? 1. : (1. - exp(-ky)) / ky; hf *= exp(-max(cameraPosition.y - 30., 0.) / 260.); c = mix(c, uFogC, 1. - exp(-uFogD * dist * clamp(hf, 0., 3.)));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  }
  setYear(era) { // era = one entry of water.json
    this.un.uH.value = this.t.tex; this.un.uGrid.value.copy(this.t.uniforms.uGrid.value); this.un.uDim.value.copy(this.t.uniforms.uDim.value); this.un.uTidal.value = era && era.tidal ? 1 : 0;
    for (const m of this.ponds.children) m.geometry.dispose(); this.ponds.clear();
  }
  addPond(ring, y) { const s = new THREE.Shape(); for (let i = 0; i < ring.length; i += 2) i ? s.lineTo(ring[i], -ring[i + 1]) : s.moveTo(ring[i], -ring[i + 1]); const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, this.pondMat); m.position.y = y; this.ponds.add(m); }
  // draw the mirrored view. hide = objects that should not be in it
  mirror(renderer, camera, hide) {
    const u = this.un, sky = this.scene.fog; u.uFogC.value.copy(sky.color); u.uFogD.value = sky.density;
    const h = camera.position.y - this.t.waterY; let on = !!this.rt && h > 0.05 && h < 60 && this.near(camera) ; u.uMirOn.value = on ? 1 : 0; if (!on) return 0;
    const c = this.cam; c.copy(camera, false); c.layers.mask = camera.layers.mask; // reflect the camera in the plane y = waterY
    const e = camera.matrixWorld.elements, f = new THREE.Vector3(-e[8], e[9], -e[10]), up = new THREE.Vector3(e[4], -e[5], e[6]); c.position.set(camera.position.x, 2 * this.t.waterY - camera.position.y, camera.position.z); c.up.copy(up); c.lookAt(c.position.clone().add(f)); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.far = 1100; c.near = camera.near; c.fov = camera.fov; c.aspect = camera.aspect; c.updateProjectionMatrix(); u.uMirM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    // tilt the near plane onto the water, so nothing below the surface shows up in the mirror
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.t.waterY + 0.05).applyMatrix4(c.matrixWorldInverse), P = c.projectionMatrix.elements, k = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), qv = new THREE.Vector4((Math.sign(k.x) + P[8]) / P[0], (Math.sign(k.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); k.multiplyScalar(2 / k.dot(qv)); P[2] = k.x; P[6] = k.y; P[10] = k.z + 1; P[14] = k.w;
    const vis = hide.map((o) => o.visible), au = renderer.shadowMap.autoUpdate, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    // the tilted near plane leaves no far plane, so distant tiles are put away by hand
    const away = []; for (const g of this.scene.children) if (/^(buildings|trees)/.test(g.name)) g.traverse((o) => { const s = o.isInstancedMesh ? o.boundingSphere : o.geometry && o.geometry.boundingSphere; if (o.visible && s && Math.hypot(s.center.x - camera.position.x, s.center.z - camera.position.z) - s.radius > 900) { o.visible = false; away.push(o); } });
    hide.forEach((o) => { o.visible = false; }); renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0); renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c); const calls = renderer.info.render.calls; renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = au; renderer.setClearColor(cc, ca); hide.forEach((o, i) => { o.visible = vis[i]; }); for (const o of away) o.visible = true; return calls;
  }
  near(cam) { // is there river within 260 m, in the direction the camera looks
    const p = cam.position, k = Math.round(p.x / 20) + ',' + Math.round(p.z / 20) + ',' + this.t.waterY; if (k !== this.lastK || --this.lastN < 0) { this.lastK = k; this.lastN = 120; const L = this.lastV = []; for (let a = 0; a < 32; a++) for (const r of [0, 20, 40, 70, 100, 140, 180, 220, 260]) { const x = p.x + Math.cos(a / 16 * Math.PI) * r, z = p.z + Math.sin(a / 16 * Math.PI) * r; if (this.t.height(x, z) < this.t.waterY - 0.05) L.push(x, z); } }
    const L = this.lastV, e = cam.matrixWorldInverse.elements, tx = Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 1.25; for (let i = 0; i < L.length; i += 2) { const dx = L[i], y = this.t.waterY, z = L[i + 1], w = -(e[2] * dx + e[6] * y + e[10] * z + e[14]), q = e[0] * dx + e[4] * y + e[8] * z + e[12]; if (w > -25 && Math.abs(q) < Math.max(w, 0) * tx + 45) return true; } return false;
  }
}
