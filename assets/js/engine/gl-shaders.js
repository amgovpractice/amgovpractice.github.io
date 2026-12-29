// The programs of the WebGL2 version. They do what shaders.js does for WebGPU, with the same numbers and the same names. gl.js runs them.
export const HEAD = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
layout(std140) uniform Frame {
  mat4 vp; mat4 prev; vec4 eye; vec4 right; vec4 up; vec4 fwd; vec4 size; vec4 lod; vec4 kx; vec4 ky; vec4 more; vec4 mood; vec4 film; vec4 rings[4]; vec4 tint[8]; vec4 area; vec4 dawn; vec4 clear; vec4 hush; vec4 spot; vec4 hand; vec4 ink[2]; vec4 sky[4]; vec4 paper; vec4 pen; vec4 pool; vec4 water; vec4 words[14]; vec4 loud[14]; vec4 dust; vec4 cloth;
} F;
#define sat(x) clamp(x, 0.0, 1.0)
float away(float z) { return 1.5001875 / (1.000125016 - z); }
float dayAt(float y) { return 1.0 - smoothstep(-0.5, 0.5, (y - F.dawn.x) / F.dawn.y); }
float hash1(uint n) { uint h = n * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return float(h >> 12u) / 1048576.0; }
float mood(vec3 w, float d) { float y = (w.y - 20.0) * (1.0 / 330.0); return exp(-d * F.mood.x) * (1.0 - F.mood.y + F.mood.y / (1.0 + y * y)); }
float faint(float far) { return 0.3 + 0.7 * exp(-far * far * 1.1e-6); }
vec2 ringLight(vec2 at, float high) { float lit = F.more.w, flash = 0.0; for (int k = 0; k < 4; k++) { vec4 r = F.rings[k]; if (r.w <= 0.0) continue; float gone = r.z - distance(at, r.xy) - high * 0.7; if (gone > 0.0) { lit = max(lit, r.w * min(1.0, gone * 0.03)); flash = max(flash, r.w * exp(-gone / (14.0 + r.z * 0.04))); } } return vec2(lit, flash); }
float handLight(vec2 at) { float near = F.spot.w * (1.0 - smoothstep(0.8, 1.0, distance(at, F.spot.xy) / F.spot.z)), d = distance(at, F.hand.xy) / F.hand.z; return 1.0 + 1.6 * near + 1.5 * F.hand.w * exp(-d * d); }
// Grain that belongs to a surface and not to the screen. Its squares are one or two pixels wide.
float grainAt(vec2 on, float wide, float extra) { float c = exp2(ceil(log2(max(wide, 1e-3)))); ivec2 q = ivec2(floor(on / c)); return hash1(uint(q.x + 70000) * 1973u + uint(q.y + 70000) * 9277u + uint(extra) * 26699u); }
// How much of the drawing is left here by day, where the words need room.
float roomAt(vec2 s) { return smoothstep(F.clear.x, F.clear.y, s.x) * (1.0 - smoothstep(F.clear.z, F.clear.w, s.y)); }
`;

export const FULL = /* glsl */`#version 300 es
void main() { gl_Position = vec4(float(gl_VertexID & 1) * 4.0 - 1.0, float(gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;

// How far you can see: a ray for every fourth pixel walks over the map of what's solid.
export const WALLS = /* glsl */`${HEAD}
uniform sampler2D solid, leafy; uniform vec4 box; out float o; // box: where the survey starts, how wide a square of the map is, and how high its brightest value stands
float over(vec4 h, vec2 f) { return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
vec4 corners(ivec2 q, ivec2 m) { return vec4(texelFetch(solid, q, 0).x, texelFetch(solid, min(q + ivec2(1, 0), m - 1), 0).x, texelFetch(solid, min(q + ivec2(0, 1), m - 1), 0).x, texelFetch(solid, min(q + ivec2(1, 1), m - 1), 0).x) * box.w; }
float dice(ivec3 p) { uint h = ((uint(p.x) * 73856093u) ^ (uint(p.y) * 19349663u) ^ (uint(p.z) * 83492791u)) * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return float(h >> 12u) / 1048576.0; }
float lump(vec3 p) { ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dice(i), dice(i + ivec3(1, 0, 0)), u.x), mix(dice(i + ivec3(0, 1, 0)), dice(i + ivec3(1, 1, 0)), u.x), u.y), mix(mix(dice(i + ivec3(0, 0, 1)), dice(i + ivec3(1, 0, 1)), u.x), mix(dice(i + ivec3(0, 1, 1)), dice(i + ivec3(1, 1, 1)), u.x), u.y), u.z); }
void main() {
  vec2 s = floor(gl_FragCoord.xy) * 4.0 + 2.0; s = s / F.size.xy * 2.0 - 1.0; vec3 d = F.fwd.xyz + F.right.xyz * s.x - F.up.xyz * s.y, e3 = vec3(F.eye.xy - box.xy - box.z * 0.5, F.eye.z);
  float t = 1.5; o = 1e6; if (e3.z > 125.0) { if (d.z >= 0.0) return; t = max(t, (125.0 - e3.z) / d.z); }
  vec2 e = 1.0 / mix(d.xy, vec2(1e-6), vec2(lessThan(abs(d.xy), vec2(1e-6)))), ahead = step(vec2(0.0), d.xy); int level = 5; float hit = 1e6, leaf = 0.0;
  for (int k = 0; k < 160; k++) {
    vec3 p = e3 + d * t; float c = box.z * float(1 << level); vec2 cell = floor(p.xy / c); ivec2 q = ivec2(cell), m = textureSize(solid, level);
    if (q.x < 0 || q.y < 0 || q.x >= m.x || q.y >= m.y || p.z < -12.0 || t > 9000.0) break;
    vec2 far = ((cell + ahead) * c - e3.xy) * e; float next = max(min(far.x, far.y), t) + 0.01; vec3 end = e3 + d * next;
    if (level > 0) { if (min(p.z, end.z) > texelFetch(solid, q, level).x * box.w) { t = next; level = min(level + 1, 7); } else level--; continue; }
    vec4 h = corners(q, m); float at = -1.0; vec2 f0 = p.xy / c - cell, f1 = end.xy / c - cell, f2 = (f0 + f1) * 0.5; float g0 = p.z - over(h, f0), g2 = (p.z + end.z) * 0.5 - over(h, f2), g1 = end.z - over(h, f1);
    if (g0 <= 0.0) at = t; else if (g2 <= 0.0) at = mix(t, next, 0.5 * g0 / (g0 - g2)); else if (g1 <= 0.0) at = mix(t, next, 0.5 + 0.5 * g2 / (g2 - g1));
    if (at >= 0.0) {
      vec3 seen = e3 + d * at; float cell4 = at * F.lod.y * 4.0; bool green = texelFetch(leafy, ivec2((seen.xy + box.z * 0.5) / (box.z * 2.0)), 0).x > 0.5;
      if (cell4 < 1.3 && green) { float deep = (0.2 + 4.2 * lump(seen * 0.5) * lump(seen * 1.3 + 9.0)) * (1.0 - smoothstep(0.5, 1.3, cell4)); vec3 past = e3 + d * (at + deep); vec2 u = past.xy / box.z; if (past.z > over(corners(clamp(ivec2(floor(u)), ivec2(0), m - 1), m), fract(u))) { t = at + deep; level = 1; continue; } }
      hit = at; leaf = green ? 1.0 : 0.0; break;
    }
    t = next; level = 1;
  }
  o = uintBitsToFloat((floatBitsToUint(hit) & 0xfffffffeu) | uint(leaf)); // the last bit says whether it's leaves
}`;
export const VEIL = /* glsl */`${HEAD}
uniform sampler2D walls; out float o;
void main() { ivec2 n = textureSize(walls, 0), p = ivec2(gl_FragCoord.xy); float far = 0.0; uint leaf = 0u; for (int k = 0; k < 9; k++) { float d = texelFetch(walls, clamp(p + ivec2(k % 3 - 1, k / 3 - 1), ivec2(0), n - 1), 0).x; far = max(far, d); leaf |= floatBitsToUint(d) & 1u; } o = uintBitsToFloat((floatBitsToUint(far * 1.004 + 1.5) & 0xfffffffeu) | leaf); }`;

// The survey's points. Each is one pixel of light, and the card adds them up. TILE says where a point's tile starts, how fine its steps are and how dense it is.
const LOOKUP = /* glsl */`
uniform sampler2D veil, built, detail;
float have(vec2 at) { return textureLod(detail, (at - F.area.xy) * F.area.zw, 0.0).x; }
vec2 aside = vec2(0.0); // where a point looks when it's right behind leaves
float farAt(vec2 s) { ivec2 n = textureSize(veil, 0); return texelFetch(veil, clamp(ivec2(s * 0.25), ivec2(0), n - 1), 0).x; }
bool blocked(vec4 c, float slack) {
  vec2 s = (vec2(c.x, -c.y) / c.w * 0.5 + 0.5) * F.size.xy; float v = farAt(s);
  if (c.w > v) { if ((floatBitsToUint(v) & 1u) == 0u || aside == vec2(0.0)) return true; if (c.w > farAt(max(s + aside * (12.0 + min(10.0, 0.7 / (v * F.lod.y))), vec2(0.0)))) return true; }
  float z = texelFetch(built, ivec2(int(s.x), int(F.size.y) - 1 - int(s.y)), 0).x * 2.0 - 1.0; return z < 1.0 && c.w > away(z) + slack;
}
bool hidden(vec4 c) { return blocked(c, 1.2 + c.w * F.lod.y * 2.0); }
bool outside(vec4 c) { return c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w; }
`;
export const POINTS = (many) => /* glsl */`${HEAD.replace('\n', many ? '\n#extension GL_ANGLE_multi_draw : require\n' : '\n')}${LOOKUP}
layout(location = 0) in uvec2 p; uniform sampler2D tiles; uniform usampler2D draws; ${many ? '\n#define ID gl_DrawID\n' : 'uniform int ID;'}
flat out vec3 light; float room = 1.0;
vec3 speckOf(vec3 w, vec4 c, vec2 s, float inv, float lo, float hi, float rank, bool solid) {
  vec3 to = F.eye.xyz - w; float far = length(to), slope = clamp(to.z / far + 0.12, 0.12, 1.0), wide = c.w * F.lod.y, pixel = wide * wide, want = F.lod.x * slope / pixel;
  float day = 0.0, kept = 1.0; if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); kept = mix(1.0, roomAt(s), day); kept *= kept; }
  float fresh = min(1.0, ((want * kept - lo) / (hi - lo) - rank) * 8.0); if (fresh <= 0.0) return vec3(0.0); if (solid) { aside = vec2(hash1(p.x), hash1(p.x ^ 0x5bd1e995u)) - 0.5; if (hidden(c)) return vec3(0.0); }
  float own = float((p.y >> 4u) & 63u) * (1.0 / 31.0); int kind = int((p.y >> 10u) & 7u); float high = float((p.y >> 13u) & 255u) * (1.0 / 19.0); high *= high;
  float level = max(to.z / far, 0.0), full = mix(1.0, slope, F.mood.z) / (min(want, have(w.xy)) * pixel), big = clamp(floor(sqrt(full / F.lod.z) + 0.35), 1.0, day > 0.5 ? 2.0 : kind == 2 ? 3.0 : 4.0), share = min(F.lod.z, full / (big * big)) * fresh * (kind == 2 ? 1.0 : mix(min(1.0, 1.35 * (level + 0.03) / (level + 0.12)), min(1.0, 5.0 * level + 0.03), 1.0 - smoothstep(40.0, 120.0, F.eye.z)));
  float under = distance(w.xy, F.hand.xy) / F.hand.z, warmth = F.hand.w * exp(-under * under), lamp = handLight(w.xy); vec3 sum = vec3(0.0); room = big;
  if (day < 1.0) {
    vec2 ring = ringLight(w.xy, high); float base = pow(own * own, F.lod.w), light = base * F.tint[kind].w * (ring.x + ring.y * 2.4) + ring.y * F.film.w + warmth * 0.12; vec3 warm = mix(F.tint[kind].rgb, vec3(1.0, 0.86, 0.62), max(ring.y * 0.8, warmth * 0.5));
    if (F.dawn.w > 0.0) { float first = exp(-max(s.y * F.size.y - F.dawn.x, 0.0) / (F.dawn.y + F.dawn.z * high)) * min(1.0, high * 0.1); light += base * first * 2.0; warm = mix(warm, vec3(1.0, 0.8, 0.52), first * 0.7); }
    sum = warm * light * (F.more.x * lamp) * (share * mood(w, far) * (1.0 - day));
  }
  if (day > 0.0) { float v = own * own, ripple = 1.0 + 1.6 * ringLight(w.xy, 0.0).y, dark = kind == 2 ? F.ink[0].z * (0.75 - 0.6 * v) : (kind == 4 ? F.ink[1].x : F.ink[0][min(kind, 3)]) * v; sum += vec3(dark * share * lamp * ripple * day * faint(far)); }
  return sum;
}
void main() {
  gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); light = vec3(0.0);
  uvec4 d = texelFetch(draws, ivec2(ID & 1023, ID >> 10), 0); int k = int(d.x) * 3; vec4 a = texelFetch(tiles, ivec2(k & 1023, k >> 10), 0), b = texelFetch(tiles, ivec2((k + 1) & 1023, (k + 1) >> 10), 0), e = texelFetch(tiles, ivec2((k + 2) & 1023, (k + 2) >> 10), 0);
  vec3 w = a.xyz + vec3(float(p.x & 2047u), float((p.x >> 11u) & 2047u), float((p.x >> 22u) | ((p.y & 3u) << 10u))) * b.xyz; float rank = (float(uint(gl_VertexID) - d.y) + 0.5) * a.w, luck = hash1(uint(gl_VertexID));
  if (d.z > 0u) { // still water at night is black glass, so tall things show a second time, upside down
    float tall = w.z - F.water.x; if (tall < 0.8) return; vec3 m = vec3(w.xy, F.water.x - tall * (1.0 + 0.22 * luck * luck)), hit = F.eye.xyz + (m - F.eye.xyz) * ((F.eye.z - F.water.x) / (F.eye.z - m.z));
    if (hit.x < F.pool.x || hit.x > F.pool.z || hit.y < F.pool.y || hit.y > F.pool.w) return;
    float rip = 0.05 * tall * sin(hit.x * 1.9 + F.water.z * 1.3) * sin(hit.x * 0.43 - F.water.z * 0.7 + hit.y * 0.2); vec4 c = F.vp * vec4(m.x, m.y + rip, m.z, 1.0); if (outside(c) || hidden(F.vp * vec4(hit, 1.0))) return;
    light = speckOf(w, F.vp * vec4(w, 1.0), vec2(c.x, -c.y) / c.w * 0.5 + 0.5, a.w, b.w, e.x, rank, false) * (F.water.y * (0.45 + 0.55 * luck) * (1.0 - 0.9 * (F.dawn.w > 0.0 ? dayAt((0.5 - c.y / c.w * 0.5) * F.size.y) : 0.0))); if (light.x > 0.0) gl_Position = vec4(c.xy, 0.0, c.w); return;
  }
  // Close ground takes a small step to the side, so the survey's rows don't show.
  vec4 c = F.vp * vec4(w, 1.0); if (outside(c)) return; if (((p.y >> 10u) & 7u) == 0u && c.w < 260.0) { float there = max(have(w.xy), 0.5), wide = c.w * F.lod.y, want = F.lod.x * clamp((F.eye.z - w.z) / c.w + 0.12, 0.12, 1.0) / (wide * wide), turn = luck * 6.2831853; w.xy += vec2(cos(turn), sin(turn)) * (min(0.95 / sqrt(there), 0.6) * smoothstep(1.0, 2.0, want / there) * sqrt(fract(luck * 977.0))); c = F.vp * vec4(w, 1.0); }
  light = speckOf(w, c, vec2(c.x, -c.y) / c.w * 0.5 + 0.5, a.w, b.w, e.x, rank, true); if (light.x + light.y <= 0.0) return; float ring = ringLight(w.xy, 0.0).y; if (ring > 0.05) { w.z += ring * ring * 3.5; c = F.vp * vec4(w, 1.0); } gl_PointSize = room; gl_Position = vec4(c.xy, 0.0, c.w);
}`;
export const DOT = /* glsl */`#version 300 es
precision highp float; flat in vec3 light; out vec4 o; void main() { o = vec4(min(light, vec3(3.5)), 1.0); }`;

// The landmarks. The pieces are the ones in landmarks.js: flat ones are drawn as rectangles and round ones as turned shapes, and every pixel works out where on the piece it is.
const PIECE = /* glsl */`
layout(location = 0) in vec4 o; layout(location = 1) in vec4 u; layout(location = 2) in vec4 v; layout(location = 3) in vec4 n; layout(location = 4) in vec4 q; layout(location = 5) in vec4 r;
float profile(float shape, float t, float a, float b) {
  float body = mix(a, b, t * (0.72 + 0.28 * t)); if (shape < 0.5) return mix(a, b, t);
  if (shape < 1.5) return t > 0.966 ? a * 1.17 : mix(body, a * 1.12, smoothstep(0.93, 0.966, t));
  if (t < 0.045) return a * (1.26 - 2.0 * t); if (t > 0.978) return a * 1.3; float k = smoothstep(0.885, 0.978, t); return mix(body, a * 1.22, k * k);
}`;
export const LAND = (round) => /* glsl */`${HEAD}${PIECE}
uniform float flip; out vec3 at_, norm, spot; out vec2 xy; flat out vec4 fq, fr, fn, fout; flat out vec2 whole; invariant gl_Position;
void main() {
  ${round ? `int cell = gl_VertexID / 6, k = gl_VertexID % 6, row = cell / 20; float s = (float(cell % 20) + float((0x32 >> k) & 1)) / 20.0; int h = row + ((0x2c >> k) & 1); float t = u.w < 0.5 ? float(h) / 12.0 : float[13](0.0, 0.0449, 0.045, 0.2, 0.45, 0.7, 0.884, 0.91, 0.93, 0.95, 0.9661, 0.9781, 1.0)[h];
  float a = mix(v.x, v.y, s), R = profile(u.w, t, u.x, u.y), slope = (profile(u.w, min(t + 0.01, 1.0), u.x, u.y) - profile(u.w, max(t - 0.01, 0.0), u.x, u.y)) / (0.02 * u.z); vec2 dir = vec2(cos(a), sin(a)); vec3 p = o.xyz + vec3(dir * R, u.z * t); norm = vec3(dir, -clamp(slope, -30.0, 30.0));
  float w = (v.y - v.x) * max(u.x, u.y); xy = vec2(s * w, t * u.z); whole = vec2(w, u.z); fout = v.w > 90.0 ? vec4(dir, 0.0, 1.0) : vec4(cos(v.w), sin(v.w), 0.0, 0.0); fn = vec4(n.z, v.z, 1.0, n.w);`
  : `int k = gl_VertexID % 6; float s = float((0x32 >> k) & 1), t = float((0x2c >> k) & 1), U = length(u.xyz), V = length(v.xyz); vec3 p = o.xyz + u.xyz * ((s - 0.5) * mix(1.0, r.y, t) + 0.5) + v.xyz * t; norm = n.xyz; if (dot(n.xyz, F.eye.xyz * vec3(1.0, 1.0, flip) + vec3(0.0, 0.0, flip < 0.0 ? 2.0 * F.water.x : 0.0) - p) <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  xy = vec2(((s - 0.5) * mix(1.0, r.y, t) + 0.5) * U, t * V); whole = vec2(U, V); fout = vec4(n.xyz, 0.0); fn = vec4(u.w, v.w, 0.0, n.w);`}
  fq = q; fr = r; spot = p; at_ = flip < 0.0 ? vec3(p.xy, 2.0 * F.water.x - p.z) : p; gl_Position = F.vp * vec4(at_, 1.0);
}`;
export const EMPTY = /* glsl */`#version 300 es
void main() {}`;
export const STONE = /* glsl */`${HEAD}${LOOKUP}
uniform float flip; uniform vec4 suns[8]; in vec3 at_, norm, spot; in vec2 xy; flat in vec4 fq, fr, fn, fout; flat in vec2 whole; out vec4 color;
float line(float d, float w, float px) { float k = max(w, px * 0.7); return (1.0 - smoothstep(k * 0.4, k, abs(d))) * min(1.0, w / k); }
float within(float x, float a, float b, float px) { return smoothstep(a - px * 0.5, a + px * 0.5, x) * (1.0 - smoothstep(b - px * 0.5, b + px * 0.5, x)); }
float nightOf(float b) { float v = pow(clamp(b, 0.0, 0.985), 2.2) + F.film.z; return pow(v / (1.03 - v), 1.0 / F.film.y) / F.film.x; }
float inkOf(float d) { float v = pow(clamp(d, 0.0, 0.95) / 1.04, 2.2) + F.film.z; return pow(v / (1.03 - v), 1.0 / F.ink[1].z) / F.ink[1].y; }
float mod2(float a) { return a - 2.0 * floor(a / 2.0); }
void main() {
  bool turned = fn.z > 0.5; vec3 n = normalize(norm), eye = F.eye.xyz; if (flip < 0.0) eye.z = 2.0 * F.water.x - eye.z; vec3 to = eye - spot; float far = length(to), facing = dot(n, to) / far; if (facing <= 0.0) discard;
  if (flip < 0.0) { vec3 hit = F.eye.xyz + (at_ - F.eye.xyz) * ((F.eye.z - F.water.x) / (F.eye.z - at_.z)); if (hit.x < F.pool.x || hit.x > F.pool.z || hit.y < F.pool.y || hit.y > F.pool.w || hidden(F.vp * vec4(hit, 1.0))) discard; }
  else { vec4 c = F.vp * vec4(at_, 1.0); float v = farAt(vec2(gl_FragCoord.x, F.size.y - gl_FragCoord.y)); if (c.w > v + 6.0) discard; }
  float px = (F.vp * vec4(at_, 1.0)).w * F.lod.y, H = whole.y, y = xy.y, t = y / H, k_ = turned ? 1.0 : mix(1.0, fr.y, t), w = whole.x * k_, x = turned ? xy.x : xy.x - whole.x * (1.0 - k_) * 0.5; if (!turned && (x < -px || x > w + px)) discard;
  int kind = int(fn.w + 0.5); vec4 q = fq; float b = 1.0, d = 0.0, warmth = fn.y, keep = 1.0; uint seed = uint(fr.w);
  if (kind == 1) { float bays = max(1.0, round(w / q.x)), bay = w / bays, k = floor(x / bay), m = (x / bay - k - 0.5) * bay, h = min(q.y, bay * 0.8) * 0.5, glass = within(m, -h, h, px) * within(y, q.z * H, q.w * H, px), trim = within(m, -h - 0.32, h + 0.32, px) * within(y, q.z * H - 0.25, q.w * H + 0.55, px) * (1.0 - glass), lit = hash1(uint(max(k, 0.0)) * 7919u + seed * 104729u), pil = within(abs(m), bay * 0.5 - 0.42, bay, px); b = mix(1.0 + 0.16 * trim + 0.1 * pil, lit < 0.34 ? 1.25 : 0.16, glass); warmth = mix(warmth, 1.0, glass * step(lit, 0.34)); d = 0.62 * glass + 0.34 * line(abs(m) - h - 0.32, 0.07, px) * within(y, q.z * H, q.w * H + 0.5, px) + 0.16 * line(abs(m) - bay * 0.5 + 0.42, 0.06, px) + 0.4 * line(y - q.w * H - 0.55, 0.1, px) * within(m, -h - 0.4, h + 0.4, px); }
  else if (kind == 2) { float flute = cos(x / w * 6.2831853 * q.x), deep = clamp(w / q.x / px * 0.5 - 0.6, 0.0, 1.0) * step(t, 0.93); b = 1.0 - 0.2 * deep * (1.0 - smoothstep(-0.9, -0.2, flute)); d = 0.3 * deep * (1.0 - smoothstep(-0.9, -0.1, flute)) + 0.3 * line((t - 0.93) * H, 0.09, px); }
  else if (kind == 3) { float m = fract(x / q.x) - 0.5, gap = (1.0 - smoothstep(0.36, 0.42, t)) * within(abs(m) * q.x, q.x * 0.28, q.x, px); b = mix(1.0, 0.45, gap) * mix(0.82, 1.08, step(0.45, t)); d = 0.5 * gap + 0.45 * line(y - H * 0.44, 0.08, px) + 0.4 * line(y - H, 0.1, px) + 0.3 * line(y, 0.08, px); }
  else if (kind == 4) { float m = abs(fract(x / q.x) - 0.5); keep = max(step(m, q.y * 0.5), max(step(t, 0.16), step(0.84, t))); d = 0.24 + 0.3 * line(y - H, 0.08, px); }
  else if (kind == 5) { float m = fract(y / q.x); b = mix(0.7, 1.1, m); d = 0.4 * step(m, 0.4); }
  else if (kind == 6) { float m = fract(x / q.x) - 0.5, sag = y - H * (0.6 + 1.05 * m * m), rope = line(sag, 0.3, px) * within(abs(m), -1.0, 0.44, px / q.x), ringAt = length(vec2((0.5 - abs(m)) * q.x, y - H * 0.84)), wreath = line(ringAt - 0.55, 0.2, px); b = 1.0 + 0.22 * max(rope, wreath); d = 0.55 * max(rope, wreath) + 0.3 * line(y - 0.35, 0.08, px) + 0.22 * line(y - H * 0.96, 0.08, px); }
  else if (kind == 7) { float m = fract(x / q.x), word = within(m, 0.16, 0.84, 0.02) * within(t, 0.28, 0.72, 0.04) * step(0.42, fract(x * 1.9 + floor(x / q.x) * 0.37)), seal = line(length(vec2(min(m, 1.0 - m) * q.x, (t - 0.5) * H)) - 0.36, 0.14, px); b = 1.0 - 0.22 * word + 0.15 * seal; d = 0.4 * word + 0.42 * seal + 0.34 * line(y - H, 0.08, px) + 0.3 * line(y, 0.08, px); }
  else if (kind == 8) { float m = abs(fract(x / w * q.x) - 0.5) * w / q.x, rib = within(m, -1.0, 0.24, px), hole = q.y * line(length(vec2(m - w / q.x * 0.5, (t - 0.45) * H * 0.7)), 0.5, px); b = 0.86 + 0.26 * rib - 0.6 * hole; d = 0.4 * line(m - 0.24, 0.07, px) + 0.6 * hole + 0.08; }
  else if (kind == 9) { float W = whole.x, edge = (w * 0.5 - abs(x - w * 0.5)) * 2.0 * H / length(vec2(W, 2.0 * H)), rim = step(edge, q.x), carve = hash1(uint(max(x, 0.0) * 1.6) * 733u + uint(max(y, 0.0) * 1.4) * 9173u) * within(y, 0.3, H * (0.92 - abs(x - w * 0.5) / W * 1.2), 0.2); b = mix(0.62 + 0.4 * carve, 1.12, rim); d = mix(0.3 + 0.34 * step(0.5, carve), 0.0, rim) + 0.5 * line(edge - q.x, 0.09, px) + 0.4 * line(edge, 0.09, px); }
  else if (kind == 10) { d = 0.3; b = 0.8 + 0.2 * t; }
  else if (kind == 11) { float cell = w / q.x, m = (fract(x / cell) - 0.5) * cell, h = q.y * cell * 0.5, arch = q.w * H - max(0.0, abs(m) - h * 0.3) * 0.5, glass = within(m, -h, h, px) * within(y, q.z * H, arch, px); b = mix(1.0, 0.24, glass); d = 0.62 * glass + 0.3 * line(abs(m) - h - 0.12, 0.06, px) * within(y, q.z * H, q.w * H, px) + 0.26 * line(abs(m) - cell * 0.5, 0.08, px); }
  else if (kind == 12) { float row = floor(y / q.x), course = line(fract(y / q.x) * q.x, 0.05, px), old = step(q.y, y), own = hash1(uint(max(row, 0.0)) * 6151u + uint(max(x, 0.0) / 1.8 + 0.5 * mod2(row)) * 389u); b = (1.0 - 0.16 * course) * mix(1.0, 0.93, old) * (0.97 + 0.05 * own); d = 0.22 * course + 0.05 * old + 0.09 * own; }
  else if (kind == 13) { float off = abs(x - w * 0.5), hole = within(off, 1.25, 2.15, px) * within(y, 1.5, 2.3, px); b = mix(1.0, 0.75, hole); warmth = mix(warmth, 2.0, hole); d = 0.14 * line(fract(y / q.x) * q.x, 0.05, px) + 0.85 * hole; }
  else if (kind == 14) d = 0.05;
  else if (q.x > 0.0) { float row = floor(y / q.x), along = x / (q.x * 2.4) + 0.5 * mod2(row), joint = max(line(fract(y / q.x) * q.x, 0.05, px), line(fract(along) * q.x * 2.4, 0.05, px)), own = hash1(uint(row + 50.0) * 7919u + uint(along + 90.0) * 389u); b = (1.0 - 0.2 * joint) * (0.93 + 0.12 * own); d = 0.24 * joint + 0.08 * own; }
  if (keep < 0.5) discard;
  vec2 s = vec2(gl_FragCoord.x, F.size.y - gl_FragCoord.y) / F.size.xy; float day = 0.0, grain = grainAt(xy, px, float(seed & 1023u)); if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); float kept = mix(1.0, roomAt(s), day); if (grain > kept * kept) discard; }
  float lamp = handLight(spot.xy); vec3 sum = vec3(0.0); vec4 sun = suns[int(seed / 65536u)];
  if (day < 1.0) {
    vec3 out_ = fout.w > 0.5 ? vec3(n.xy, 0.0) : fout.xyz, l = normalize(vec3(out_.x * 0.84 - out_.y * 0.54, out_.y * 0.84 + out_.x * 0.54, -0.3)); float flood = kind == 10 ? 1.0 : (0.24 + 0.8 * pow(max(dot(n, l), 0.0), 0.75) + 0.6 * smoothstep(0.35, 0.8, n.z)) * mix(1.1, 0.86, t) * (0.92 + 0.13 * dot(n.xy, sun.xy)); vec2 ring = ringLight(spot.xy, max(0.0, spot.z - 8.0));
    b = min(0.985, fr.x * b * flood); float full = smoothstep(0.2, 0.9, b); vec3 tint = mix(vec3(1.0, 0.77, 0.55), vec3(1.0, 0.94, 0.83), full); tint = mix(tint, vec3(1.0, 0.72, 0.42), clamp(warmth, 0.0, 1.0) * 0.7); if (warmth < 0.0) tint = mix(vec3(0.8, 0.86, 1.0), vec3(1.0, 0.985, 0.95), full); if (warmth > 1.5) { tint = vec3(1.0, 0.1, 0.06); b = 0.55 + 0.4 * sin(F.eye.w * 1.6); }
    sum = tint * (nightOf(b) * (ring.x + ring.y * 2.0) * mix(1.0, 3.0, smoothstep(450.0, 1500.0, far)) * F.more.x * lamp * exp(-far * F.mood.x) * (1.0 - day)); if (flip < 0.0) sum *= F.water.y * 0.72;
  }
  if (day > 0.0 && flip > 0.0) { float lit = max(dot(n, sun.xyz), 0.0), e = turned ? min(y, H - y) : min(min(x, w - x), min(y, H - y)), rim = (turned ? 0.55 : 0.0) * (1.0 - smoothstep(0.1, 0.42, facing)) + 0.42 * line(e, 0.07, px) * (kind == 14 ? 0.0 : 1.0), base = mix(0.5 + 0.2 * fn.x, 0.03, smoothstep(0.0, 0.5, lit)); sum += vec3(inkOf(min(0.92, base + d * (0.75 + 0.25 * fn.x) + rim * (1.0 - base))) * lamp * day); }
  color = vec4(sum * (0.62 + 0.76 * grain), 1.0);
}`;

// The walls of ordinary buildings, one rectangle for each piece edges.js found. ENDS says where a piece starts and ends inside its square of the map, the same list as in streets.js.
export const HOUSES = /* glsl */`${HEAD}
const vec4 ENDS[24] = vec4[24](vec4(0.0), vec4(1.0, 0.0, 0.0, 1.0), vec4(1.0, 0.0, 2.0, 1.0), vec4(0.0, 1.0, 2.0, 1.0), vec4(0.0, 1.0, 1.0, 2.0), vec4(1.0, 0.0, 1.0, 2.0), vec4(0.0), vec4(2.0, 1.0, 1.0, 2.0), vec4(2.0, 1.0, 1.0, 2.0), vec4(0.0), vec4(1.0, 0.0, 1.0, 2.0), vec4(0.0, 1.0, 1.0, 2.0), vec4(0.0, 1.0, 2.0, 1.0), vec4(1.0, 0.0, 2.0, 1.0), vec4(1.0, 0.0, 0.0, 1.0), vec4(0.0), vec4(0.0, 1.0, 2.5, 1.0), vec4(1.0, 0.0, 1.0, 2.5), vec4(2.0, 1.0, -0.5, 1.0), vec4(1.0, 0.0, 1.0, 2.5), vec4(0.0, 1.0, 2.5, 1.0), vec4(1.0, 2.0, 1.0, -0.5), vec4(2.0, 1.0, -0.5, 1.0), vec4(1.0, 2.0, 1.0, -0.5));
layout(location = 0) in uvec2 p; invariant gl_Position;
out vec3 at_; flat out vec4 face; flat out vec4 size_; // the way it faces, then how high it starts and ends, how tall, and whether it stands on a roof
void main() {
  vec4 e = ENDS[int((p.x >> 23u) & 31u)]; float turn = float((p.y >> 20u) & 63u) * (6.2831853 / 64.0), low = float(p.y & 1023u) * 0.25 - 10.0, top = float((p.y >> 10u) & 1023u) * 0.25 - 10.0; vec2 n = vec2(cos(turn), sin(turn)), a = F.area.xy + (vec2(float(p.x & 4095u), float((p.x >> 12u) & 2047u)) + 0.5) * 2.0 + e.xy + n * 1.5;
  int v = gl_VertexID; float k = float((0x32 >> v) & 1), up = float((0x2c >> v) & 1); at_ = vec3(a + (e.zw - e.xy) * (k * 1.1 - 0.05), mix(low, top, up)); face = vec4(n, a); size_ = vec4(low, top, top - low, float((p.x >> 28u) & 1u)); gl_Position = F.vp * vec4(at_, 1.0);
  if (dot(n, F.eye.xy - at_.xy) <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const HOUSE = /* glsl */`${HEAD}
uniform sampler2D veil; in vec3 at_; flat in vec4 face; flat in vec4 size_; out vec4 color;
void main() {
  vec4 c = F.vp * vec4(at_, 1.0); vec2 s = vec2(gl_FragCoord.x, F.size.y - gl_FragCoord.y), n = face.xy, run = vec2(-n.y, n.x); ivec2 g = textureSize(veil, 0); if (c.w > texelFetch(veil, clamp(ivec2(s * 0.25), ivec2(0), g - 1), 0).x + 1.2 + c.w * F.lod.y * 2.0) discard; s /= F.size.xy;
  float low = size_.x, top = size_.y, tall = size_.z, up = size_.w, h = at_.z - low, under = top - at_.z, wide = c.w * F.lod.y, far = distance(F.eye.xyz, at_), house = hash1(uint(top * 2.0) + 31u), stone = (1.0 - smoothstep(330.0, 430.0, abs(at_.y - 20.0))) * step(-250.0, at_.x) * step(at_.x, 2840.0), offices = (1.0 - stone) * (1.0 - up) * step(7.0, tall);
  float grain = grainAt(vec2(dot(at_.xy, run), h), wide, 17.0), day = 0.0; if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); float kept = mix(1.0, roomAt(s), day); if (grain > kept * kept) discard; }
  vec2 bay = vec2(dot(at_.xy, run) / 3.4, (h - 1.0) / 3.9), q = fract(bay); float pane = offices * step(0.2, q.x) * step(q.x, 0.8) * step(0.22, q.y) * step(q.y, 0.76) * step(0.0, bay.y) * step(1.4, under); ivec2 cell = ivec2(floor(bay)); float lamp = handLight(at_.xy); vec3 sum = vec3(0.0);
  if (day < 1.0) {
    float on = step(hash1(uint(cell.x + 4096) * 131u + uint(max(cell.y, 0)) * 7u + uint(top * 4.0) * 977u), 0.08 + 0.34 * house * house); vec2 ring = ringLight(at_.xy, h * 0.05); float lit = exp(-h / 5.0) * (1.0 - up);
    float wall = mix(0.035 + 0.05 * house + 0.12 * lit, 0.06 + 0.2 * exp(-h / 10.0), stone), light = mix(wall, on * (0.7 + 0.6 * house) + 0.012, pane) * ring.x + ring.y * F.film.w; vec3 warm = mix(mix(vec3(0.80, 0.90, 1.0), F.tint[1].rgb, stone), vec3(1.0, 0.82, 0.58), max(max(pane, lit * 0.6), ring.y * 0.8));
    sum = warm * (light * F.more.x * lamp * mood(at_, far) * (1.0 - day));
    float edge = (1.0 - smoothstep(0.6, 1.3, wide)) * smoothstep(25.0, 90.0, F.eye.z - top) * (up > 0.5 ? 0.5 : 1.0) * step(4.0, tall) * step(under, wide * 1.1); if (F.dawn.w <= 0.0) sum += vec3(1.0, 0.95, 0.88) * (0.45 * edge * ring.x * F.more.x * mood(at_, far));
  }
  if (day > 0.0) { float tone = mix(0.16, 0.03, smoothstep(-0.06, 0.12, dot(n, vec2(0.57, -0.30)))), rule = step(under, 0.9) * 0.3 + (1.0 - pane) * offices * step(q.y, 0.07) * 0.10; sum += vec3((mix(tone, tone + 0.24, pane) + rule) * lamp * (1.0 + 1.6 * ringLight(at_.xy, 0.0).y) * day * faint(far)); }
  grain *= grain; color = vec4(sum * mix(1.0, 0.15 + 2.55 * grain, 0.85), 1.0);
}`;

// The flag: a sheet of cloth gl.js moves in the wind. FLAG_INK colors a spot on it, given in flag heights from its top corner by the pole.
const FLAG_INK = /* glsl */`
float star(vec2 q, float r) { vec2 k1 = vec2(0.809016994375, -0.587785252292), k2 = vec2(-0.809016994375, -0.587785252292), p = vec2(abs(q.x), -q.y); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r; vec2 b = 0.381966011250 * vec2(0.587785252292, 0.809016994375) - vec2(0.0, 1.0); float h = clamp(dot(p, b) / dot(b, b), 0.0, r); return length(p - b * h) * sign(p.y * b.x - p.x * b.y); }
vec3 flagInk(vec2 p, float px) { // how much white, red and blue there is here
  vec2 u = vec2(0.76, 7.0 / 13.0); float s = p.y * 13.0, k = floor(s), f = s - k, e = max(px * 13.0, 1e-4), odd = mod(k, 2.0), near = smoothstep(0.5 - e * 0.5, 0.5 + e * 0.5, f), red = 1.0 - odd; if (f < e * 0.5 && k > 0.5) red = mix(odd, 1.0 - odd, 0.5 + f / e); else if (f > 1.0 - e * 0.5 && k < 11.5) red = mix(1.0 - odd, odd, 0.5 - (1.0 - f) / e);
  float in_ = (1.0 - smoothstep(-px * 0.5, px * 0.5, p.x - u.x)) * (1.0 - smoothstep(-px * 0.5, px * 0.5, p.y - u.y)); vec3 o = vec3(1.0 - red, red, 0.0); if (in_ <= 0.0) return o;
  vec2 cell = vec2(u.x / 12.0, u.y / 10.0), g = floor(p / cell + 0.5); float best = 1.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 c = g + vec2(i, j); if (c.x < 1.0 || c.x > 11.0 || c.y < 1.0 || c.y > 9.0 || mod(c.x + c.y, 2.0) > 0.5) continue; best = min(best, star(p - c * cell, STAR_R)); }
  float w = 1.0 - smoothstep(-px * 0.6, px * 0.6, best); return mix(o, vec3(w, 0.0, 1.0 - w), in_);
}`;
export const FLAG = (small) => /* glsl */`${small ? '#version 300 es\nprecision highp float; uniform vec4 fit;' : HEAD}
layout(location = 0) in vec3 p; layout(location = 1) in vec3 n; layout(location = 2) in vec2 uv; uniform vec4 top, along; out vec3 norm, at_; out vec2 on;
void main() { on = uv; ${small ? 'norm = n; at_ = p; gl_Position = vec4(p.x * fit.x + fit.z, p.y * fit.y + fit.w, 0.5 - p.z * 0.4, 1.0);' : 'vec3 out_ = vec3(along.y, -along.x, 0.0); norm = along.xyz * n.x + vec3(0.0, 0.0, n.y) + out_ * n.z; at_ = top.xyz + (along.xyz * p.x + vec3(0.0, 0.0, p.y) + out_ * p.z) * top.w; gl_Position = F.vp * vec4(at_, 1.0);'} }`;
export const CLOTH = (small, radius) => /* glsl */`${small ? '#version 300 es\nprecision highp float; uniform vec3 inks[3];' : HEAD}
#define STAR_R ${radius.toFixed(5)}
${FLAG_INK}
in vec3 norm, at_; in vec2 on; uniform vec3 lamp; uniform vec4 how; uniform float much; out vec4 color; // how: in the shade, on the lit side, coming through, glinting
void main() {
  float px = max(length(vec2(dFdx(on.x), dFdy(on.x))), length(vec2(dFdx(on.y), dFdy(on.y)))); vec3 ink = flagInk(on, px), n = normalize(norm), see = ${small ? 'vec3(0.0, 0.0, 1.0)' : 'normalize(F.eye.xyz - at_)'}; float lit = max(dot(n, lamp), 0.0), thru = max(-dot(n, lamp), 0.0), shine = pow(max(dot(n, normalize(lamp + see)), 0.0), 24.0);
  ${small ? 'vec3 c = (inks[0] * ink.x + inks[1] * ink.y + inks[2] * ink.z) * (0.66 + 0.4 * lit + 0.14 * thru) + shine * 0.06; color = vec4(c, 1.0);'
  : 'vec3 c = (F.tint[6].rgb * F.tint[6].w * ink.x + F.tint[5].rgb * F.tint[5].w * ink.y + F.tint[7].rgb * F.tint[7].w * ink.z) * (how.x + how.y * lit * lit + how.z * thru) + how.w * shine; uvec2 q = uvec2(on * 420.0); float a = fract(sin(dot(vec2(q), vec2(12.9898, 78.233))) * 43758.5453); color = vec4(c * much * mix(0.72, 1.28, a), 1.0);'}
}`;

// The last two steps. MERGE blends with the frames before it, following the camera. SHOW develops the light the way film does.
const LAST = /* glsl */`${HEAD}
uniform sampler2D now, past, walls, built, kept;
ivec2 under(ivec2 p) { return ivec2(p.x, int(F.size.y) - 1 - p.y); } // the pictures are stored bottom up, and everything else counts from the top
float mark(ivec2 p) { return texelFetch(built, under(p), 0).x * 2.0 - 1.0; }
`;
export const MERGE = /* glsl */`${LAST}
out vec4 o;
void main() {
  vec2 at = vec2(gl_FragCoord.x, F.size.y - gl_FragCoord.y); ivec2 p = ivec2(at), top = ivec2(F.size.xy) - 1; vec3 color = texelFetch(now, under(p), 0).rgb, low = color, high = color, near = color;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { if (i == 0 && j == 0) continue; vec3 s = texelFetch(now, under(clamp(p + ivec2(i, j), ivec2(0), top)), 0).rgb; low = min(low, s); high = max(high, s); near += s; }
  float z = mark(p), n = 1.0; vec2 far = max(abs(at - F.cloth.xy) - F.cloth.zw, vec2(0.0)); if (z >= 1.0 && !(F.water.w > 0.5 && far.x + far.y <= 0.0)) color = mix(color, near / 9.0, 0.5);
  if (F.more.y > 0.0) { vec2 s = at / F.size.xy * 2.0 - 1.0; vec3 ray = F.fwd.xyz + F.right.xyz * s.x - F.up.xyz * s.y; ivec2 g = textureSize(walls, 0); float d = min(z < 1.0 ? away(z) : texelFetch(walls, min(p / 4, g - 1), 0).x, 6000.0); vec4 q = F.prev * vec4(F.eye.xyz + ray * d, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5;
    if (all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0))) && q.w > 0.0) { vec4 old = textureLod(past, uv, 0.0); vec3 give = (high - low) * 0.5 + 0.01, held = clamp(old.rgb, low - give, high + give); float off = dot(abs(held - old.rgb), vec3(1.0)) / (dot(old.rgb, vec3(1.0)) + 0.05); n = min(old.a * (1.0 - min(off, 0.7)) + 1.0, F.more.y); color = mix(held, color, 1.0 / n); } }
  o = vec4(color, n);
}`;
export const SHOW = /* glsl */`${LAST}
out vec4 o;
vec3 develop(vec3 c, float light, float hard) { vec3 x = pow(max(c * light, vec3(0.0)), vec3(hard)); return pow(max(x / (x + 1.0) * 1.03 - F.film.z, vec3(0.0)), vec3(1.0 / 2.2)); }
vec3 night(vec3 ray, float seen) { float up = ray.z / length(ray); if (seen > 90000.0 && up > 0.0) return mix(mix(F.sky[2].rgb, F.sky[1].rgb, smoothstep(0.0, 0.06, up)), F.sky[0].rgb, smoothstep(0.03, 0.27, up)); float d = min(min(seen, 20000.0), ray.z < 0.0 ? (F.eye.z - 3.0) / max(-ray.z, 1e-5) : 20000.0); return mix(F.sky[3].rgb, F.sky[2].rgb, (1.0 - smoothstep(0.0, 0.125, -up)) * smoothstep(200.0, 2400.0, d) * 0.96 + 0.04); }
vec3 behind(vec2 at, vec3 ray, ivec2 g) { vec2 q = at / 4.0 - 0.5, k = smoothstep(vec2(0.0), vec2(1.0), q - floor(q)); ivec2 i = ivec2(floor(q)), a = clamp(i, ivec2(0), g - 1), b = clamp(i + 1, ivec2(0), g - 1); return mix(mix(night(ray, texelFetch(walls, a, 0).x), night(ray, texelFetch(walls, ivec2(b.x, a.y), 0).x), k.x), mix(night(ray, texelFetch(walls, ivec2(a.x, b.y), 0).x), night(ray, texelFetch(walls, b, 0).x), k.x), k.y); }
vec2 quiet(vec2 p) { vec2 q = vec2(0.0); for (int i = 0; i < int(F.hush.x); i++) { vec4 k = F.loud[i]; if (k.x <= 0.0) continue; vec2 d = max(abs(p - F.words[i].xy) - F.words[i].zw, vec2(0.0)); float much = k.x * (1.0 - smoothstep(0.0, k.y, length(d))); q = max(q, vec2(much, much * k.z)); } if (F.water.w > 0.0) q *= mix(1.0, smoothstep(0.0, F.size.y * 0.03, length(max(abs(p - F.cloth.xy) - F.cloth.zw, vec2(0.0)))), F.water.w); return q; }
void main() {
  vec2 at = vec2(gl_FragCoord.x, F.size.y - gl_FragCoord.y), s = at / F.size.xy * 2.0 - 1.0; ivec2 p = ivec2(at), g = textureSize(walls, 0); vec3 ray = F.fwd.xyz + F.right.xyz * s.x - F.up.xyz * s.y, color = texelFetch(kept, under(p), 0).rgb, shown = vec3(0.0); float day = F.dawn.w > 0.0 ? dayAt(at.y) : 0.0, z = mark(p); vec2 hush = quiet(at);
  if (day < 1.0) { vec3 base = z < 1.0 ? night(ray, away(z)) : behind(at, ray, g), lit = min(develop(color, F.film.x, F.film.y), vec3(1.0)); float grain = fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5; if (hush.x > 0.0) { float k = hush.y / hush.x, most = mix(F.hush.w, F.hush.z, k); vec3 low = lit * mix(0.75, F.hush.y, k); lit = mix(lit, most * low / (low + most), hush.x); } shown = 1.0 - (1.0 - base) * (1.0 - lit) + grain / 255.0; }
  if (day > 0.0) { float dark = min(develop(color, F.ink[1].y, F.ink[1].z).g * 1.04, 1.0) * (1.0 - hush.x * 0.9); shown = mix(shown, mix(F.paper.rgb, F.pen.rgb, dark), day); }
  o = vec4(shown, 1.0);
}`;
