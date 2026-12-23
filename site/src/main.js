// One room, one vial. Everything is made here; nothing is loaded but the font.
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { NOISE, SURFACE, TILES } from './dirt.js'
import { makeVial } from './vial.js'

const canvas = document.getElementById('room')
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
// For public/still.jpg, the picture that is shared: /?still draws one moment, without the words.
const fixed = new URLSearchParams(location.search).has('still')

try {
  start()
} catch (e) {
  console.warn(e)
  document.body.classList.add('still')
}

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: fixed })
  renderer.toneMapping = THREE.NoToneMapping
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x010101)
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 60)

  // ---- What everything shares

  const random = new Uint8Array(256 * 256 * 4)
  let seed = 7
  for (let i = 0; i < random.length; i++) { seed = (seed * 16807) % 2147483647; random[i] = seed >> 8 & 255 }
  const noise = new THREE.DataTexture(random, 256, 256)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = noise.minFilter = THREE.LinearFilter
  noise.needsUpdate = true

  const lampAt = new THREE.Vector3(0.9, 6.4, 1.9)
  const shared = {
    uNoise: { value: noise },
    uTime: { value: 0 },
    uSpread: { value: 2 },
    // How bright the panels are: less in the floor than in the glass.
    uSeen: { value: 0.6 },
    uLamp: { value: 1 },
    uLampAt: { value: lampAt },
    uDrops: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0)) },
  }

  // ---- Light. Panels nobody sees except in the glass and in the blood, as in the icon.

  const panels = new THREE.Group()
  const panel = (at, w, h, strength, color) => {
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      uniforms: { c: { value: new THREE.Color(...color).multiplyScalar(strength) }, uLamp: shared.uLamp, uSeen: shared.uSeen },
      vertexShader: 'varying vec2 v; void main() { v = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 c; uniform float uLamp, uSeen; varying vec2 v; void main() { vec2 e = smoothstep(1.0, 0.1, abs(v)); gl_FragColor = vec4(c * uSeen * e.x * e.y * mix(0.6, 1.0, uLamp), 1.0); }',
    })
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m)
    p.position.set(...at)
    p.lookAt(0, 1.4, 0)
    panels.add(p)
  }
  panel([-3.7, 2.6, -2.2], 1.2, 6.5, 15, [0.80, 0.92, 1.0])
  panel([3.6, 2.4, -2.6], 0.8, 6.5, 10, [1.0, 0.80, 0.70])
  panel([0.4, 0.6, -4.4], 3.6, 2.4, 4, [1.0, 0.10, 0.06])
  panel([-2.9, 4.4, 3.8], 1.2, 3.6, 5, [0.95, 0.97, 1.0])
  panel([0.9, 7.0, 1.4], 2.2, 1.0, 14, [1.0, 0.86, 0.70])

  const pmrem = new THREE.PMREMGenerator(renderer)
  const surroundings = new THREE.Scene()
  surroundings.background = new THREE.Color(0.006, 0.005, 0.006)
  surroundings.add(panels)
  scene.environment = pmrem.fromScene(surroundings, 0.01, 0.1, 40).texture
  pmrem.dispose()
  shared.uSeen.value = 0.11

  const lamp = new THREE.SpotLight(0xffdcb4, 0, 14, 0.62, 0.9, 1.6)
  lamp.position.copy(lampAt)
  lamp.target.position.set(0, 0.8, 0)
  scene.add(lamp, lamp.target)

  // ---- The vial

  const { vial, glass } = makeVial(noise)
  vial.rotation.set(0, 2.3, 0)
  scene.add(vial)
  // In the floor it may be simpler.
  const plain = new THREE.MeshStandardMaterial({ color: 0x0a0b0a, roughness: 0.1, transparent: true, opacity: 0.25 })
  const clear = glass.material

  // ---- Floor and wall

  const mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
  const mirrorMatrix = new THREE.Matrix4()
  const tiled = (wall) => new THREE.ShaderMaterial({
    defines: wall ? { WALL: 1 } : {},
    uniforms: { ...shared, uMirror: { value: mirror.texture }, uMirrorMatrix: { value: mirrorMatrix } },
    vertexShader: `
      uniform mat4 uMirrorMatrix; varying vec3 vP; varying vec4 vM;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vM = uMirrorMatrix * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      ${NOISE} ${TILES} ${SURFACE}
      uniform sampler2D uMirror; uniform float uLamp; uniform vec3 uLampAt;
      varying vec3 vP; varying vec4 vM;
      void main() {
        #ifdef WALL
          Surface s = surface(vP.xy + vec2(3.0, 0.0));
          vec3 n = normalize(vec3(-s.slope, 1.0));
        #else
          Surface s = surface(vP.xz);
          // Rings from the drops that fall in.
          for (int i = 0; i < 6; i++) {
            vec2 d = vP.xz - uDrops[i].xy; float l = length(d), age = uTime - uDrops[i].z;
            if (age > 4.0) continue;
            float ring = l - age * 0.75;
            s.slope += d / max(l, 0.01) * sin(ring * 34.0) * exp(-ring * ring * 26.0) * exp(-age * 1.3) * 0.28 * s.wet;
          }
          vec3 n = normalize(vec3(-s.slope.x, 1.0, -s.slope.y));
        #endif
        vec3 v = normalize(cameraPosition - vP);
        vec3 l = uLampAt - vP; float dl = length(l); l /= dl;
        // The lamp's shade keeps its light in a circle.
        float cone = smoothstep(0.78, 0.97, dot(-l, normalize(vec3(0.0, 0.6, 0.0) - uLampAt)));
        vec3 light = vec3(1.0, 0.84, 0.66) * uLamp * (26.0 * cone + 0.5) / (dl * dl);
        float nl = max(dot(n, l), 0.0);
        vec3 h = normalize(l + v);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 c = s.albedo * light * nl;
        c += light * nl * ggx(max(dot(n, h), 0.0), max(s.rough, 0.12)) * 0.045 * mix(0.35, 1.0, s.wet);
        #ifndef WALL
          float base = length(vP.xz);
          c *= mix(0.12, 1.0, smoothstep(0.55, 1.7, base));
          vec2 uv = vM.xy / vM.w + n.xz * vec2(-0.32, 0.5) * mix(0.5, 1.0, s.wet);
          vec3 seen = textureLod(uMirror, uv, 1.5 + s.rough * s.rough * 9.0).rgb;
          c += seen * fres * mix(0.22, 1.0, s.wet) * (1.0 - s.joint * (1.0 - s.wet) * 0.9);
          c *= exp(-max(length(vP.xz) - 3.2, 0.0) * 0.17);
        #else
          c += light * 0.4 * s.albedo;
          c *= 0.55 * smoothstep(8.5, 1.0, length(vP.xy - vec2(0.6, 0.8)));
        #endif
        gl_FragColor = vec4(c, 1.0);
      }`,
  })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 22).rotateX(-Math.PI / 2).translate(0, 0, 3), tiled(false))
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 12).translate(0, 6, -5.2), tiled(true))
  scene.add(floor, wall)

  // ---- Drops from the ceiling

  const dropShape = new THREE.SphereGeometry(0.035, 16, 12).scale(1, 1.7, 1)
  const dropSkin = new THREE.MeshPhysicalMaterial({ color: 0x3a0103, roughness: 0.1, clearcoat: 1 })
  const drops = [[1.25, 1.0], [-1.5, 1.75], [0.35, 2.3], [2.3, 0.4]].map(([x, z], i) => {
    const mesh = new THREE.Mesh(dropShape, dropSkin)
    mesh.position.set(x, 99, z)
    scene.add(mesh)
    return { mesh, x, z, next: 1.2 + i * 1.7, slot: 0 }
  })
  let slot = 0
  const fall = (t) => {
    for (const d of drops) {
      const y = 5.5 - 4.9 * (t - d.next) ** 2
      if (t < d.next) d.mesh.position.y = 99
      else if (y > 0) d.mesh.position.y = y
      else {
        shared.uDrops.value[slot++ % 6].set(d.x, d.z, t, 0)
        d.next = t + 2.4 + Math.random() * 5
        d.mesh.position.y = 99
      }
    }
  }

  // ---- The picture

  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const composer = new EffectComposer(renderer, target)
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.7, 0.9)
  composer.addPass(bloom)
  const finish = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: shared.uTime },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime; varying vec2 v;
      vec3 film(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
      void main() {
        vec2 c = v - 0.5;
        float edge = dot(c, c);
        vec3 col = vec3(texture2D(tDiffuse, v - c * edge * 0.010).r, texture2D(tDiffuse, v).g, texture2D(tDiffuse, v + c * edge * 0.010).b);
        col = film(col * 1.7);
        col = pow(col, vec3(1.0 / 2.2));
        col *= 1.0 - edge * 0.95;
        float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
        col += (g - 0.5) * 0.045 * (0.35 + col.g + col.r * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  })
  composer.addPass(finish)

  // ---- Where it is seen from

  let wide = true
  // Pixels drawn, not of the screen: turned down until it runs smoothly.
  let budget = 2.6e6
  const fit = () => {
    const w = innerWidth, h = innerHeight
    const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(budget / (w * h)))
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    composer.setPixelRatio(ratio)
    composer.setSize(w, h)
    mirror.setSize(Math.round(w * ratio * 0.5), Math.round(h * ratio * 0.5))
    wide = w > h
    camera.aspect = w / h
    // The words are beside the vial, or under it on a phone.
    if (wide) camera.setViewOffset(w, h, -w * Math.min(0.17, 0.07 + w / h * 0.055), 0, w, h)
    else camera.setViewOffset(w, h, 0, h * 0.17, w, h)
    camera.updateProjectionMatrix()
  }
  fit()
  addEventListener('resize', fit)

  const pointer = new THREE.Vector2(), eased = new THREE.Vector2()
  addEventListener('pointermove', (e) => pointer.set(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1))
  const look = new THREE.Vector3(0, 1.2, 0)
  const place = (t) => {
    eased.lerp(pointer, 0.03)
    const turn = -0.22 + eased.x * 0.16 + Math.sin(t * 0.11) * 0.07
    const far = wide ? 9.4 : 12.5
    camera.position.set(Math.sin(turn) * far, 2.75 - eased.y * 0.45 + Math.sin(t * 0.17) * 0.08, Math.cos(turn) * far)
    camera.up.set(0, 1, 0)
    camera.lookAt(look)
    camera.updateMatrixWorld()
  }

  const other = new THREE.PerspectiveCamera()
  other.matrixAutoUpdate = true
  const reflect = () => {
    other.position.set(camera.position.x, -camera.position.y, camera.position.z)
    other.up.set(0, -1, 0)
    other.lookAt(look.x, -look.y, look.z)
    other.updateMatrixWorld()
    other.projectionMatrix.copy(camera.projectionMatrix)
    // This camera sees left and right swapped, and the picture is not centred.
    other.projectionMatrix.elements[8] *= -1
    other.projectionMatrixInverse.copy(other.projectionMatrix).invert()
    mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(other.projectionMatrix).multiply(other.matrixWorldInverse)
    floor.visible = false
    glass.material = plain
    scene.add(panels)
    renderer.setRenderTarget(mirror)
    renderer.render(scene, other)
    renderer.setRenderTarget(null)
    scene.remove(panels)
    glass.material = clear
    floor.visible = true
  }

  // ---- Time

  const draw = (t) => {
    shared.uTime.value = t
    // It is still coming out of somewhere.
    shared.uSpread.value = 2.1 + 1.7 * (1 - Math.exp(-t / 40))
    // An old lamp: mostly steady, now and then not.
    const bad = Math.sin(t * 0.61) + Math.sin(t * 1.43) > 1.72
    const flicker = calm || fixed ? 1 : (bad ? 0.45 + 0.55 * Math.abs(Math.sin(t * 31) * Math.sin(t * 17.3)) : 1) * (0.97 + 0.03 * Math.sin(t * 47))
    shared.uLamp.value = flicker
    lamp.intensity = 62 * flicker
    scene.environmentIntensity = 0.35 + 0.65 * flicker
    if (!calm) fall(t)
    place(t)
    reflect()
    composer.render()
  }

  if (fixed) document.body.classList.add('alone')
  if (fixed || calm) {
    const t = 25
    shared.uDrops.value[0].set(1.25, 1.0, t - 1.0, 0)
    shared.uDrops.value[1].set(-0.9, 1.9, t - 0.55, 0)
    pointer.set(0, 0)
    const once = () => draw(t)
    drops.forEach((d) => { d.next = 1e9 })
    once()
    addEventListener('resize', once)
    canvas.style.transition = fixed ? 'none' : ''
    canvas.classList.add('on')
    return
  }

  let t = 0, last = 0, slow = 0, frames = 0
  const frame = (now) => {
    const dt = Math.min((now - last) / 1000, 0.1)
    if (last) {
      t += dt
      // Too slow for a while: draw fewer pixels.
      slow = slow * 0.95 + dt * 0.05
      if (++frames > 60 && slow > 0.024 && budget > 3e5) { budget *= 0.7; slow = 0; frames = 0; fit() }
    }
    last = now
    draw(t)
    canvas.classList.add('on')
  }
  renderer.setAnimationLoop(frame)
  document.addEventListener('visibilitychange', () => { last = 0; renderer.setAnimationLoop(document.hidden ? null : frame) })
  canvas.addEventListener('webglcontextlost', () => { renderer.setAnimationLoop(null); canvas.classList.remove('on'); document.body.classList.add('still') })
}
