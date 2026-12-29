// The cloth, the points that fly to it, and how they turn into it when they land.
import { STAR, WGSL as STARS } from '../flag.js';
import { FRAME, POINT } from './shaders.js';

export const NX = 96, NY = 51; // the cloth's grid. A square is a fiftieth of the flag's height
export const AIR = /* wgsl */`
struct Air {
  top: vec4f,    // the top of the pole side in the city, and how many meters tall the flag is
  along: vec4f, up: vec4f, out: vec4f, // which way the flag runs, which way is up, and which way it faces. The first fourth number is the share of points that stay home, the second goes with source, and the third says how quickly landed points turn into cloth
  lamp: vec4f,   // where its light comes from, and how much reaches the shaded folds
  lamp2: vec4f,  // how much of it lands on the lit side, shines through, and glints, and how far points differ in brightness
  cloth: vec4f,  // time, length of one step, wind, weight
  fly: vec4f,    // length of one step, seconds since the last call, 1 to gather or 2 to go home, city time
  source: vec4f, // where the call came from, how quickly its ring picks up speed, how fast points fly
  patch_: vec4f, // the ground it lights: one corner, how wide, how brightly
  many: vec4f,   // how many points lift, one over their usual light, how fast the cloth's time runs, how bright the flag is
  sheet: mat4x4f, // from the city to the picture of the cloth
};
const NX = ${NX}; const NY = ${NY};
// Every point belongs to the grid point of the cloth it sits closest to.
fn patchOf(uv: vec2f) -> u32 { let q = vec2u(uv * vec2f(${NX - 1}.0, ${NY - 1}.0) + 0.5); return q.y * ${NX}u + q.x; }`;

// ---------- Cloth ----------
// Each grid point finds the spot where its own weight, its speed and the pull of twelve neighbors balance (vertex block descent, Chen and others, 2024).
// Five colors: no two points of one color pull on each other, so a whole color can move at once.
const CLOTH = /* wgsl */`${AIR}
const CELL = ${1.9 / (NX - 1)};
@group(0) @binding(0) var<uniform> A: Air;
@group(0) @binding(1) var<storage, read_write> x: array<vec4f>;    // where each grid point is, in flag heights
@group(0) @binding(2) var<storage, read_write> was: array<vec4f>;  // where it was a step ago
@group(0) @binding(3) var<storage, read_write> v: array<vec4f>;    // how fast it's going
@group(0) @binding(4) var<storage, read_write> y: array<vec4f>;    // where it would go if nothing held it
fn id(i: i32, j: i32) -> i32 { return j * NX + i; }
fn pinned(i: i32, j: i32) -> bool { return i == 0 && (j == 0 || j == NY - 1); } // it hangs by the two corners at the pole, the way a real flag does
fn rest(i: i32, j: i32) -> vec3f { return vec3f(f32(i) * CELL, -f32(j) / f32(NY - 1), 0.0); }
`;
export const PUSH = /* wgsl */`${CLOTH}
// Wind that carries its own swirls along with it.
fn wind(p: vec3f, t: f32) -> vec3f {
  let U = A.cloth.z; let q = p.x - t * U * 0.8; let a = sin(q * 2.3 + p.y * 1.7 + t * 0.31); let b = sin(q * 4.1 - p.y * 3.1 + 1.3 + t * 0.53); let c = sin(p.y * 2.7 + t * 0.9); let g = sin(t * 0.47) * 0.5 + sin(t * 1.13 + 2.0) * 0.3;
  return vec3f(U * (1.0 + 0.16 * g + 0.10 * b), U * (0.05 + 0.10 * a), U * (0.17 * a + 0.14 * b + 0.07 * c + 0.10 * g));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = i32(g.x); if (k >= NX * NY) { return; } let i = k % NX; let j = k / NX; let h = A.cloth.y; let p = was[k].xyz;
  if (pinned(i, j)) { x[k] = vec4f(rest(i, j), 0.0); y[k] = x[k]; return; }
  let du = was[id(min(i + 1, NX - 1), j)].xyz - was[id(max(i - 1, 0), j)].xyz; let dv = was[id(i, max(j - 1, 0))].xyz - was[id(i, min(j + 1, NY - 1))].xyz; let n = cross(du, dv); let size = length(n); let nn = n / max(size, 1e-9);
  let spanU = f32(min(i + 1, NX - 1) - max(i - 1, 0)); let spanV = f32(min(j + 1, NY - 1) - max(j - 1, 0)); let area = size / (CELL * CELL * spanU * spanV);
  let air = wind(p, A.cloth.x) - v[k].xyz; let into = dot(air, nn); let push = nn * into * (abs(into) + 0.25) * 9.0 * area + air * 0.12;
  let a = push - vec3f(0.0, A.cloth.w, 0.0); y[k] = vec4f(p + v[k].xyz * h + a * h * h, 0.0); x[k] = vec4f(p + v[k].xyz * h, 0.0);
}`;
// Which fifth of the grid this round is about comes in as the number of layers asked for, and only the first layer works. That saves the processor half of what it has to say.
export const HOLD = /* wgsl */`${CLOTH}
override STIFF = 5.0e6;
@compute @workgroup_size(4, 16) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) many: vec3u) {
  if (g.z > 0u) { return; } let j = i32(g.y); let i = i32(g.x) * 5 + (i32(many.z) - 1 + 5 * NY - 2 * j) % 5; if (i >= NX || j >= NY || pinned(i, j)) { return; }
  let k = id(i, j); let p = x[k].xyz; let m = 1.0 / (A.cloth.y * A.cloth.y); var f = (y[k].xyz - p) * m; var a = m; var b = m; var c = m; var d = 0.0; var e = 0.0; var o = 0.0; // the matrix is a b c down the middle, d e o beside it
  for (var s = 0; s < 12; s++) {
    let step = array<vec2i, 12>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1), vec2i(1, 1), vec2i(-1, -1), vec2i(1, -1), vec2i(-1, 1), vec2i(2, 0), vec2i(-2, 0), vec2i(0, 2), vec2i(0, -2))[s]; let q = vec2i(i, j) + step; if (q.x < 0 || q.y < 0 || q.x >= NX || q.y >= NY) { continue; }
    let L = CELL * select(select(2.0, 1.41421, s < 8), 1.0, s < 4); let r = p - x[id(q.x, q.y)].xyz; let l = max(length(r), 1e-7); if (s >= 8 && l > L) { continue; }
    let kk = STIFF * select(select(0.006, 0.12, s < 8), 1.0, s < 4) * select(1.0, 0.25, s < 8 && l < L); let n = r / l; f -= n * (kk * (l - L)); let side = kk * max(0.0, 1.0 - L / l); let main_ = kk - side;
    a += side + main_ * n.x * n.x; b += side + main_ * n.y * n.y; c += side + main_ * n.z * n.z; d += main_ * n.x * n.y; e += main_ * n.x * n.z; o += main_ * n.y * n.z;
  }
  let c1 = vec3f(b * c - o * o, e * o - d * c, d * o - b * e); let det = a * c1.x + d * c1.y + e * c1.z; let r2 = vec3f(c1.y, a * c - e * e, d * e - a * o); let r3 = vec3f(c1.z, r2.z, a * b - d * d);
  x[k] = vec4f(p + vec3f(dot(c1, f), dot(r2, f), dot(r3, f)) / det, 0.0);
}`;
export const SETTLE = /* wgsl */`${CLOTH}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = i32(g.x); if (k >= NX * NY) { return; } let i = k % NX; let j = k / NX; if (pinned(i, j)) { v[k] = vec4f(0.0); return; }
  // Threads don't stretch: nothing gets farther from a corner it hangs by than the cloth is long.
  var p = x[k].xyz; for (var c = 0; c < 2; c++) { let hold = rest(0, c * (NY - 1)); let off = p - hold; let l = length(off); let most = length(rest(i, j) - hold) * 1.01; if (l > most) { p = hold + off * (most / l); } } x[k] = vec4f(p, 0.0);
  v[k] = vec4f((p - was[k].xyz) / A.cloth.y * 0.9985, 0.0);
}`;
// Writes the cloth down as three small pictures, so a million points can look up where it is, which way it faces and how fast it moves.
export const SHOW = /* wgsl */`${CLOTH}
@group(1) @binding(0) var bend: texture_storage_2d<rgba16float, write>;
@group(1) @binding(1) var facing: texture_storage_2d<rgba16float, write>;
@group(1) @binding(2) var going: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var<storage, read> landed: array<u32>;
@group(1) @binding(4) var<storage, read_write> cover: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = i32(g.x); let j = i32(g.y); if (i >= NX || j >= NY) { return; } let k = id(i, j);
  var n = vec3f(0.0); for (var s = 1; s < 3; s++) { let du = x[id(min(i + s, NX - 1), j)].xyz - x[id(max(i - s, 0), j)].xyz; let dv = x[id(i, max(j - s, 0))].xyz - x[id(i, min(j + s, NY - 1))].xyz; n += normalize(cross(du, dv)); }
  n = normalize(n);
  // How far the cloth sinks below its surroundings here. Less light reaches the bottom of a fold.
  let hollow = dot((x[id(max(i - 4, 0), j)].xyz + x[id(min(i + 4, NX - 1), j)].xyz + x[id(i, max(j - 4, 0))].xyz + x[id(i, min(j + 4, NY - 1))].xyz) * 0.25 - x[k].xyz, n);
  // How much of this piece has arrived. The picture takes a few frames to forget a speck, and the cloth comes up at that same speed, so the light is never there twice.
  // On slow internet some of the points are still being downloaded when the rest take off. A piece that has nobody yet fills in by itself once a normal flight would be over, and a piece that's there doesn't open up again when more points come in.
  let here = min(1.0, f32(landed[k]) / f32(max(landed[NX * NY + k], 1u))); let up = abs(A.fly.z - 1.0) < 0.5; let goal = select(here, max(max(here, cover[k]), smoothstep(9.5, 12.5, A.fly.y)), up);
  cover[k] += (goal - cover[k]) * A.out.w;
  textureStore(bend, vec2i(i, j), vec4f(x[k].xyz - rest(i, j), cover[k])); textureStore(facing, vec2i(i, j), vec4f(n, hollow)); textureStore(going, vec2i(i, j), vec4f(v[k].xyz, 0.0));
}`;

const RIDE = /* wgsl */`
fn onCloth(uv: vec2f) -> vec2f { return (uv * vec2f(${NX - 1}.0, ${NY - 1}.0) + 0.5) / vec2f(${NX}.0, ${NY}.0); }
fn world(d: vec3f) -> vec3f { return A.along.xyz * d.x + A.up.xyz * d.y + A.out.xyz * d.z; }
fn spot(uv: vec2f, d: vec3f) -> vec3f { return A.top.xyz + world(vec3f(uv.x * 1.9 + d.x, d.y - uv.y, d.z)) * A.top.w; }`;

// The flag is the brightest thing for a mile, so it lights the ground. This adds up what each piece of cloth sends down, for a coarse map around its foot.
// The cloth has a little shine, so a fold throws most of its light the way it faces, and the light on the ground moves when the folds do.
export const CAST = /* wgsl */`${AIR}
@group(0) @binding(0) var<uniform> A: Air;
@group(0) @binding(1) var bend: texture_2d<f32>;
@group(0) @binding(2) var facing: texture_2d<f32>;
@group(0) @binding(3) var soft: sampler;
@group(0) @binding(4) var<storage, read> ink: array<vec4f>;
@group(0) @binding(5) var cast_: texture_storage_2d<rgba16float, write>;
${RIDE}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec3f(A.patch_.xy + (vec2f(g.xy) + 0.5) / 48.0 * A.patch_.z, 14.0); var sum = vec3f(0.0);
  for (var k = 0u; k < 130u; k++) {
    let uv = vec2f(f32(k % 10u) + 0.5, f32(k / 10u) + 0.5) / vec2f(10.0, 13.0); let at = onCloth(uv); let q = spot(uv, textureSampleLevel(bend, soft, at, 0.0).xyz); let n = world(textureSampleLevel(facing, soft, at, 0.0).xyz);
    let to = p - q; let d2 = dot(to, to); let dir = to / sqrt(d2); let face = abs(dot(n, dir)); sum += ink[k].rgb * ((0.25 * face + 2.2 * pow(face, 6.0)) * max(-dir.z, 0.0) / d2);
  }
  textureStore(cast_, g.xy, vec4f(sum * A.top.w * A.top.w * 1.9 / 130.0 * A.patch_.w, 0.0));
}`;

// ---------- Flight ----------
export const FLIGHT = /* wgsl */`${POINT}${AIR}
@group(1) @binding(0) var<uniform> A: Air;
@group(1) @binding(1) var<storage, read> seats: array<u32>;
@group(1) @binding(2) var<storage, read_write> state: array<vec4u>; // where a point is, and its speed in one number
@group(1) @binding(3) var bend: texture_2d<f32>;
@group(1) @binding(4) var facing: texture_2d<f32>;
@group(1) @binding(5) var going: texture_2d<f32>;
@group(1) @binding(6) var<storage, read_write> landed: array<atomic<u32>>; // how many points each piece of cloth has by now, then how many it's waiting for
override DRAW = true;
${RIDE}
const FAST = 900.0; // the most a point can do, in meters a second
fn openSpeed(v: u32) -> vec3f { return (vec3f(vec3u(v, v >> 11u, v >> 22u) & vec3u(2047u, 2047u, 1023u)) / vec3f(1023.5, 1023.5, 511.5) - 1.0) * FAST; }
const LANDED = 0xffffffffu; // in place of a speed, for a point that has become cloth. The cloth knows where it is
fn packSpeed(s: vec3f, n: vec3f) -> u32 { let v = vec3u(clamp((s / FAST + 1.0) * vec3f(1023.5, 1023.5, 511.5) + n - 0.5, vec3f(0.0), vec3f(2047.0, 2047.0, 1022.0))); return v.x | (v.y << 11u) | (v.z << 22u); }
fn swirl(q: vec3f) -> vec3f { return vec3f(sin(q.z) + cos(q.y), sin(q.x) + cos(q.z), sin(q.y) + cos(q.x)); } // a flow that turns and never bunches up
@compute @workgroup_size(128) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = batches[g.x]; let t = tiles[b.z]; let first = bitcast<u32>(t.a) + b.w; let dt = A.fly.x; let S = A.top.w; let gather = A.fly.z < 1.5;
  for (var i = l; i < b.y; i += 128u) {
    let luck = hash1(first + i); let stays = fract(luck * 57.31) < A.along.w; var s = vec4u(0u); if (!stays) { s = state[first + i]; } let on = s.w == LANDED; if (on && gather) { continue; }
    let p = points[b.x + i]; let home = unpackPoint(p, t); let seat = seats[first + i]; let uv = vec2f(vec2u(seat, seat >> 15u) & vec2u(32767u)) / 32767.0; let ink = seat >> 30u; let at = onCloth(uv);
    let sits = spot(uv, textureSampleLevel(bend, soft, at, 0.0).xyz);
    var x = bitcast<vec3f>(s.xyz); var v = openSpeed(s.w); if (all(s == vec4u(0u))) { x = home; v = vec3f(0.0); }
    // The call spreads out from where it was made, in gusts, so neighbors leave together.
    let out_ = home.xy * (1.0 / 170.0); let gust = 0.55 + 0.27 * sin(out_.x * 1.3 + 0.9 * sin(out_.y)) + 0.27 * sin(out_.y * 1.7 + 1.1 * sin(out_.x * 0.6 + 2.0));
    let wait_ = select((1.0 - uv.x) * 1.1 + gust * 0.9 + luck * 0.35, log(1.0 + distance(home.xy, A.source.xy) * A.source.z) * A.up.w + gust * 0.7 + luck * 0.35, gather); let age = A.fly.y - wait_; let toFlag = gather == (age > 0.0) && !stays;
    if (on) { if (toFlag) { continue; } atomicSub(&landed[patchOf(uv)], 1u); x = sits; v = world(textureSampleLevel(going, soft, at, 0.0).xyz) * S * A.many.z; } // called home, so it's a speck again
    if (A.fly.y > 1e5) { x = home; v = vec3f(0.0); if (!stays) { state[first + i] = vec4u(0u, 0u, 0u, LANDED); atomicAdd(&landed[patchOf(uv)], 1u); continue; } } else if (dt > 0.0 && !stays) {
      let goal = select(home, sits, toFlag); let d = goal - x; let far = length(d); let way = d / max(far, 1e-3); let open = far / (far + 25.0); let loose = smoothstep(15.0, 300.0, far) * exp(-max(age - 4.0, 0.0) * 1.4); let wake = select(1.0, smoothstep(0.0, 1.5, age), age > 0.0);
      let q = x * (1.0 / 240.0) + vec3f(0.0, 0.0, A.fly.w * 0.22); let turn = swirl(q) * 62.0 + swirl(q * 2.9 + 1.7) * 30.0;
      let speed = min(far * 2.3, max(A.source.w * (0.62 + 0.76 * luck), distance(home, sits) * (0.27 + 0.07 * luck))); let side = normalize(cross(way, vec3f(0.13, 0.21, 0.97)) + 1e-4); let lift = select(vec3f(0.0), vec3f(0.0, 0.0, 95.0) * exp(-max(age, 0.0) * 0.9), toFlag && gather);
      let carried = select(vec3f(0.0), world(textureSampleLevel(going, soft, at, 0.0).xyz) * S * A.many.z * (1.0 - open), toFlag);
      let want = (way * speed * open + (side * speed * 0.55 * sin(q.x * 0.7 + q.y * 1.1 + 0.6) + turn) * loose) * wake + lift * loose + carried; let rate = mix(3.6, 1.25, smoothstep(40.0, 700.0, far));
      v += (want - v) * (1.0 - exp(-rate * dt)); x += v * dt; x.z = max(x.z, min(home.z, 3.0));
      // Close to where it belongs, a point is caught and held. At home it ends up exactly where it started.
      let catch_ = 1.0 - exp(-dt * 9.0 * smoothstep(34.0, 4.0, far)); x += (goal - x) * catch_; v *= 1.0 - catch_ * 0.8; if (!toFlag && distance(x, home) < 0.03) { x = home; v = vec3f(0.0); }
      // Within about a pixel of its place it stops being a speck and becomes cloth. The longer it has been after a fold that moves, the less picky it is.
      if (toFlag && distance(x, sits) < 0.6 + 0.3 * clamp(age - 3.0, 0.0, 5.0)) { state[first + i] = vec4u(0u, 0u, 0u, LANDED); atomicAdd(&landed[patchOf(uv)], 1u); continue; }
      state[first + i] = vec4u(bitcast<vec3u>(x), packSpeed(v, vec3f(luck, fract(luck * 7.13), fract(luck * 13.7))));
    }
    if (!DRAW) { continue; }
    var w = x; if (all(x == home)) { w = dust(x, luck); } let c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { continue; }
    let gone = distance(x, home); if (gone < 60.0 && hidden(c)) { continue; }
    let to = F.eye.xyz - w; let far = length(to); let wide = c.w * F.lod.y; let pixel = wide * wide; let lifted = smoothstep(0.5, 60.0, gone); var light = vec3f(0.0);
    // At home it's the same light as the rest of the city. The ones that stay take over the light of their neighbors, so the streets never go black.
    if (lifted < 1.0) { let left = select(1.0 - smoothstep(0.5, 5.0, age), smoothstep(0.0, 1.6, age), gather); light = speck(w, c, p, t, (f32(b.w + i) + 0.5) * t.inv) * ((1.0 - lifted) / (1.0 - (1.0 - A.along.w) * left)); }
    if (lifted > 0.0) {
      // Every point takes its own light along. A speck from the edge of a roof is still brighter than one from a street, so the cloth shows what it's made of.
      // Nothing hides anything here. Where the cloth turns edge-on or folds over itself more points share a pixel, and their light adds up.
      let spark = f32((p.y >> 4u) & 63u) * (1.0 / 31.0); let each = min(F.lod.z, 1.9 * S * S / (A.many.x * pixel)) * mix(1.0, min(spark * spark * A.many.y, 6.0), A.lamp2.w) * A.many.w; let kind = (p.y >> 10u) & 7u;
      let fn_ = textureSampleLevel(facing, soft, at, 0.0); let n = world(normalize(fn_.xyz)); let deep = exp(-max(fn_.w, 0.0) * 30.0); let see = to / far; let lamp = A.lamp.xyz; let lit = max(dot(n, lamp), 0.0); let thru = max(-dot(n, lamp), 0.0); let shine_ = pow(max(dot(n, normalize(lamp + see)), 0.0), 24.0);
      let onFlag = F.tint[select(select(6u, 5u, ink == 1u), 7u, ink == 2u)]; let cloth = onFlag.rgb * onFlag.w * (A.lamp.w * deep + A.lamp2.x * lit * lit * mix(1.0, deep, 0.6) + A.lamp2.y * thru) + vec3f(A.lamp2.z) * shine_; let sat = smoothstep(150.0, 14.0, distance(x, sits));
      light += mix(F.tint[kind].rgb * 0.4, cloth, sat) * (each * lifted * select(exp(-max(age, 0.0) * 0.75), 1.0, gather));
    }
    shine(c, light, luck);
  }
}`;
// How many points each piece of cloth is waiting for. Only runs when new ones have come in.
export const COUNT = /* wgsl */`${POINT}${AIR}
@group(1) @binding(0) var<uniform> A: Air;
@group(1) @binding(1) var<storage, read> seats: array<u32>;
@group(1) @binding(6) var<storage, read_write> landed: array<atomic<u32>>;
@compute @workgroup_size(128) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = batches[g.x]; let first = bitcast<u32>(tiles[b.z].a) + b.w;
  for (var i = l; i < b.y; i += 128u) { if (fract(hash1(first + i) * 57.31) < A.along.w) { continue; } let seat = seats[first + i]; atomicAdd(&landed[u32(NX * NY) + patchOf(vec2f(vec2u(seat, seat >> 15u) & vec2u(32767u)) / 32767.0)], 1u); }
}`;

// ---------- The cloth you see ----------
// The points that have landed, drawn as one piece of cloth. Its colors come out developed, the way film would show them, so a pixel that's half star and half blue is halfway between the two and every edge is clean. FINISH turns them back into light and adds the specks still on their way.
export const SHEET = /* wgsl */`${FRAME}${AIR}${STARS}
@group(0) @binding(0) var<uniform> A: Air;
@group(0) @binding(1) var<uniform> F: Frame;
@group(0) @binding(2) var bend: texture_2d<f32>;
@group(0) @binding(3) var facing: texture_2d<f32>;
@group(0) @binding(4) var soft: sampler;
${RIDE}
struct Spot { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) at: vec3f, @location(2) cover: f32 };
@vertex fn place(@builtin(vertex_index) k: u32) -> Spot { let q = vec2u(k % ${NX}u, k / ${NX}u); let uv = vec2f(q) / vec2f(${NX - 1}.0, ${NY - 1}.0); let b = textureLoad(bend, q, 0); var o: Spot; o.at = spot(uv, b.xyz); o.pos = A.sheet * vec4f(o.at, 1.0); o.uv = uv; o.cover = b.w; return o; }
fn develop(c: vec3f) -> vec3f { let x = pow(max(c * F.film.x, vec3f(0.0)), vec3f(F.film.y)); return pow(max(x / (x + 1.0) * 1.03 - F.film.z, vec3f(0.0)), vec3f(1.0 / 2.2)); }
// What color the flag is at a spot, as shares of white, red and blue. p is in flag heights from the top of the pole side, and wide is how much of the flag one pixel covers, across and down.
fn redTo(t: f32) -> f32 { return floor(t * 0.5) + min(fract(t * 0.5) * 2.0, 1.0); }
fn inkOf(p: vec2f, wide: vec2f) -> vec3f {
  let e = max(wide, vec2f(1e-5)); let a = clamp((p.y - e.y * 0.5) * 13.0, 0.0, 13.0); let b = clamp((p.y + e.y * 0.5) * 13.0, 0.0, 13.0); let red = (redTo(b) - redTo(a)) / max(b - a, 1e-5);
  let q = clamp((vec2f(0.76, 7.0 / 13.0) - p) / e + 0.5, vec2f(0.0), vec2f(1.0)); let blue = q.x * q.y; if (blue <= 0.0) { return vec3f(1.0 - red, red, 0.0); }
  let star = clamp(0.5 - flagStarDistance(flagNearestStar(p), ${STAR.radius}) / (0.5 * (e.x + e.y)), 0.0, 1.0); return mix(vec3f(1.0 - red, red, 0.0), vec3f(star, 0.0, 1.0 - star), blue);
}
// Threads: short lines across and down, a pixel or two wide however far away the flag is.
fn hash(n: u32) -> f32 { var h = n * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return f32(h >> 12u) / 1048576.0; }
fn thread(q: vec2f) -> f32 { let i = floor(q); let f = fract(q); let u = f * f * (3.0 - 2.0 * f); let k = u32(i32(i.x) + 4096) + u32(i32(i.y) + 4096) * 16384u; return mix(mix(hash(k), hash(k + 1u), u.x), mix(hash(k + 16384u), hash(k + 16385u), u.x), u.y); }
fn weaveAt(p: vec2f, a: f32) -> f32 { return thread(p / vec2f(a * 5.0, a)) + thread(p.yx / vec2f(a * 5.0, a) + 700.0) - 1.0; }
fn weave(p: vec2f, wide: f32) -> f32 { let l = log2(max(wide, 1e-4) * 1.5); let a = exp2(floor(l)); return mix(weaveAt(p, a), weaveAt(p, a * 2.0), fract(l)); }
@fragment fn main(i: Spot) -> @location(0) vec4f {
  let p = i.uv * vec2f(1.9, 1.0); let wide = vec2f(length(vec2f(dpdx(p.x), dpdy(p.x))), length(vec2f(dpdx(p.y), dpdy(p.y)))); let f = textureSampleLevel(facing, soft, onCloth(i.uv), 0.0); let n = world(normalize(f.xyz)); let see = normalize(F.eye.xyz - i.at); let lamp = A.lamp.xyz;
  let deep = exp(-max(f.w, 0.0) * 30.0); let lit = max(dot(n, lamp), 0.0); let thru = max(-dot(n, lamp), 0.0); let glint = A.lamp2.z * pow(max(dot(n, normalize(lamp + see)), 0.0), 24.0); let shade = A.lamp.w * deep + A.lamp2.x * lit * lit * mix(1.0, deep, 0.6) + A.lamp2.y * thru;
  let much = i.cover * A.many.w * (1.0 + 0.16 * weave(p, max(wide.x, wide.y))) / max(abs(dot(n, see)), 0.62); // seen from the side, more threads share a pixel
  let ink = inkOf(p, wide); var c = vec3f(0.0); for (var k = 0u; k < 3u; k++) { if (ink[k] > 0.0) { let t = F.tint[array<u32, 3>(6u, 5u, 7u)[k]]; c += develop((t.rgb * t.w * shade + glint) * much) * ink[k]; } }
  return vec4f(c, i.cover);
}`;

// ---------- The small flag ----------
// The same cloth from straight in front, with its own handful of points. Each pixel shows the average color of the points on it, and none where there aren't any, so it can sit on any page.
export const SMALL = /* wgsl */`${AIR}
@group(0) @binding(0) var<uniform> A: Air;
@group(0) @binding(1) var<storage, read> seats: array<u32>;
@group(0) @binding(2) var<storage, read_write> sum: array<atomic<u32>>;
@group(0) @binding(3) var bend: texture_2d<f32>;
@group(0) @binding(4) var facing: texture_2d<f32>;
@group(0) @binding(5) var soft: sampler;
@group(0) @binding(6) var<uniform> S: vec4f; // width, height, pixels per flag height, how many points
${RIDE}
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(S.w)) { return; } let seat = seats[g.x]; let uv = vec2f(vec2u(seat, seat >> 15u) & vec2u(32767u)) / 32767.0; let ink = seat >> 30u; let at = onCloth(uv); let d = textureSampleLevel(bend, soft, at, 0.0).xyz; let f = textureSampleLevel(facing, soft, at, 0.0); let n = normalize(f.xyz);
  let q = vec2f((uv.x * 1.9 + d.x) * 0.98 + d.z * 0.2, uv.y - d.y) * S.z + vec2f(0.5, S.y * 0.09); if (q.x < 0.0 || q.y < 0.0 || q.x >= S.x || q.y >= S.y) { return; }
  let light = 0.62 + 0.5 * max(dot(n, vec3f(-0.62, 0.42, 0.66)), 0.0) - 0.9 * clamp(f.w * 10.0, 0.0, 0.25); let c = select(select(vec3f(0.99, 0.985, 0.965), vec3f(0.702, 0.098, 0.259), ink == 1u), vec3f(0.039, 0.192, 0.38), ink == 2u) * light; let v = vec3u(clamp(c, vec3f(0.0), vec3f(1.0)) * vec3f(60.0, 60.0, 30.0) + 0.5); let k = (u32(q.y) * u32(S.x) + u32(q.x)) * 2u; atomicAdd(&sum[k], v.x | (v.y << 11u) | (v.z << 22u)); atomicAdd(&sum[k + 1u], 1u);
}`;
export const TINY = /* wgsl */`
@group(0) @binding(0) var<storage, read> sum: array<u32>;
@group(0) @binding(1) var<uniform> S: vec4f;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f { let k = (u32(at.y) * u32(S.x) + u32(at.x)) * 2u; let n = f32(sum[k + 1u]); if (n < 1.0) { return vec4f(0.0); } let v = sum[k]; let c = vec3f(vec3u(v, v >> 11u, v >> 22u) & vec3u(2047u, 2047u, 1023u)) / vec3f(60.0, 60.0, 30.0) / n; let a = min(1.0, n / 3.0); return vec4f(c * a, a); }`;
