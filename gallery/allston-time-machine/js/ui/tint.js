// "How sure?" for things that do not color themselves: traffic, people, animals, transit, boats and what the
// player rides. Each material gets one extra shader line, added the first time the overlay is turned on.
const U = { value: 0 }, done = new WeakSet(), SKIP = new Set(['sky', 'river', 'river-surface', 'trees', 'roads', 'buildings', 'fields']);
const TONE = { i: 'vec3(.80,.55,.10)', m: 'vec3(.55,.25,.60)' };
function dye(m, k) {
  if (done.has(m)) return; done.add(m); if (!/^Mesh(Standard|Physical|Lambert|Phong)Material$/.test(m.type)) return; const key = m.customProgramCacheKey ? m.customProgramCacheKey() : ''; if (/^terrain/.test(key)) return; const old = m.onBeforeCompile;
  m.onBeforeCompile = function (s, r) { if (old) old.call(this, s, r); if (/uConf\s*>/.test(s.fragmentShader)) return; s.uniforms.uConfUi = U; s.fragmentShader = 'uniform float uConfUi;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `if (uConfUi > 0.) outgoingLight = mix(outgoingLight, ${TONE[k]} * (.35 + dot(outgoingLight, vec3(.5))), .72);\n#include <opaque_fragment>`); };
  m.customProgramCacheKey = () => key + '|conf-' + k; m.needsUpdate = true;
}
export function tint(G, on) {
  U.value = on ? 1 : 0; if (!on) return;
  for (const o of G.scene.children) if (!SKIP.has(o.name) && !o.isLight && !o.isCamera) { const k = /^transit/.test(o.name) ? 'i' : 'm'; o.traverse((q) => { if (q.material) for (const m of [].concat(q.material)) dye(m, k); }); }
}
