// The room is written in Blood (room/) and draws with WebGL2. This hands it the browser.
const canvas = document.getElementById('room')
// /?still draws one moment, without the words: for the picture that is shared.
const still = new URLSearchParams(location.search).has('still')
const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches

start().catch((e) => {
  console.warn(e)
  document.body.classList.add('still')
})

async function start() {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: still })
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('This browser cannot draw the room.')
  let room
  const { instance } = await WebAssembly.instantiateStreaming(fetch('/room.wasm'), { env: hands(gl, () => room.memory.buffer) })
  room = instance.exports
  room.__wasm_call_ctors?.()
  const at = room.blood_alloc(room.room_size(), 16) >>> 0
  const page = () => [innerWidth, innerHeight, devicePixelRatio]
  room.room_open(at, ...page(), calm ? 1 : 0)
  if (gl.getError()) throw new Error('The room could not be set up.')

  if (still) {
    document.body.classList.add('alone')
    canvas.style.transition = 'none'
  }
  if (calm) {
    const once = () => room.room_draw(at, 0)
    once()
    addEventListener('resize', () => { room.room_resize(at, ...page()); once() })
    canvas.classList.add('on')
    return
  }

  let last = 0, asked = 0
  const frame = (now) => {
    asked = requestAnimationFrame(frame)
    room.room_draw(at, last ? (now - last) / 1000 : 0)
    last = now
    canvas.classList.add('on')
  }
  const run = () => { cancelAnimationFrame(asked); last = 0; if (!document.hidden) asked = requestAnimationFrame(frame) }
  run()
  document.addEventListener('visibilitychange', run)
  addEventListener('resize', () => room.room_resize(at, ...page()))
  addEventListener('pointermove', (e) => room.room_point(at, e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1))
  canvas.addEventListener('webglcontextlost', () => {
    cancelAnimationFrame(asked)
    canvas.classList.remove('on')
    document.body.classList.add('still')
  })
}

/** What `Gl` in room/gl.blood asks for. Blood knows WebGL's objects by number. */
function hands(gl, memory) {
  const things = [null]
  const keep = (thing) => things.push(thing) - 1
  const text = (at, length) => new TextDecoder().decode(new Uint8Array(memory(), at, length))
  let program
  const numbers = gl.createBuffer()
  gl.bindBuffer(gl.UNIFORM_BUFFER, numbers)
  gl.bufferData(gl.UNIFORM_BUFFER, 1024, gl.DYNAMIC_DRAW)
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, numbers)
  const env = {
    canvas_size: (w, h) => { canvas.width = w; canvas.height = h },
    program(v, vLength, f, fLength) {
      const made = gl.createProgram()
      for (const [kind, source] of [[gl.VERTEX_SHADER, text(v, vLength)], [gl.FRAGMENT_SHADER, text(f, fLength)]]) {
        const shader = gl.createShader(kind)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        gl.attachShader(made, shader)
      }
      gl.linkProgram(made)
      if (!gl.getProgramParameter(made, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(made) + gl.getAttachedShaders(made).map((s) => gl.getShaderInfoLog(s)).join('\n'))
      }
      const block = gl.getUniformBlockIndex(made, 'Room')
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(made, block, 0)
      return keep(made)
    },
    use_program: (p) => gl.useProgram(program = things[p]),
    sampler: (at, length, unit) => gl.uniform1i(gl.getUniformLocation(program, text(at, length)), unit),
    numbers: (at, length) => gl.bufferSubData(gl.UNIFORM_BUFFER, 0, new Float32Array(memory(), at, length)),
    shapes(corners, cornersLength, triangles, trianglesLength) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(memory(), corners, cornersLength), gl.STATIC_DRAW)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(memory(), triangles, trianglesLength), gl.STATIC_DRAW)
      for (const slot of [0, 1]) {
        gl.enableVertexAttribArray(slot)
        gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 24, slot * 12)
      }
    },
    draw: (first, count) => gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4),
    fill: () => gl.drawArrays(gl.TRIANGLES, 0, 3),
    texture: () => keep(gl.createTexture()),
    bind: (unit, kind, texture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, things[texture]) },
    image: (target, level, inner, w, h, format, of, at, length) => gl.texImage2D(target, level, inner, w, h, 0, format, of, length ? new Uint8Array(memory(), at, length) : null),
    frame_buffer: () => keep(gl.createFramebuffer()),
    draw_into: (frame) => gl.bindFramebuffer(gl.FRAMEBUFFER, things[frame]),
    attach: (target, texture, level) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, things[texture], level),
    render_buffer: () => keep(gl.createRenderbuffer()),
    attach_buffer(slot, buffer, inner, samples, w, h) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, things[buffer])
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, inner, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, things[buffer])
    },
    copy(from, to, w, h) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, things[from])
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, things[to])
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    },
  }
  for (const name of ['vertexAttrib4f', 'texParameteri', 'generateMipmap', 'viewport', 'clearColor', 'clear', 'enable', 'disable', 'depthMask', 'blendFuncSeparate']) {
    env[`gl_${name}`] = gl[name].bind(gl)
  }
  return env
}
