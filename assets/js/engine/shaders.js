// The programs that run on the graphics card.
// Every point is one speck of light, smaller than a pixel. Where many land together their light adds up, the way it does on film, and that's all the gray there is.
// Because light only ever adds, no two points fight over a pixel, so nothing can flicker. Walls, roofs, ground and tree crowns hide what's behind them through a map of what's solid.
export const FRAME = /* wgsl */`
struct Frame {
  vp: mat4x4f, prev: mat4x4f,
  eye: vec4f,                          // where the camera is, and the time
  right: vec4f, up: vec4f, fwd: vec4f, // a pixel looks along fwd + right*x + up*y. The fourth numbers say where the map of the flag's light starts and one over how wide it is
  size: vec4f,                         // picture width and height, then the finer grid the light lands on
  lod: vec4f,                          // points wanted per pixel, how wide a pixel is from 1 m away, most light one speck may give, contrast of the city's own light
  kx: vec4f, ky: vec4f,                // how much each of the four samples across and down counts for this frame's shift
  more: vec4f,                         // city brightness, how many old frames to blend in, frame number, light in the unlit city
  mood: vec4f,                         // how fast light falls off with distance, how much it gathers along the Mall, how strongly surfaces seen edge-on shine, how much of the flag's light reaches the ground
  film: vec4f,                         // exposure, contrast, darkest black, how much light a passing ring gives to things that are dark on their own
  rings: array<vec4f, 4>,              // where it started, how far its front has run, strength
  tint: array<vec4f, 8>,               // ground, building, plant, water, other, then the flag's red, white and blue. The fourth number is how strongly each one shines
  area: vec4f,                         // where the survey starts and one over how big it is, to look things up on small maps
  dawn: vec4f,                         // the edge of day in pixels from the top, how soft it is, how far up ahead of it tall things catch the sun, 1 if there's any day at all
  clear: vec4f,                        // the part the words need by day: free left of x, full right of y, full above z, free under w, as shares of the picture
  hush: vec4f,                         // how many boxes of words there are, how much light is left behind them, the brightest anything there may get, and the same behind a single name
  spot: vec4f, hand: vec4f,            // a building somebody points at, and the ground under a finger: x, y, how wide, how much brighter
  ink: array<vec4f, 2>,                // how dark each kind of point draws by day, then the day's exposure and contrast
  sky: array<vec4f, 4>,                // the night: overhead, a little lower, at the horizon, and the ground at your feet
  paper: vec4f, pen: vec4f,            // the day: the page and the ink
  pool: vec4f, water: vec4f,           // the Reflecting Pool: west, south, east, north, then how high the water is, how much it shows, and the time
  words: array<vec4f, 14>, loud: array<vec4f, 14>, // boxes with words on them: middle and half size in pixels, then how much each one counts by now, how soft its edge is, and 1 for reading or 0 for a single name
  dust: vec4f,                         // the ground under a held finger: x, y, how wide, and how far its points have come up
  cloth: vec4f,                        // the box the flag flies in, middle and half size in pixels. Words never dim what's in it. water.w is how much that counts by now
  sheet: vec4f,                        // where the picture of the flag's cloth goes: its corner in pixels, how fine it is, and 1 if there is one
};
// From what a depth map says to meters.
fn away(z: f32) -> f32 { return 1.5001875 / (1.000125016 - z); }
// How much of the day has reached this height on the picture. It comes down from the top, and this is the same line the words use.
fn dayAt(y: f32) -> f32 { return smoothstep(0.5, -0.5, (y - F.dawn.x) / F.dawn.y); }`;

// What's solid hides what's behind it. A ray for every fourth pixel walks over the map of what's solid, taking big steps through empty air.
export const WALLS = /* wgsl */`${FRAME}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var solid: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> walls: array<f32>;
@group(0) @binding(3) var leafy: texture_2d<f32>;
override X0 = 0.0; override Y0 = 0.0; override STEP = 2.0; override TOP = 127.5;
fn over(h: vec4f, f: vec2f) -> f32 { return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
fn corners(q: vec2i, m: vec2i) -> vec4f { return vec4f(textureLoad(solid, q, 0).x, textureLoad(solid, min(q + vec2i(1, 0), m - 1), 0).x, textureLoad(solid, min(q + vec2i(0, 1), m - 1), 0).x, textureLoad(solid, min(q + vec2i(1, 1), m - 1), 0).x) * TOP; }
fn dice(p: vec3i) -> f32 { var h = ((u32(p.x) * 73856093u) ^ (u32(p.y) * 19349663u) ^ (u32(p.z) * 83492791u)) * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return f32(h >> 12u) / 1048576.0; }
fn lump(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dice(i), dice(i + vec3i(1, 0, 0)), u.x), mix(dice(i + vec3i(0, 1, 0)), dice(i + vec3i(1, 1, 0)), u.x), u.y), mix(mix(dice(i + vec3i(0, 0, 1)), dice(i + vec3i(1, 0, 1)), u.x), mix(dice(i + vec3i(0, 1, 1)), dice(i + vec3i(1, 1, 1)), u.x), u.y), u.z); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) {
  let n = vec2u(ceil(F.size.xy / 4.0)); if (i.x >= n.x || i.y >= n.y) { return; }
  let s = (vec2f(i.xy) * 4.0 + 2.0) / F.size.xy * 2.0 - 1.0; let d = F.fwd.xyz + F.right.xyz * s.x - F.up.xyz * s.y; let o = vec3f(F.eye.xy - vec2f(X0, Y0) - STEP * 0.5, F.eye.z);
  var t = 1.5; if (o.z > 125.0) { if (d.z >= 0.0) { walls[i.y * n.x + i.x] = 1e6; return; } t = max(t, (125.0 - o.z) / d.z); }
  let e = 1.0 / select(d.xy, vec2f(1e-6), abs(d.xy) < vec2f(1e-6)); let ahead = step(vec2f(0.0), d.xy); var level = 5; var hit = 1e6; var leaf = 0u;
  for (var k = 0; k < 160; k++) {
    let p = o + d * t; let c = STEP * f32(1 << u32(level)); let cell = floor(p.xy / c); let q = vec2i(cell); let m = vec2i(textureDimensions(solid, level));
    if (q.x < 0 || q.y < 0 || q.x >= m.x || q.y >= m.y || p.z < -12.0 || t > 9000.0) { break; }
    let far = ((cell + ahead) * c - o.xy) * e; let next = max(min(far.x, far.y), t) + 0.01; let end = o + d * next;
    if (level > 0) { if (min(p.z, end.z) > textureLoad(solid, q, level).x * TOP) { t = next; level = min(level + 1, 7); } else { level--; } continue; }
    // Down at the finest map the surface is a smooth patch between four heights. Along a ray it bends once, so its height above the ray at the start, the middle and the end is enough to find where they meet.
    let h = corners(q, m); var at = -1.0;
    let f0 = p.xy / c - cell; let f1 = end.xy / c - cell; let f2 = (f0 + f1) * 0.5; let g0 = p.z - over(h, f0); let g2 = (p.z + end.z) * 0.5 - over(h, f2); let g1 = end.z - over(h, f1);
    if (g0 <= 0.0) { at = t; } else if (g2 <= 0.0) { at = mix(t, next, 0.5 * g0 / (g0 - g2)); } else if (g1 <= 0.0) { at = mix(t, next, 0.5 + 0.5 * g2 / (g2 - g1)); }
    if (at >= 0.0) {
      // Leaves have gaps. A ray that only grazes a tree comes out the other side, and lumps decide how deep it has to go before it stops.
      let seen = o + d * at; let cell4 = at * F.lod.y * 4.0;
      if (cell4 < 1.3 && textureLoad(leafy, vec2i((seen.xy + STEP * 0.5) / (STEP * 2.0)), 0).x > 0.5) { let deep = (0.2 + 4.2 * lump(seen * 0.5) * lump(seen * 1.3 + 9.0)) * smoothstep(1.3, 0.5, cell4); let past = o + d * (at + deep); let u = past.xy / STEP; if (past.z > over(corners(clamp(vec2i(floor(u)), vec2i(0), m - 1), m), fract(u))) { t = at + deep; level = 1; continue; } }
      hit = at; if (textureLoad(leafy, vec2i((seen.xy + STEP * 0.5) / (STEP * 2.0)), 0).x > 0.5) { leaf = 1u; } break;
    }
    t = next; level = 1;
  }
  walls[i.y * n.x + i.x] = bitcast<f32>((bitcast<u32>(hit) & 0xfffffffeu) | leaf); // the last bit says whether it's leaves
}`;

// How far you can see at each spot. The farthest of nine rays, plus some slack, so a wall never hides its own points.
export const VEIL = /* wgsl */`${FRAME}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> walls: array<f32>;
@group(0) @binding(2) var<storage, read_write> veil: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) i: vec3u) {
  let n = vec2i(ceil(F.size.xy / 4.0)); let p = vec2i(i.xy); if (p.x >= n.x || p.y >= n.y) { return; } var far = 0.0; var leaf = 0u;
  for (var k = 0; k < 9; k++) { let q = clamp(p + vec2i(k % 3 - 1, k / 3 - 1), vec2i(0), n - 1); let d = walls[q.y * n.x + q.x]; far = max(far, d); leaf |= bitcast<u32>(d) & 1u; }
  veil[p.y * n.x + p.x] = bitcast<f32>((bitcast<u32>(far * 1.004 + 1.5) & 0xfffffffeu) | leaf);
}`;

export const POINT = /* wgsl */`${FRAME}
struct Tile { origin: vec3f, inv: f32, scale: vec3f, lo: f32, hi: f32, a: f32, b: f32, c: f32 };
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> points: array<vec2u>;
@group(0) @binding(2) var<storage, read> tiles: array<Tile>;
@group(0) @binding(3) var<storage, read> batches: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> image: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read> veil: array<f32>;
@group(0) @binding(6) var detail: texture_2d<f32>;
@group(0) @binding(7) var soft: sampler;
@group(0) @binding(8) var cast_: texture_2d<f32>;
@group(0) @binding(9) var built: texture_depth_multisampled_2d;
// The light the flag throws on the ground here. It covers a square around the foot of the flag and fades at its edge.
fn thrown(at: vec2f) -> vec3f { if (F.mood.w <= 0.0) { return vec3f(0.0); } let q = (at - vec2f(F.right.w, F.up.w)) * F.fwd.w; let e = min(q, 1.0 - q) * 8.0; let k = clamp(min(e.x, e.y), 0.0, 1.0); if (k <= 0.0) { return vec3f(0.0); } return textureSampleLevel(cast_, soft, q, 0.0).rgb * (k * F.mood.w); }
fn unpackPoint(p: vec2u, t: Tile) -> vec3f { return t.origin + vec3f(f32(p.x & 2047u), f32((p.x >> 11u) & 2047u), f32((p.x >> 22u) | ((p.y & 3u) << 10u))) * t.scale; }
fn hash1(n: u32) -> f32 { var h = n * 2654435769u; h ^= h >> 15u; h *= 2246822519u; h ^= h >> 13u; return f32(h >> 12u) / 1048576.0; }
// What the four rings of light do here: how lit the spot is, and how bright the passing front is.
fn ringLight(at: vec2f, high: f32) -> vec2f {
  var lit = F.more.w; var flash = 0.0;
  for (var k = 0u; k < 4u; k++) { let r = F.rings[k]; if (r.w <= 0.0) { continue; } let gone = r.z - distance(at, r.xy) - high * 0.7; if (gone > 0.0) { lit = max(lit, r.w * min(1.0, gone * 0.03)); flash = max(flash, r.w * exp(-gone / (14.0 + r.z * 0.04))); } }
  return vec2f(lit, flash);
}
// Light gathers along the Mall and fades to the sides and with distance, so the eye goes where the avenue goes.
fn mood(w: vec3f, d: f32) -> f32 { let y = (w.y - 20.0) * (1.0 / 330.0); return exp(-d * F.mood.x) * (1.0 - F.mood.y + F.mood.y / (1.0 + y * y)); }
// How many points per square meter there are here by now. It grows as finer files arrive, and each speck gives up a little light to the new ones, so the brightness stays the same.
fn have(at: vec2f) -> f32 { return textureSampleLevel(detail, soft, (at - F.area.xy) * F.area.zw, 0.0).x; }
// Points under a held finger drift up like dust, each to its own height, and sink back when it lets go.
fn dust(w: vec3f, luck: f32) -> vec3f {
  if (F.dust.w <= 0.0) { return w; } let d = distance(w.xy, F.dust.xy) / F.dust.z; if (d > 2.0) { return w; } let own = fract(luck * 91.7); let k = smoothstep(own * 0.55, own * 0.55 + 0.45, F.dust.w * exp(-d * d * 1.3)); if (k <= 0.0) { return w; }
  let high = k * (0.12 + 0.88 * own * own) * F.dust.z; let t = F.eye.w * 0.45 + luck * 40.0; return w + vec3f(sin(t + w.y * 0.02) * high * 0.24, cos(t * 0.9 + w.x * 0.02) * high * 0.24, high);
}
// On paper, things get lighter with distance, the way they do in an engraving.
fn faint(far: f32) -> f32 { return 0.3 + 0.7 * exp(-far * far * 1.1e-6); }
// What a point gives off where it belongs, or nothing if it isn't its turn. rank is its place in the tile's order, 0 to 1.
fn speck(w: vec3f, c: vec4f, p: vec2u, t: Tile, rank: f32) -> vec3f { return speckOf(w, c, vec2f(c.x, -c.y) / c.w * 0.5 + 0.5, p, t, rank, true); }
fn speckOf(w: vec3f, c: vec4f, s: vec2f, p: vec2u, t: Tile, rank: f32, solid: bool) -> vec3f {
  let to = F.eye.xyz - w; let far = length(to); let slope = clamp(to.z / far + 0.12, 0.12, 1.0); let wide = c.w * F.lod.y; let pixel = wide * wide; let want = F.lod.x * slope / pixel;
  // By day the drawing thins out toward the words, point by point, until there's only paper.
  var day = 0.0; var kept = 1.0; if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); kept = mix(1.0, smoothstep(F.clear.x, F.clear.y, s.x) * smoothstep(F.clear.w, F.clear.z, s.y), day); kept *= kept; }
  let fresh = min(1.0, ((want * kept - t.lo) / (t.hi - t.lo) - rank) * 8.0); if (fresh <= 0.0) { return vec3f(0.0); } if (solid) { aside = vec2f(hash1(p.x), hash1(p.x ^ 0x5bd1e995u)) - 0.5; if (hidden(c)) { return vec3f(0.0); } }
  let own = f32((p.y >> 4u) & 63u) * (1.0 / 31.0); let kind = (p.y >> 10u) & 7u; var high = f32((p.y >> 13u) & 255u) * (1.0 / 19.0); high *= high;
  // One speck's share of the light from its patch of ground. Close up there are few specks, and each has a limit, so the ground thins out into single lights.
  let flat_ = max(to.z / far, 0.0); let share = min(F.lod.z, mix(1.0, slope, F.mood.z) / (min(want, have(w.xy)) * pixel)) * fresh * select(mix(min(1.0, 1.35 * (flat_ + 0.03) / (flat_ + 0.12)), min(1.0, 5.0 * flat_ + 0.03), smoothstep(120.0, 40.0, F.eye.z)), 1.0, kind == 2u); let near = F.spot.w * smoothstep(1.0, 0.8, distance(w.xy, F.spot.xy) / F.spot.z); let under = distance(w.xy, F.hand.xy) / F.hand.z; let warmth = F.hand.w * exp(-under * under); let lamp = 1.0 + 1.6 * near + warmth * 1.5; var sum = vec3f(0.0);
  if (day < 1.0) {
    let ring = ringLight(w.xy, high); let base = pow(own * own, F.lod.w); var light = base * F.tint[kind].w * (ring.x + ring.y * 2.4) + ring.y * F.film.w + warmth * 0.12; var warm = mix(F.tint[kind].rgb, vec3f(1.0, 0.86, 0.62), max(ring.y * 0.8, warmth * 0.5));
    // Just before the edge of day gets here, tall things catch the sun.
    if (F.dawn.w > 0.0) { let first = exp(-max(s.y * F.size.y - F.dawn.x, 0.0) / (F.dawn.y + F.dawn.z * high)) * min(1.0, high * 0.1); light += base * first * 2.0; warm = mix(warm, vec3f(1.0, 0.8, 0.52), first * 0.7); }
    sum = (warm * (light * F.more.x * lamp) + own * own * thrown(w.xy)) * (share * mood(w, far) * (1.0 - day));
  }
  // Grass and roofs draw as dark as they shine, and trees draw their shadows.
  if (day > 0.0) { let v = own * own; let ripple = 1.0 + 1.6 * ringLight(w.xy, 0.0).y; let dark = select(select(F.ink[0][min(kind, 3u)], F.ink[1].x, kind == 4u) * v, F.ink[0].z * (0.75 - 0.6 * v), kind == 2u); sum += vec3f(dark * share * lamp * ripple * day * faint(far)); }
  return sum;
}
// Whether something solid stands in front: first the rough map of the whole city, then the exact shapes of the landmarks.
var<private> aside: vec2f = vec2f(0.0); // where this point looks when it's right behind leaves
fn blocked(c: vec4f, slack: f32) -> bool {
  let s = (vec2f(c.x, -c.y) / c.w * 0.5 + 0.5) * F.size.xy; let q = vec2u(s * 0.25); let n = vec2u(ceil(F.size.xy / 4.0)); let v = veil[min(q.y, n.y - 1u) * n.x + min(q.x, n.x - 1u)];
  if (c.w > v) { if ((bitcast<u32>(v) & 1u) == 0u || all(aside == vec2f(0.0))) { return true; } let r = vec2u(max(s + aside * (12.0 + min(10.0, 0.7 / (v * F.lod.y))), vec2f(0.0)) * 0.25); if (c.w > veil[min(r.y, n.y - 1u) * n.x + min(r.x, n.x - 1u)]) { return true; } }
  return c.w > away(textureLoad(built, vec2i(s), 0)) + slack;
}
fn hidden(c: vec4f) -> bool { return blocked(c, 1.2 + c.w * F.lod.y * 2.0); }
// Adds a speck's light to the one spot it lands on. Three sums share a number: 11 bits of red, 11 of green, 10 of blue.
// Very faint light would lose its color to rounding, so out of many faint specks a few come out brighter instead. The sum stays the same.
fn shine(c: vec4f, given: vec3f, luck: f32) {
  var light = given; var n = luck; let top = max(light.x, max(light.y, light.z)); if (top < 0.05) { if (n * 0.05 >= top) { return; } n *= 0.05 / top; light *= 0.05 / top; }
  let s = vec2u((vec2f(c.x, -c.y) / c.w * 0.5 + 0.5) * F.size.zw); if (s.x >= u32(F.size.z) || s.y >= u32(F.size.w)) { return; }
  let v = vec3u(min(light, vec3f(3.5)) * vec3f(128.0, 128.0, 64.0) + n); let p = s >> vec2u(1u); atomicAdd(&image[(p.y * u32(F.size.x) + p.x) * 4u + (s.y & 1u) * 2u + (s.x & 1u)], v.x | (v.y << 11u) | (v.z << 22u));
}`;

export const CITY = /* wgsl */`${POINT}
@compute @workgroup_size(128) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = batches[g.x]; let t = tiles[b.z]; let many = b.y & 0xffffu; let mirror = b.y > 0xffffu;
  for (var i = l; i < many; i += 128u) {
    let p = points[b.x + i]; var w = unpackPoint(p, t);
    if (mirror) { // Still water at night is black glass. The point shows a second time, upside down, where the line from the eye to its mirror image crosses the pool.
      let tall = w.z - F.water.x; if (tall < 0.8) { continue; } let luck = hash1(b.x + i); let e = F.eye.xyz; let m = vec3f(w.xy, F.water.x - tall * (1.0 + 0.22 * luck * luck)); let hit = e + (m - e) * ((e.z - F.water.x) / (e.z - m.z));
      if (hit.x < F.pool.x || hit.x > F.pool.z || hit.y < F.pool.y || hit.y > F.pool.w) { continue; }
      let rip = 0.05 * tall * sin(hit.x * 1.9 + F.water.z * 1.3) * sin(hit.x * 0.43 - F.water.z * 0.7 + hit.y * 0.2); let c = F.vp * vec4f(m.x, m.y + rip, m.z, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { continue; }
      let top = F.vp * vec4f(hit, 1.0); if (hidden(top)) { continue; } let real = F.vp * vec4f(w, 1.0); let light = speckOf(w, real, vec2f(c.x, -c.y) / c.w * 0.5 + 0.5, p, t, (f32(b.w + i) + 0.5) * t.inv, false); shine(c, light * (F.water.y * (0.45 + 0.55 * luck) * (1.0 - 0.9 * select(0.0, dayAt((0.5 - c.y / c.w * 0.5) * F.size.y), F.dawn.w > 0.0))), luck); continue;
    }
    w = dust(w, hash1(b.x + i)); var c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { continue; }
    let light = speck(w, c, p, t, (f32(b.w + i) + 0.5) * t.inv); if (light.x + light.y <= 0.0) { continue; }
    let ring = ringLight(w.xy, 0.0).y; if (ring > 0.05) { w.z += ring * ring * 3.5; c = F.vp * vec4f(w, 1.0); } // a passing ring makes the ground jump a little
    // The survey measured the ground in rows. Close up they'd show, so each point there shares its light with the bit of ground it stands for, at random.
    if (((p.y >> 10u) & 7u) == 0u && c.w < 260.0) {
      let there = max(have(w.xy), 0.5); let wide = c.w * F.lod.y; let want = F.lod.x * clamp((F.eye.z - w.z) / c.w + 0.12, 0.12, 1.0) / (wide * wide); let parts = clamp(0.4 * want / there, 1.0, 5.0); let n = u32(ceil(parts)); let wander = min(0.95 / sqrt(there), 0.6) * smoothstep(1.0, 2.0, want / there);
      for (var k = 0u; k < n; k++) { let r = hash1((b.x + i) * 5u + k); let turn = r * 6.2831853; let q = F.vp * vec4f(w.xy + vec2f(cos(turn), sin(turn)) * (wander * sqrt(fract(r * 977.0))), w.z, 1.0); if (q.w > 1.6 && abs(q.x) < q.w && abs(q.y) < q.w) { shine(q, light * (min(1.0, parts - f32(k)) / parts), fract(r * 61.0)); } }
      continue;
    }
    shine(c, light, hash1(b.x + i));
  }
}`;

const FULL = /* wgsl */`@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }`;

// Turns the fine grid into pixels: the pixel's own four samples, and the two nearest from each neighbor, weighed by how far they are from its middle.
export const RESOLVE = /* wgsl */`${FRAME}${FULL}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> image: array<vec4u>;
fn light(v: u32) -> vec3f { return vec3f(vec3u(v, v >> 11u, v >> 22u) & vec3u(2047u, 2047u, 1023u)) * vec3f(1.0 / 128.0, 1.0 / 128.0, 1.0 / 64.0); }
@fragment fn main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let W = i32(F.size.x); let H = i32(F.size.y); let p = vec2i(at.xy); let row = p.y * W; let x = F.kx; let y = F.ky;
  let c = image[row + p.x]; let l = image[row + max(p.x - 1, 0)]; let r = image[row + min(p.x + 1, W - 1)]; let u = image[max(p.y - 1, 0) * W + p.x]; let d = image[min(p.y + 1, H - 1) * W + p.x];
  var sum = (light(c.x) * x.y + light(c.y) * x.z + light(l.y) * x.x + light(r.x) * x.w) * y.y + (light(c.z) * x.y + light(c.w) * x.z + light(l.w) * x.x + light(r.z) * x.w) * y.z;
  sum += (light(u.z) * x.y + light(u.w) * x.z) * y.x + (light(d.x) * x.y + light(d.y) * x.z) * y.w; return vec4f(sum, 1.0);
}`;

// The last step: blends with the frames before it, following the camera, and then develops the light the way film does, with real black at the bottom and a soft shoulder at the top.
export const FINISH = /* wgsl */`${FRAME}${FULL}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var now: texture_2d<f32>;
@group(0) @binding(2) var past: texture_2d<f32>;
@group(0) @binding(3) var smooth_: sampler;
@group(0) @binding(4) var<storage, read> walls: array<f32>;
@group(0) @binding(5) var built: texture_depth_multisampled_2d;
@group(0) @binding(6) var sheet: texture_2d<f32>;
struct Out { @location(0) shown: vec4f, @location(1) kept: vec4f };
const N = array<vec2i, 8>(vec2i(-1, 0), vec2i(1, 0), vec2i(0, -1), vec2i(0, 1), vec2i(-1, -1), vec2i(1, -1), vec2i(-1, 1), vec2i(1, 1));
fn develop(c: vec3f, light: f32, hard: f32) -> vec3f { let x = pow(max(c * light, vec3f(0.0)), vec3f(hard)); return pow(max(x / (x + 1.0) * 1.03 - F.film.z, vec3f(0.0)), vec3f(1.0 / 2.2)); }
// The cloth of the flag comes developed. This is the light that would have made it look that way.
fn lightOf(d: vec3f) -> vec3f { let v = pow(max(d, vec3f(0.0)), vec3f(2.2)) + F.film.z; return pow(v / max(1.03 - v, vec3f(0.01)), vec3f(1.0 / F.film.y)) / F.film.x * (1.0 - exp(d * -40.0)); }
// The night sky is lightest at the horizon. The ground takes a little of that with distance, so the two meet without a line.
fn night(ray: vec3f, seen: f32) -> vec3f {
  let up = ray.z / length(ray); if (seen > 90000.0 && up > 0.0) { return mix(mix(F.sky[2].rgb, F.sky[1].rgb, smoothstep(0.0, 0.06, up)), F.sky[0].rgb, smoothstep(0.03, 0.27, up)); }
  let d = min(min(seen, 20000.0), select(20000.0, (F.eye.z - 3.0) / max(-ray.z, 1e-5), ray.z < 0.0)); // past the end of the survey the ground just goes on
  return mix(F.sky[3].rgb, F.sky[2].rgb, smoothstep(0.125, 0.0, -up) * smoothstep(200.0, 2400.0, d) * 0.96 + 0.04);
}
// The map of how far you can see has one cell for every 4 pixels. Blending the four nearest keeps roofs and treetops smooth against the sky.
fn behind(at: vec2f, ray: vec3f, g: vec2i) -> vec3f {
  let q = at / 4.0 - 0.5; let i = vec2i(floor(q)); let k = smoothstep(vec2f(0.0), vec2f(1.0), q - floor(q)); let a = clamp(i, vec2i(0), g - 1); let b = clamp(i + 1, vec2i(0), g - 1);
  return mix(mix(night(ray, walls[a.y * g.x + a.x]), night(ray, walls[a.y * g.x + b.x]), k.x), mix(night(ray, walls[b.y * g.x + a.x]), night(ray, walls[b.y * g.x + b.x]), k.x), k.y);
}
// How far the landmark at this pixel is, and how much of the pixel it covers.
fn mark(p: vec2i) -> vec2f { var z = 1.0; var n = 0.0; for (var k = 0; k < 4; k++) { let d = textureLoad(built, p, k); z = min(z, d); n += select(0.0, 0.25, d < 1.0); } return vec2f(away(z), n); }
// How quiet the picture has to be here, because words sit on it. That part of the city has its lights off. The cloth of the flag is never dimmed.
fn quiet(p: vec2f) -> vec2f { var q = vec2f(0.0); for (var i = 0; i < i32(F.hush.x); i++) { let k = F.loud[i]; if (k.x <= 0.0) { continue; } let d = max(abs(p - F.words[i].xy) - F.words[i].zw, vec2f(0.0)); let much = k.x * (1.0 - smoothstep(0.0, k.y, length(d))); q = max(q, vec2f(much, much * k.z)); } return q; }
@fragment fn main(@builtin(position) at: vec4f) -> Out {
  let p = vec2i(at.xy); let top = vec2i(F.size.xy) - 1; var color = textureLoad(now, p, 0).rgb; var low = color; var high = color; var n = 1.0; var near = color;
  for (var i = 0; i < 8; i++) { let s = textureLoad(now, clamp(p + N[i], vec2i(0), top), 0).rgb; low = min(low, s); high = max(high, s); near += s; }
  let s = at.xy / F.size.xy * 2.0 - 1.0; let ray = F.fwd.xyz + F.right.xyz * s.x - F.up.xyz * s.y; let g = vec2i(ceil(F.size.xy / 4.0)); let m = p / 4; let stone = mark(p);
  // Specks from the survey land at random, so next-door pixels differ more than the city does. Each one takes about half its light from its neighbors. The landmarks stay sharp.
  color = mix(color, near / 9.0, 0.55 * (1.0 - stone.y));
  if (F.more.y > 0.0) { let d = min(select(walls[min(m.y, g.y - 1) * g.x + min(m.x, g.x - 1)], stone.x, stone.y > 0.4), 6000.0); let w = F.eye.xyz + ray * d; let q = F.prev * vec4f(w, 1.0); let uv = vec2f(q.x, -q.y) / q.w * 0.5 + 0.5;
    if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0)) && q.w > 0.0) {
      let old = textureSampleLevel(past, smooth_, uv, 0.0); let give = (high - low) * 0.5 + 0.01; let held = clamp(old.rgb, low - give, high + give); let off = dot(abs(held - old.rgb), vec3f(1.0)) / (dot(old.rgb, vec3f(1.0)) + 0.05);
      n = min(old.a * (1.0 - min(off, 0.7)) + 1.0, F.more.y); color = mix(held, color, 1.0 / n);
    }
  }
  var o: Out; o.kept = vec4f(color, n); var shown = vec3f(0.0); var cloth = 0.0;
  // Points that have landed are cloth by now. It's drawn whole in every frame, so it doesn't need the frames before.
  if (F.sheet.w > 0.0) { let q = (at.xy - F.sheet.xy) * F.sheet.z; let all_ = vec2f(textureDimensions(sheet)); if (all(q > vec2f(0.0)) && all(q < all_)) { let c = textureSampleLevel(sheet, smooth_, q / all_, 0.0); if (c.a > 0.0) { color += lightOf(c.rgb); cloth = c.a; } } } let day = select(0.0, dayAt(at.y), F.dawn.w > 0.0); let hush = quiet(at.xy) * (1.0 - cloth);
  if (day < 1.0) { let base = mix(mix(behind(at.xy, ray, g), night(ray, stone.x), stone.y), night(ray, 980.0), cloth); let grain = fract(52.9829189 * fract(dot(at.xy, vec2f(0.06711056, 0.00583715)))) - 0.5; var lit = min(develop(color, F.film.x, F.film.y), vec3f(1.0)); if (hush.x > 0.0) { let most = mix(F.hush.w, F.hush.z, hush.y / hush.x); let low = lit * mix(0.75, F.hush.y, hush.y / hush.x); lit = mix(lit, most * low / (low + most), hush.x); } shown = 1.0 - (1.0 - base) * (1.0 - lit) + grain / 255.0; }
  if (day > 0.0) { let dark = min(develop(color, F.ink[1].y, F.ink[1].z).g * 1.04, 1.0) * (1.0 - hush.x * 0.9); shown = mix(shown, mix(F.paper.rgb, F.pen.rgb, dark), day); }
  o.shown = vec4f(shown, 1.0); return o;
}`;
