// The vial: the shape the app's icon has (tools/vial.py), left somewhere bad for years.
import * as THREE from 'three'
import { NOISE } from './dirt.js'

const R = 0.74, WALL = 0.07, SHOULDER = 2.1, NECK = 2.5, TOP = 2.82, LEVEL = 1.58

/** Rounds the corners of a profile. Each point is [r, y, corner radius]. */
function fillet(points, steps = 8) {
  const out = []
  points.forEach(([r, y, c], i) => {
    const p = new THREE.Vector2(r, y)
    if (!c || i === 0 || i === points.length - 1) return out.push(p)
    const a = new THREE.Vector2(...points[i - 1]).sub(p), b = new THREE.Vector2(...points[i + 1]).sub(p)
    const k = Math.min(c, a.length() * 0.49, b.length() * 0.49)
    const p0 = p.clone().add(a.setLength(k)), p2 = p.clone().add(b.setLength(k))
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      out.push(new THREE.Vector2(
        p0.x * (1 - t) ** 2 + p.x * 2 * t * (1 - t) + p2.x * t * t,
        p0.y * (1 - t) ** 2 + p.y * 2 * t * (1 - t) + p2.y * t * t))
    }
  })
  return out
}

const lathe = (points, material) => new THREE.Mesh(new THREE.LatheGeometry(fillet(points), 128), material)

/** Lets `body` change a physical material's colour, roughness and slope from where it is on the vial. */
function dirty(material, noise, body) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vAt;
${NOISE}
// Askew and doubled, so the noise's own grid does not show.
float turned(vec2 p) {
  p = mat2(0.84, 0.54, -0.54, 0.84) * p;
  return noise(p) * 0.68 + noise(mat2(0.6, 1.9, -1.9, 0.6) * p + 5.1) * 0.32;
}
// Around the vial without a seam: two looks at the noise, mixed where one would wrap.
float around(float turn, float y, vec2 scale) {
  float a = turn * 6.0;
  return mix(turned(vec2(a, y) * scale), turned(vec2(a - 6.0, y) * scale), smoothstep(4.5, 6.0, a));
}
// Blood that ran down the outside: how thick it is here.
float runs(float turn, float y, float top) {
  float best = 0.0;
  for (int k = 0; k < 2; k++) {
    float count = k == 0 ? 13.0 : 29.0;
    float n = turn * count + (around(turn, y, vec2(2.0, 1.6)) - 0.5) * 0.55;
    vec4 r = random(vec2(mod(floor(n), count), 90.0 + float(k)));
    float end = top - (k == 0 ? 0.25 + r.g * 3.0 : 0.1 + r.g * r.g * 1.8);
    float x = abs(fract(n) - 0.5 + (r.b - 0.5) * 0.3);
    float width = mix(0.10, 0.30, r.a) * (0.75 + 0.45 * noise(vec2(r.b * 200.0, y * 3.0)));
    // Thin above, with a bead at the end of each.
    float up = (y - end) * 11.0, bead = width * 0.62;
    width *= 0.45 + 0.25 * smoothstep(0.0, 14.0, up);
    float line = (1.0 - x / width) * step(0.0, up);
    float ball = 1.0 - length(vec2(x / bead, up * (up < 0.0 ? 0.9 : 0.28)));
    float run = smoothstep(0.0, 0.75, max(line, ball));
    best = max(best, run * step(k == 0 ? 0.20 : 0.45, r.r));
  }
  return best;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float turn = atan(vAt.z, vAt.x) / 6.28319 + 0.5;
float rough = roughness, bump = 0.0, shine = 1.0;
${body}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 px = dFdx(vViewPosition), py = dFdy(vViewPosition);
  vec3 r1 = cross(py, normal), r2 = cross(normal, px);
  float det = dot(px, r1);
  vec3 g = sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2);
  normal = normalize(abs(det) * normal + g);
}`)
  }
  return material
}

export function makeVial(noise) {
  const vial = new THREE.Group()

  const outer = [[0, 0.05], [0.42, 0.05, 0.1], [0.5, 0, 0.06], [R, 0, 0.14], [R, SHOULDER, 0.42],
    [0.38, NECK - 0.1, 0.2], [0.38, NECK + 0.05, 0.05], [0.49, NECK + 0.09, 0.05], [0.49, TOP, 0.05], [0.27, TOP]]
  const inner = [[0.27, NECK - 0.1, 0.2], [R - WALL, SHOULDER - 0.05, 0.4], [R - WALL, 0.16, 0.2], [0, 0.13]]
  const glass = lathe([...outer, ...inner], new THREE.MeshPhysicalMaterial({
    color: 0xc9d0c4, roughness: 0.06, transmission: 1, ior: 1.5, thickness: 0.12,
    attenuationColor: 0xa9a68c, attenuationDistance: 1.2, specularIntensity: 1, envMapIntensity: 0.9,
  }))
  glass.renderOrder = 1
  vial.add(glass)

  const grip = R - WALL + 0.004
  const blood = lathe([[0, 0.135], [grip, 0.16, 0.2], [grip, LEVEL + 0.07], [grip - 0.03, LEVEL + 0.03, 0.02], [grip - 0.12, LEVEL, 0.06], [0, LEVEL - 0.005]],
    dirty(new THREE.MeshPhysicalMaterial({ color: 0x3a0204, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 0.9 }), noise, `
float thin = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5);
diffuseColor.rgb = mix(vec3(0.13, 0.0012, 0.0016), vec3(0.60, 0.014, 0.010), thin);
diffuseColor.rgb *= 0.7 + 0.6 * around(turn, vAt.y, vec2(1.3, 0.6));`))
  vial.add(blood)

  // The film it left on the inside, higher up.
  const film = lathe([[grip - 0.012, LEVEL + 0.03], [grip - 0.012, SHOULDER - 0.055, 0.4], [0.265, NECK - 0.1]],
    dirty(new THREE.MeshPhysicalMaterial({ transparent: true, side: THREE.DoubleSide, roughness: 0.25, depthWrite: false }), noise, `
float streak = around(turn, vAt.y * 0.35, vec2(4.0, 1.0)) * 0.6 + around(turn, vAt.y, vec2(9.0, 0.8)) * 0.4;
float hold = streak + mix(0.42, -0.05, smoothstep(${LEVEL.toFixed(2)}, 2.35, vAt.y));
diffuseColor = vec4(0.13, 0.002, 0.002, smoothstep(0.48, 0.70, hold) * 0.92);`))
  film.material.transparent = false
  film.material.alphaTest = 0.35
  film.material.alphaToCoverage = true
  vial.add(film)

  // Dust, fingers and dried blood on the outside.
  const coat = outer.slice(1, -1).map(([r, y, c]) => [r + 0.004, Math.max(y, 0.004), c])
  const grime = lathe(coat, dirty(new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, clearcoat: 0.3, clearcoatRoughness: 0.15, envMapIntensity: 0.6 }), noise, `
float fine = around(turn, vAt.y, vec2(24.0, 19.0)), finer = around(turn, vAt.y, vec2(61.0, 47.0));
float cloud = around(turn, vAt.y, vec2(1.7, 1.3)) * 0.42 + around(turn, vAt.y, vec2(4.6, 3.8)) * 0.30 + around(turn, vAt.y, vec2(11.0, 8.0)) * 0.16 + fine * 0.12;
float low = smoothstep(1.0, 0.0, vAt.y), high = smoothstep(1.7, 2.4, vAt.y);
float dust = smoothstep(0.50, 0.62, cloud + low * 0.20 + high * 0.10) * (0.45 + 0.75 * fine * finer * 2.0);
dust = max(dust, 0.10 * finer);
// Somebody held it: a few prints wiped through the dust.
for (int k = 0; k < 3; k++) {
  vec2 at = vec2(0.17 + float(k) * 0.018, 0.72 + float(k) * 0.27);
  vec2 d = vec2((turn - at.x) * 4.6, vAt.y - at.y) * mat2(0.95, 0.3, -0.3, 0.95);
  float l = length(d * vec2(1.0, 0.72));
  float ridge = 0.5 + 0.5 * sin(l * 210.0 + around(turn, vAt.y, vec2(9.0, 9.0)) * 7.0);
  float print = smoothstep(0.115, 0.095, l);
  dust = mix(dust, dust * 0.4 + 0.22 * ridge, print);
}
float scratch = smoothstep(0.985, 1.0, noise(vec2(vAt.y * 34.0 + turn * 90.0, turn * 9.0)));
float wet = runs(turn, vAt.y, 2.62);
// Spatter that dried where it hit.
float specks = 0.0;
for (int k = 0; k < 2; k++) {
  float s = k == 0 ? 7.0 : 17.0;
  vec2 g = vec2(turn * 4.65, vAt.y) * s;
  vec4 r = random(vec2(mod(floor(g.x), floor(4.65 * s)), floor(g.y)) + 130.0);
  specks = max(specks, smoothstep(0.0, 0.05, mix(0.03, 0.26, r.z * r.z) * step(0.62, r.w) - length(fract(g) - 0.5 - (r.xy - 0.5) * 0.5)));
}
float old = smoothstep(0.54, 0.62, around(turn, vAt.y * 0.8 + 20.0, vec2(3.0, 2.0)) * 0.7 + fine * 0.3 + low * 0.16) * 0.85;
old = max(old, specks);
vec3 dirt = mix(vec3(0.060, 0.047, 0.030), vec3(0.018, 0.013, 0.008), around(turn, vAt.y, vec2(7.0, 5.0)));
diffuseColor.rgb = mix(dirt, vec3(0.030, 0.0020, 0.0014), old);
diffuseColor.a = clamp(max(dust * 0.72, old * 0.92) + scratch * 0.1, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.0006, 0.0008), wet);
diffuseColor.a = max(diffuseColor.a, smoothstep(0.0, 0.5, wet) * 0.97);
rough = mix(mix(0.9, 0.4, old), 0.13, wet);
bump = wet * 0.018 + dust * 0.003 + specks * 0.004;`))
  grime.renderOrder = 2
  vial.add(grime)

  // The cap: steel that was black, then rusted, then bled on.
  const cap = lathe([[0, TOP + 0.13], [0.18, TOP + 0.13, 0.01], [0.2, TOP + 0.16, 0.02], [0.47, TOP + 0.16, 0.05],
    [0.55, TOP + 0.1, 0.05], [0.55, NECK + 0.12, 0.03], [0.52, NECK + 0.045, 0.04], [0.42, NECK + 0.03, 0.02], [0.42, NECK + 0.07]].reverse(),
  dirty(new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.4, clearcoat: 0.35, clearcoatRoughness: 0.25, envMapIntensity: 0.9 }), noise, `
float r1 = around(turn, vAt.y, vec2(4.0, 5.0)), r2 = around(turn, vAt.y, vec2(15.0, 13.0)), r3 = noise(vAt.xz * 11.0);
float rust = smoothstep(0.42, 0.66, r1 * 0.55 + r2 * 0.3 + r3 * 0.25);
float crimp = sin(turn * 6.28319 * 44.0) * smoothstep(2.74, 2.60, vAt.y);
diffuseColor.rgb = mix(vec3(0.045, 0.042, 0.043), mix(vec3(0.085, 0.030, 0.011), vec3(0.022, 0.010, 0.006), r2), rust);
metal = 1.0 - rust * 0.9;
rough = mix(0.34 + r2 * 0.2, 0.92, rust);
float wet = runs(turn, vAt.y, 3.2) * step(0.5, length(vAt.xz)) + smoothstep(0.52, 0.60, noise(vAt.xz * 5.0 + 8.0)) * step(2.9, vAt.y);
wet = clamp(wet, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.0006, 0.0008), wet);
metal = mix(metal, 0.0, wet);
rough = mix(rough, 0.12, wet);
bump = crimp * 0.006 + rust * r2 * 0.010 + wet * 0.014;`))
  const compile = cap.material.onBeforeCompile
  cap.material.onBeforeCompile = (s) => {
    compile(s)
    s.fragmentShader = s.fragmentShader
      .replace('shine = 1.0;', 'shine = 1.0, metal = 1.0;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal;')
  }
  vial.add(cap)

  const stopper = lathe([[0.262, NECK - 0.06], [0.262, TOP + 0.02], [0.45, TOP + 0.02]], new THREE.MeshStandardMaterial({ color: 0x0c0404, roughness: 0.7, side: THREE.DoubleSide }))
  const under = new THREE.Mesh(new THREE.CircleGeometry(0.262, 48).rotateX(Math.PI / 2).translate(0, NECK - 0.06, 0), stopper.material)
  vial.add(stopper, under)

  return { vial, glass }
}
