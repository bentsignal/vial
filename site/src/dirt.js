// The GLSL that everything in the room is dirty with.

/** Smooth noise from a small random texture: one lookup each. */
export const NOISE = /* glsl */ `
uniform sampler2D uNoise;
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
}
vec4 random(vec2 i) { return textureLod(uNoise, (floor(i) + 0.5) / 256.0, 0.0); }
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return s / 0.9375;
}
`

/**
 * Tiles, and the blood on them. `ground` is how high the tile is and `level` how high the blood
 * stands, so it runs along the joints first, as it would.
 */
export const TILES = /* glsl */ `
uniform float uSpread;
uniform float uTime;
uniform vec4 uDrops[6];
const float TILE = 0.92;

float ground(vec2 p, out float joint, out vec4 id) {
  vec2 q = p / TILE + vec2(0.31, 0.12);
  id = random(q);
  vec2 c = abs(fract(q) - 0.5);
  float edge = max(c.x, c.y) + (noise(p * 9.0) - 0.5) * 0.012;
  float corner = noise(p * 5.0 + 40.0);
  float chip = smoothstep(0.62, 0.70, corner + (edge - 0.5) * 2.2 + 0.18) * step(0.45, id.g);
  joint = max(smoothstep(0.462, 0.482, edge), chip * 0.75);
  return (id.r - 0.5) * 0.22 + (fbm(p * 1.3) - 0.5) * 0.35 - joint;
}

float blob(vec2 p, vec2 at, float r) { return (r - length(p - at)) * 0.55; }

#ifdef WALL
float level(vec2 p) {
  // Runs down from somewhere above, each its own width and length.
  float best = -2.0;
  for (int k = 0; k < 2; k++) {
    float n = p.x * (k == 0 ? 1.7 : 3.1) + float(k) * 5.5 + (noise(vec2(p.x * 2.0, p.y * 1.1)) - 0.5) * 0.35;
    vec4 r = random(vec2(floor(n), 17.0 + float(k)));
    float end = mix(6.0, 0.3, r.g * r.g) + smoothstep(0.0, 9.0, abs(p.x + 1.0)) * 3.0;
    float x = abs(fract(n) - 0.5 + (r.b - 0.5) * 0.4);
    float width = mix(0.03, 0.15, r.a) * (0.7 + 0.5 * noise(vec2(floor(n) * 9.0, p.y * 2.0)));
    float run = (width - x) * 7.0;
    run = min(run, (p.y - end) * 3.0);
    if (r.r > 0.45) best = max(best, min(run, 0.35));
  }
  float spray = noise(p * 6.0) * noise(p * 2.1 + 9.0);
  return max(best, (spray - 0.52) * 3.0 - 0.1);
}
#else
float level(vec2 p) {
  vec2 q = p + (vec2(fbm(p * 0.7), fbm(p * 0.7 + 31.0)) - 0.5) * 2.4;
  float l = blob(q, vec2(0.3, 0.7), uSpread);
  l = max(l, blob(q, vec2(-3.6, 1.6), 1.45));
  l = max(l, blob(q, vec2(3.4, -2.2), 1.7));
  l = max(l, blob(q, vec2(-2.4, -3.6), 1.9));
  l = max(l, blob(q, vec2(2.7, 3.1), 0.95));
  l = min(l, 0.42);
  // Spatter: round drops of all sizes, more of them near the vial.
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? 1.9 : 5.0;
    vec2 g = p * s + float(k) * 13.7;
    vec4 r = random(g + 60.0);
    float d = length(fract(g) - 0.5 - (r.xy - 0.5) * 0.55);
    float size = mix(0.04, 0.24, r.z * r.z) * step(0.35 + 0.05 * length(p), r.w);
    l = max(l, (size - d) * (k == 0 ? 3.0 : 2.4));
  }
  return l;
}
#endif
`

/** The surface under a fragment: what colour, how wet, and which way it faces. */
export const SURFACE = /* glsl */ `
struct Surface { vec3 albedo; float wet; float deep; float rough; vec2 slope; float joint; };

float skin(vec2 p, out float t, out float joint, out vec4 id) {
  float h = ground(p, joint, id);
  t = level(p) - h;
  float fluid = max(t, 0.0);
  return h * 0.045 + fluid * 0.045 + 0.022 * (1.0 - exp(-fluid * 9.0));
}

Surface surface(vec2 p) {
  Surface s;
  float t, j, t2, j2; vec4 id, id2;
  float e = 0.012;
  float a = skin(p, t, j, id);
  float bx = skin(p + vec2(e, 0.0), t2, j2, id2);
  float by = skin(p + vec2(0.0, e), t2, j2, id2);
  s.slope = clamp(vec2(bx - a, by - a) / e, -1.2, 1.2) + (id.xy - 0.5) * 0.03;
  s.wet = smoothstep(0.0, 0.05, t);
  s.deep = max(t, 0.0);
  s.joint = j;

  float grime = fbm(p * 0.9 + 3.0), fine = fbm(p * 6.0);
  vec3 tile = mix(vec3(0.30, 0.29, 0.25), vec3(0.20, 0.21, 0.18), id.b);
  tile *= mix(0.55, 1.0, fine);
  tile = mix(tile, vec3(0.055, 0.045, 0.030), smoothstep(0.38, 0.72, grime + (fine - 0.5) * 0.5) * 0.9);
  tile = mix(tile, vec3(0.022, 0.018, 0.014), j);
  // What dried around the edges, and what was wiped and never came off.
  float dried = smoothstep(-0.30, 0.02, t) * (0.55 + 0.45 * fine);
  tile = mix(tile, vec3(0.060, 0.008, 0.005), dried * 0.85);
  float smear = smoothstep(0.55, 0.8, noise(vec2(p.x * 0.6 + p.y * 0.5, p.y * 5.0 - p.x * 4.0)) * noise(p * 0.55 + 11.0) * 1.7);
  tile = mix(tile, vec3(0.11, 0.008, 0.006), smear * 0.7);

  s.albedo = tile * exp(-s.deep * vec3(8.0, 60.0, 60.0) - s.wet * vec3(0.5, 2.6, 2.8)) + s.wet * vec3(0.010, 0.0001, 0.0002);
  s.rough = mix(mix(0.42, 0.75, max(j, fine)), 0.07, s.wet);
  s.slope *= mix(1.0, 0.8, s.wet);
  return s;
}

float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.0) + 1.0; return a * a / (3.14159 * d * d); }
`
