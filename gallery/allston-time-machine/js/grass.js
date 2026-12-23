// Grass and weeds around the player. One draw call; the graphics card places every tuft from the
// ground height and ground cover maps, so lawns are short, meadows are tall and streets are bare.
import * as THREE from 'three';
import { patch } from './shared.js';

export class Grass {
  constructor(scene, terrain, count) {
    const side = Math.floor(Math.sqrt(count)), n = side * side, R = 22, g = new THREE.InstancedBufferGeometry(), P = [], I = []; let s = 7; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let b = 0; b < 5; b++) { const a = r() * 6.28, d = r() * 0.09, x = Math.cos(a * 3) * d, z = Math.sin(a * 3) * d, w = 0.007 + r() * 0.006, h = 0.6 + r() * 0.5, bx = (r() - 0.5) * 0.35, bz = (r() - 0.5) * 0.35, c = Math.cos(a) * w, q = Math.sin(a) * w, k = P.length / 3; P.push(x - c, 0, z - q, x + c, 0, z + q, x - c * 0.7 + bx * 0.35, h * 0.55, z - q * 0.7 + bz * 0.35, x + c * 0.7 + bx * 0.35, h * 0.55, z + q * 0.7 + bz * 0.35, x + bx, h, z + bz); I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const cell = new Float32Array(n * 2); for (let i = 0; i < n; i++) { cell[i * 2] = i % side; cell[i * 2 + 1] = Math.floor(i / side); } g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); g.instanceCount = n;
    this.u = { uH: terrain.uniforms.uH, uCover: terrain.uniforms.uCover, uGrid: terrain.uniforms.uGrid, uTint: terrain.uniforms.uTint, uDim: terrain.uniforms.uDim, uWaterY: terrain.uniforms.uWaterY, uC: { value: new THREE.Vector2() }, uR: { value: new THREE.Vector2(R, side) } };
    const m = patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), {
      vPars: `attribute vec2 aCell; uniform sampler2D uH, uCover, uTint; uniform vec4 uGrid, uDim; uniform vec2 uC, uR; uniform float uTime, uWaterY, uSnow; varying vec3 vG;
        float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
      vNormal: 'objectNormal = vec3(0., 1., 0.);',
      vMain: `{ float st = 2. * uR.x / uR.y; vec2 id = aCell + uR.y * floor((uC / st - aCell) / uR.y + .5); vec2 rnd = vec2(hh(id), hh(id + 71.3)); vec2 w = (id + rnd) * st; float d = distance(w, uC);
        vec3 k = texture2D(uCover, (w - uGrid.xy) / uDim.zw).rgb; float y = texture2D(uH, ((w - uGrid.xy) / uGrid.z + .5) / uDim.xy).r;
        float marsh = smoothstep(.4, .7, min(k.g, k.b)), mead = smoothstep(.35, .75, k.g) * (1. - marsh), bare = max(smoothstep(.25, .5, k.r), smoothstep(.45, .75, k.b) * (1. - marsh) * .85); float r3 = hh(id + 9.1);
        float h = mix(mix(.055, .34, mead), 1.1, marsh) * (.55 + .9 * r3); h *= 1. - bare; h *= 1. - smoothstep(uR.x * .6, uR.x * .98, d); h *= step(uWaterY + .1, y) * (1. - smoothstep(.1, .5, uSnow)); float a = rnd.x * 6.28; mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
        vec3 q = position; q.xz = rot * q.xz * (1. + mead * 1.4 + marsh * 2.); q.xz *= mix(.9, 1.6, smoothstep(4., 20., d)); float sway = sin(uTime * 1.6 + w.x * .5 + w.y * .35) * .12 + sin(uTime * 3.1 + w.x * 1.7) * .04; q.xz += vec2(.8, .5) * sway * position.y * position.y * h; q.y *= h;
        if (h < .012) q = vec3(0.); transformed = vec3(w.x, y - .01, w.y) + q; vec3 lo = mix(vec3(.07, .115, .025), vec3(.12, .13, .045), mead), hi = mix(vec3(.19, .275, .07), vec3(.33, .33, .12), mead * r3); hi = mix(hi, vec3(.36, .31, .14), marsh); vG = mix(lo, hi, position.y * (.7 + .4 * rnd.y)) * texture2D(uTint, (w - uGrid.xy) / uDim.zw).rgb * 2.; }`,
      fPars: 'varying vec3 vG;', fColor: 'diffuseColor.rgb = vG;', fNormal: 'normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);', fSpec: 'material.specularColor = vec3(.02);',
    }, this.u, 'grass');
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.name = 'grass'; this.mesh.matrixAutoUpdate = false; scene.add(this.mesh);
  }
  update(cam, high) { this.mesh.visible = high < 14; const e = cam.matrixWorld.elements; this.u.uC.value.set(cam.position.x - e[8] * 17, cam.position.z - e[10] * 17); }
}
