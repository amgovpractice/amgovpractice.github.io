// Draws the walls and columns in landmarks.js as points of light, the same way the city is drawn.
// Nothing is downloaded or stored. For every surface the card works out as many points as the picture has room for, each at its own fixed spot, so coming closer adds points between the old ones.
// First the solid shapes go into a depth map at full size, so a column hides exactly what's behind it. The same shapes seen from the sun give real shadows by day.
import { FRAME, POINT } from './shaders.js';

const MOST = 6000, FLOATS = 24, SUNMAP = 1024;
const SOLID = /* wgsl */`${FRAME}
@group(0) @binding(0) var<uniform> F: Frame;
@vertex fn vertex(@location(0) p: vec3f) -> @builtin(position) vec4f { return F.vp * vec4f(p, 1.0); }`;
const HOUSE = /* wgsl */`struct House { mid: vec4f, sun: vec4f, a: vec4f, b: vec4f }; // the middle and how far it reaches, where the sun stands, and the two directions across the sun's view`;
const SUN = /* wgsl */`${HOUSE}
@group(0) @binding(0) var<uniform> S: House;
@vertex fn vertex(@location(0) p: vec3f) -> @builtin(position) vec4f { let d = p - S.mid.xyz; return vec4f(dot(d, S.a.xyz) / S.mid.w, dot(d, S.b.xyz) / S.mid.w, 0.5 - 0.5 * dot(d, S.sun.xyz) / S.mid.w, 1.0); }`;
const DRAW = /* wgsl */`${POINT}${HOUSE}
// A flat piece: corner, side, side, facing. A round piece: middle of its foot and a 1, two radii, height and shape, angles. Then four numbers for its pattern, and light, taper, area, number.
struct Piece { o: vec4f, u: vec4f, v: vec4f, n: vec4f, q: vec4f, r: vec4f };
@group(1) @binding(0) var<storage, read> pieces: array<Piece>;
@group(1) @binding(1) var<storage, read> houses: array<House>;
@group(1) @binding(2) var shade: texture_depth_2d_array;
const TAU = 6.2831853; const PART = 1.0 / 4294967296.0;
// 1 on a line at 0 that is w wide, never thinner than about a pixel, and fainter when a pixel is wider than the line.
fn line(d: f32, w: f32, px: f32) -> f32 { let k = max(w, px * 0.7); return smoothstep(k, k * 0.4, abs(d)) * min(1.0, w / k); }
fn within(x: f32, a: f32, b: f32, px: f32) -> f32 { return smoothstep(a - px * 0.5, a + px * 0.5, x) * smoothstep(b + px * 0.5, b - px * 0.5, x); }
// How bright a point has to be to end up at this brightness once the picture is developed, and how dark by day.
fn nightOf(b: f32) -> f32 { let v = pow(clamp(b, 0.0, 0.985), 2.2) + F.film.z; return pow(v / (1.03 - v), 1.0 / F.film.y) / F.film.x; }
fn inkOf(d: f32) -> f32 { let v = pow(clamp(d, 0.0, 0.95) / 1.04, 2.2) + F.film.z; return pow(v / (1.03 - v), 1.0 / F.ink[1].z) / F.ink[1].y; }
// Column shapes: 0 straight, 1 Doric with a round cushion and a slab on top, 2 with a base and a flaring capital.
fn profile(shape: f32, t: f32, a: f32, b: f32) -> f32 {
  let body = mix(a, b, t * (0.72 + 0.28 * t)); if (shape < 0.5) { return mix(a, b, t); }
  if (shape < 1.5) { if (t > 0.966) { return a * 1.17; } return mix(body, a * 1.12, smoothstep(0.93, 0.966, t)); }
  if (t < 0.045) { return a * (1.26 - 2.0 * t); } if (t > 0.978) { return a * 1.3; } return mix(body, a * 1.22, smoothstep(0.885, 0.978, t) * smoothstep(0.885, 0.978, t));
}
struct Look { b: f32, d: f32, warm: f32, keep: f32 }; // brightness at night, darkness by day, how warm the light is, and whether there's anything here
fn look(P: Piece, x: f32, y: f32, w: f32, t: f32, px: f32, seed: u32) -> Look {
  let q = P.q; let round_ = P.o.w > 0.5; let H = select(length(P.v.xyz), P.u.z, round_); var o = Look(1.0, 0.0, select(P.v.w, P.v.z, round_), 1.0);
  switch u32(P.n.w + 0.5) {
    case 1u: { // bays of windows, with a pilaster between
      let bays = max(1.0, round(w / q.x)); let bay = w / bays; let k = floor(x / bay); let m = (x / bay - k - 0.5) * bay; let h = min(q.y, bay * 0.8) * 0.5; let glass = within(m, -h, h, px) * within(y, q.z * H, q.w * H, px); let trim = within(m, -h - 0.32, h + 0.32, px) * within(y, q.z * H - 0.25, q.w * H + 0.55, px) * (1.0 - glass);
      let lit = hash1(u32(k) * 7919u + u32(P.r.w) * 104729u); let pil = within(abs(m), bay * 0.5 - 0.42, bay, px); o.b = mix(1.0 + 0.16 * trim + 0.1 * pil, select(0.16, 1.25, lit < 0.34), glass); o.warm = mix(o.warm, 1.0, glass * step(lit, 0.34));
      o.d = 0.62 * glass + 0.34 * line(abs(m) - h - 0.32, 0.07, px) * within(y, q.z * H, q.w * H + 0.5, px) + 0.16 * line(abs(m) - bay * 0.5 + 0.42, 0.06, px) + 0.4 * line(y - q.w * H - 0.55, 0.1, px) * within(m, -h - 0.4, h + 0.4, px); }
    case 2u: { // a column: flutes that end below the capital
      let flute = cos(x / w * TAU * q.x); let deep = clamp(w / q.x / px * 0.5 - 0.6, 0.0, 1.0) * step(t, 0.93); o.b = 1.0 - 0.2 * deep * smoothstep(-0.2, -0.9, flute); o.d = 0.3 * deep * smoothstep(-0.1, -0.9, flute);
      if (P.u.w > 0.5) { o.d += 0.3 * line((t - 0.93) * H, 0.09, px); } if (P.u.w > 1.5) { o.d += 0.34 * step(0.885, t) * step(t, 0.975) * hash1(seed); } }
    case 3u: { let m = fract(x / q.x) - 0.5; let gap = smoothstep(0.42, 0.36, t) * within(abs(m) * q.x, q.x * 0.28, q.x, px); o.b = mix(1.0, 0.45, gap) * mix(0.82, 1.08, step(0.45, t)); o.d = 0.5 * gap + 0.45 * line(y - H * 0.44, 0.08, px) + 0.4 * line(y - H, 0.1, px) + 0.3 * line(y, 0.08, px); }
    case 4u: { let m = abs(fract(x / q.x) - 0.5); o.keep = max(step(m, q.y * 0.5), max(step(t, 0.16), step(0.84, t))); o.d = 0.24 + 0.3 * line(y - H, 0.08, px); }
    case 5u: { let m = fract(y / q.x); o.b = mix(0.7, 1.1, m); o.d = 0.4 * step(m, 0.4); }
    case 6u: { // garlands hung along the attic, a wreath where they meet
      let m = fract(x / q.x) - 0.5; let sag = y - H * (0.6 + 1.05 * m * m); let rope = line(sag, 0.3, px) * within(abs(m), -1.0, 0.44, px / q.x); let ringAt = length(vec2f((0.5 - abs(m)) * q.x, y - H * 0.84)); let wreath = line(ringAt - 0.55, 0.2, px); o.b = 1.0 + 0.22 * max(rope, wreath); o.d = 0.55 * max(rope, wreath) + 0.3 * line(y - 0.35, 0.08, px) + 0.22 * line(y - H * 0.96, 0.08, px); }
    case 7u: { // carved letters, too small to read from here
      let m = fract(x / q.x); let word = within(m, 0.16, 0.84, 0.02) * within(t, 0.28, 0.72, 0.04) * step(0.42, fract(x * 1.9 + floor(x / q.x) * 0.37)); let seal = line(length(vec2f(min(m, 1.0 - m) * q.x, (t - 0.5) * H)) - 0.36, 0.14, px); o.b = 1.0 - 0.22 * word + 0.15 * seal; o.d = 0.4 * word + 0.42 * seal + 0.34 * line(y - H, 0.08, px) + 0.3 * line(y, 0.08, px); }
    case 8u: { let m = abs(fract(x / w * q.x) - 0.5) * w / q.x; let rib = within(m, -1.0, 0.24, px); let hole = q.y * line(length(vec2f(m - w / q.x * 0.5, (t - 0.45) * H * 0.7)), 0.5, px); o.b = 0.86 + 0.26 * rib - 0.6 * hole; o.d = 0.4 * line(m - 0.24, 0.07, px) + 0.6 * hole + 0.08; }
    case 9u: { // a triangle: a bright molding along its sloping sides and shapes in the middle
      let W = length(P.u.xyz); let edge = (w * 0.5 - abs(x - w * 0.5)) * 2.0 * H / length(vec2f(W, 2.0 * H)); let rim = step(edge, q.x); let carve = hash1(u32(x * 1.6) * 733u + u32(y * 1.4) * 9173u) * within(y, 0.3, H * (0.92 - abs(x - w * 0.5) / W * 1.2), 0.2); o.b = mix(0.62 + 0.4 * carve, 1.12, rim); o.d = mix(0.3 + 0.34 * step(0.5, carve), 0.0, rim) + 0.5 * line(edge - q.x, 0.09, px) + 0.4 * line(edge, 0.09, px); }
    case 10u: { o.d = 0.3; o.b = 0.8 + 0.2 * t; }
    case 11u: { let cell = w / q.x; let m = (fract(x / cell) - 0.5) * cell; let h = q.y * cell * 0.5; let arch = q.w * H - max(0.0, abs(m) - h * 0.3) * 0.5; let glass = within(m, -h, h, px) * within(y, q.z * H, arch, px); o.b = mix(1.0, 0.24, glass); o.d = 0.62 * glass + 0.3 * line(abs(m) - h - 0.12, 0.06, px) * within(y, q.z * H, q.w * H, px) + 0.26 * line(abs(m) - cell * 0.5, 0.08, px); }
    case 12u: { let row = floor(y / q.x); let course = line(fract(y / q.x) * q.x, 0.05, px); let old = step(q.y, y); let own = hash1(u32(row) * 6151u + u32(x / 1.8 + 0.5 * (row % 2.0)) * 389u); o.b = (1.0 - 0.16 * course) * mix(1.0, 0.93, old) * (0.97 + 0.05 * own); o.d = 0.22 * course + 0.05 * old + 0.09 * own; }
    case 13u: { let W = length(P.u.xyz); let off = abs(x + (W - w) * 0.5 - W * 0.5); let hole = within(off, 1.25, 2.15, px) * within(y, 1.5, 2.3, px); o.b = mix(1.0, 0.75, hole); o.warm = mix(o.warm, 2.0, hole); o.d = 0.14 * line(fract(y / q.x) * q.x, 0.05, px) + 0.85 * hole; }
    case 14u: { o.d = 0.05; }
    default: { if (q.x > 0.0) { let row = floor(y / q.x); let along = x / (q.x * 2.4) + 0.5 * (row % 2.0); let joint = max(line(fract(y / q.x) * q.x, 0.05, px), line(fract(along) * q.x * 2.4, 0.05, px)); let own = hash1(u32(row + 50.0) * 7919u + u32(along + 90.0) * 389u); o.b = (1.0 - 0.2 * joint) * (0.93 + 0.12 * own); o.d = 0.24 * joint + 0.08 * own; } }
  }
  return o;
}
fn sunny(p: vec3f, n: vec3f, h: u32, luck: f32) -> f32 {
  let S = houses[h]; let d = p + n * 0.18 - S.mid.xyz; let uv = vec2f(dot(d, S.a.xyz), -dot(d, S.b.xyz)) / S.mid.w * 0.5 + 0.5; let j = vec2f(fract(luck * 7.13) - 0.5, fract(luck * 31.7) - 0.5) * 1.6;
  let near = textureLoad(shade, clamp(vec2i(uv * ${SUNMAP}.0 + j), vec2i(0), vec2i(${SUNMAP - 1})), h, 0); return step(0.5 - 0.5 * dot(d, S.sun.xyz) / S.mid.w, near + 0.3 / S.mid.w);
}
fn dot_(P: Piece, own: u32, total: f32, mirror: bool) {
  // Two points in three move on to new spots every frame, and over a few frames they add up to even stone. The third stays where it is, and that's the grain.
  let third = own / 3u; let i = select(third, 500000u + own - third + (u32(F.more.z) & 63u) * u32(ceil(total * 0.667)), own % 3u > 0u); let seed = u32(P.r.w); var s = f32(i * 3242174889u + seed * 2654435769u) * PART; var t = f32(i * 2447445414u + seed * 1640531527u) * PART; let luck = hash1(i * 31u + seed * 977u); let fresh = clamp((total - f32(own)) / (total * 0.12 + 1.0), 0.0, 1.0); if (fresh <= 0.0) { return; }
  var p: vec3f; var n: vec3f; var x: f32; var y: f32; var w: f32; var weigh = 1.0; let round_ = P.o.w > 0.5; var out: vec3f;
  // A little disorder, about half the gap between points, so they never line up into hatching. Then the spots are spread by area, for shapes that narrow toward the top.
  { let gap = 0.8 * sqrt(P.r.z / total); let wide = select(length(P.u.xyz), (P.v.y - P.v.x) * max(P.u.x, P.u.y), round_); let high = select(length(P.v.xyz), length(vec2f(P.u.z, P.u.x - P.u.y)), round_); s = abs(s + (hash1(i * 7u + seed * 3u + 5u) - 0.5) * min(0.3, gap / wide)); t = abs(t + (hash1(i * 13u + seed * 5u + 11u) - 0.5) * min(0.3, gap / high)); s = min(s, 2.0 - s - 1e-5); t = min(t, 2.0 - t - 1e-5); }
  let taper = select(P.r.y, P.u.y / P.u.x, round_); if (abs(taper - 1.0) > 0.01) { t = (1.0 - sqrt(max(0.0, 1.0 - t * (1.0 - taper * taper)))) / (1.0 - taper); }
  if (round_) {
    let a = mix(P.v.x, P.v.y, s); let r = profile(P.u.w, t, P.u.x, P.u.y); let e = 0.01; let slope = (profile(P.u.w, min(t + e, 1.0), P.u.x, P.u.y) - profile(P.u.w, max(t - e, 0.0), P.u.x, P.u.y)) / (2.0 * e * P.u.z); let dir = vec2f(cos(a), sin(a));
    p = P.o.xyz + vec3f(dir * r, P.u.z * t); n = normalize(vec3f(dir, -clamp(slope, -30.0, 30.0))); w = (P.v.y - P.v.x) * max(P.u.x, P.u.y); x = s * w; y = t * P.u.z; weigh = r / mix(P.u.x, P.u.y, t); out = select(vec3f(cos(P.v.w), sin(P.v.w), 0.0), vec3f(dir, 0.0), P.v.w > 90.0);
  } else { let k = mix(1.0, P.r.y, t); p = P.o.xyz + P.u.xyz * ((s - 0.5) * k + 0.5) + P.v.xyz * t; n = P.n.xyz; w = length(P.u.xyz) * k; x = s * w; y = t * length(P.v.xyz); out = n; }
  var eye = F.eye.xyz; if (mirror) { eye.z = 2.0 * F.water.x - eye.z; } let to = eye - p; let far = length(to); let facing = dot(n, to) / far; if (facing <= 0.02) { return; }
  var at = p; var hit = p; if (mirror) { // upside down in the pool, where the line from the eye to the mirror image crosses the water
    let tall = p.z - F.water.x; at.z = F.water.x - tall * (1.0 + 0.22 * luck * luck); hit = F.eye.xyz + (at - F.eye.xyz) * ((F.eye.z - F.water.x) / (F.eye.z - at.z)); if (hit.x < F.pool.x || hit.x > F.pool.z || hit.y < F.pool.y || hit.y > F.pool.w) { return; } at.y += 0.05 * tall * sin(hit.x * 1.9 + F.water.z * 1.3) * sin(hit.x * 0.43 - F.water.z * 0.7 + hit.y * 0.2);
  }
  let c = F.vp * vec4f(at, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { return; } let px = c.w * F.lod.y; let uv = vec2f(c.x, -c.y) / c.w * 0.5 + 0.5;
  if (mirror) { if (hidden(F.vp * vec4f(hit, 1.0))) { return; } } else if (blocked(c, 0.2 + px * min(4.0, 1.2 / facing))) { return; }
  let L = look(P, x, y, w, t, px, i * 131u + seed); if (L.keep < 0.5) { return; }
  var day = 0.0; if (F.dawn.w > 0.0) { day = dayAt(uv.y * F.size.y); let kept = mix(1.0, smoothstep(F.clear.x, F.clear.y, uv.x) * smoothstep(F.clear.w, F.clear.z, uv.y), day); if (luck > kept * kept) { return; } }
  let share = min(F.lod.z, facing * P.r.z / total * weigh / (px * px)) * fresh; let deep = select(P.u.w, P.n.z, round_); let kind = u32(P.n.w + 0.5); var sum = vec3f(0.0);
  let near = F.spot.w * smoothstep(1.0, 0.8, distance(p.xy, F.spot.xy) / F.spot.z); let under = distance(p.xy, F.hand.xy) / F.hand.z; let lamp = 1.0 + near + F.hand.w * exp(-under * under);
  if (day < 1.0) { // Floodlights stand on the ground out in front, a little to one side, so flat stone is even and round stone has a bright and a dark side.
    let l = normalize(vec3f(out.x * 0.84 - out.y * 0.54, out.y * 0.84 + out.x * 0.54, -0.3)); let flood = select((0.24 + 0.8 * pow(max(dot(n, l), 0.0), 0.75) + 0.6 * smoothstep(0.35, 0.8, n.z)) * mix(1.1, 0.86, t) * (0.92 + 0.13 * dot(n.xy, houses[seed / 65536u].sun.xy)), 1.0, kind == 10u); let ring = ringLight(p.xy, max(0.0, p.z - 8.0));
    // Bright stone is cream and stone with less light on it goes to gold, the way it looks under warm lamps. The dome and the Monument have whiter lamps. Red is only for the aircraft lights near the Monument's top, which breathe slowly.
    var b = min(0.985, P.r.x * L.b * flood); let full = smoothstep(0.2, 0.9, b); var tint = mix(vec3f(1.0, 0.77, 0.55), vec3f(1.0, 0.94, 0.83), full); tint = mix(tint, vec3f(1.0, 0.72, 0.42), clamp(L.warm, 0.0, 1.0) * 0.7); if (L.warm < 0.0) { tint = mix(vec3f(0.8, 0.86, 1.0), vec3f(1.0, 0.985, 0.95), full); } if (L.warm > 1.5) { tint = vec3f(1.0, 0.1, 0.06); b = 0.55 + 0.4 * sin(F.eye.w * 1.6); }
    let light = nightOf(b) * (ring.x + ring.y * 2.0) * mix(1.0, 3.0, smoothstep(450.0, 1500.0, far)); sum = tint * (light * F.more.x * lamp * share * exp(-far * F.mood.x) * (1.0 - day)); if (mirror) { sum *= F.water.y * (0.45 + 0.55 * luck); }
  }
  if (day > 0.0 && !mirror) { // By day the sun does the drawing: shadow is dark, sunlit stone is paper, and edges get a thin line.
    let h = seed / 65536u; let sun = max(dot(n, houses[h].sun.xyz), 0.0) * sunny(p, n, h, luck); let e = select(min(min(x, w - x), min(y, length(P.v.xyz) - y)), min(y, P.u.z - y), round_); let rim = select(0.0, 0.55, round_) * smoothstep(0.42, 0.1, facing) + 0.42 * line(e, 0.07, px) * select(1.0, 0.0, kind == 14u);
    let base = mix(0.5 + 0.2 * deep, 0.03, smoothstep(0.0, 0.5, sun)); sum += vec3f(inkOf(min(0.92, base + L.d * (0.75 + 0.25 * deep) + rim * (1.0 - base))) * share * lamp * day);
  }
  if (sum.g > 0.0) { shine(c, sum, luck); }
}
@compute @workgroup_size(128) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) { let b = batches[g.x]; let P = pieces[b.x]; let many = b.z & 0xffffu; for (var i = l; i < many; i += 128u) { dot_(P, b.y + i, bitcast<f32>(b.w), b.z > 0xffffu); } }`;

export async function createWalls(mall, list, { budget = 900000 } = {}) {
  const { device, layout, group, buf, frameBuf } = mall, B = GPUBufferUsage, T = GPUTextureUsage, CS = GPUShaderStage.COMPUTE, pieces = [], corners = [];
  list.forEach((b, k) => { b.from = pieces.length; b.first = corners.length / 3; for (const p of b.pieces) { p.house = k; pieces.push(p); } for (const v of b.tris) corners.push(v); b.to = pieces.length; b.count = corners.length / 3 - b.first; });
  const fill = (data, usage, label) => { const o = buf(data.byteLength, usage | B.COPY_DST, label); device.queue.writeBuffer(o, 0, data); return o; }, data = new Float32Array(pieces.length * FLOATS); pieces.forEach((p, k) => { data.set(p.data, k * FLOATS); data[k * FLOATS + 22] = p.area; data[k * FLOATS + 23] = p.data[23] + p.house * 65536; });
  const pieceBuf = fill(data, B.STORAGE, 'pieces'), mesh = fill(new Float32Array(corners), B.VERTEX, 'solid shapes'), turnBuf = buf(MOST * 16, B.STORAGE | B.COPY_DST, 'turns'), turns = new Uint32Array(MOST * 4), bits = new Float32Array(turns.buffer);
  const rows = new Float32Array(list.length * 16); list.forEach((b, k) => { const s = b.sun, l = Math.hypot(s[0], s[1]), a = [-s[1] / l, s[0] / l, 0], c = [s[1] * a[2] - s[2] * a[1], s[2] * a[0] - s[0] * a[2], s[0] * a[1] - s[1] * a[0]]; rows.set([...b.mid, b.radius, ...s, 0, ...a, 0, ...c, 0], k * 16); }); const houseBuf = fill(rows, B.STORAGE, 'houses');
  const buffers = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }], lEye = layout(GPUShaderStage.VERTEX, ['uniform']), lDraw = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: CS, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: CS, buffer: { type: 'read-only-storage' } }, { binding: 2, visibility: CS, texture: { sampleType: 'depth', viewDimension: '2d-array' } }] }), one = device.createPipelineLayout({ bindGroupLayouts: [lEye] });
  const depthOnly = (code, count) => device.createRenderPipelineAsync({ layout: one, vertex: { module: device.createShaderModule({ code }), buffers }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count } }), [pSolid, pSun, pDraw] = await Promise.all([depthOnly(SOLID, 4), depthOnly(SUN, 1), mall.compute([mall.lCity, lDraw], DRAW)]);
  // Shadows only have to be worked out once, because the sun stays where it is.
  const shade = device.createTexture({ size: [SUNMAP, SUNMAP, list.length], format: 'depth32float', usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING }), e0 = device.createCommandEncoder(); list.forEach((b, k) => { const u = fill(rows.slice(k * 16, k * 16 + 16), B.UNIFORM, 'sun'), r = e0.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shade.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1 }), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } }); r.setPipeline(pSun); r.setBindGroup(0, group(lEye, [{ buffer: u }])); r.setVertexBuffer(0, mesh); r.draw(b.count, 1, b.first); r.end(); }); device.queue.submit([e0.finish()]);
  const gEye = group(lEye, [{ buffer: frameBuf }]), gDraw = group(lDraw, [{ buffer: pieceBuf }, { buffer: houseBuf }, shade.createView({ dimension: '2d-array' })]), marks = { list, drawn: 0, budget, on: true }; let gCity, made, many = 0, shown = [];
  // Which buildings are in the picture, and how many points each surface gets.
  function choose() {
    const c = mall.camera, m = mall.view, per = mall.per * 1.8, plan = [], tall = 1 / Math.tan(c.fov / 2), wide = tall * mall.shared.H / mall.shared.W; let want = 0; shown = []; many = 0; marks.drawn = 0; if (!marks.on) return;
    for (const b of list) { const [x, y, z] = b.mid, R = b.radius, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < -R || R * tall / Math.max(w, 1) < 0.01 || Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) > w + R * (wide + 1) || Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) > w + R * (tall + 1)) continue; shown.push(b);
      for (let flip = 0; flip <= (mall.mirror && b.mid[0] < 100 ? 1 : 0); flip++) { const ez = flip ? 2 * mall.water[0] - c.z : c.z; for (let k = b.from; k < b.to; k++) { const p = pieces[k], dx = c.x - p.mid[0], dy = c.y - p.mid[1], dz = ez - p.mid[2], d = Math.max(3, Math.hypot(dx, dy, dz)); let facing = 0.5; if (p.face) { facing = (dx * p.face[0] + dy * p.face[1] + dz * p.face[2]) / d; if (facing < -p.reach / d) continue; facing = Math.max(facing, Math.min(0.3, p.reach / d)); } const near = Math.max(3, d - p.reach), n = Math.min(p.area * 900, p.area * per * facing / (near * near)) * (flip ? 0.4 : 1); if (n < 0.4) continue; plan.push([k, n, flip]); want += n; } } }
    const cut = Math.min(1, marks.budget / Math.max(1, want)); for (const [k, n0, flip] of plan) { const n = Math.max(1, n0 * cut), all = Math.ceil(n); marks.drawn += all; for (let at = 0; at < all && many < MOST; at += 4096) { const q = many++ * 4; turns[q] = k; turns[q + 1] = at; turns[q + 2] = Math.min(4096, all - at) | (flip ? 65536 : 0); bits[q + 3] = n; } }
  }
  marks.solid = (r) => { if (mall.turn(3) || !made) { choose(); if (many) device.queue.writeBuffer(turnBuf, 0, turns, 0, many * 4); } if (!shown.length) return; r.setPipeline(pSolid); r.setBindGroup(0, gEye); r.setVertexBuffer(0, mesh); for (const b of shown) r.draw(b.count, 1, b.first); };
  marks.light = (e) => { if (!many) return; if (made !== mall.shared) { made = mall.shared; gCity = mall.cityGroup(turnBuf); } const p = e.beginComputePass({ timestampWrites: mall.clock.pass('columns') }); p.setPipeline(pDraw); p.setBindGroup(0, gCity); p.setBindGroup(1, gDraw); p.dispatchWorkgroups(many); p.end(); };
  return marks;
}
