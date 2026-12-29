// The leaves of the bigger trees. The survey was flown in April, so its trees are thin. This puts leaves on the crowns it measured, in clumps, and the survey's own points stay on top of them.
// Like the walls, nothing is downloaded or stored for them. The card places as many leaves as the picture needs, always in the same spots.
import { POINT } from './shaders.js';

export const TREES = /* wgsl */`${POINT}
override MOST = 640.0;
fn dice(p: vec3i) -> f32 { return hash1((u32(p.x) * 73856093u) ^ (u32(p.y) * 19349663u) ^ (u32(p.z) * 83492791u)); }
// Smooth lumps, 0 to 1, and which way they rise.
fn lumps(p: vec3f) -> vec4f {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); let d = 6.0 * f * (1.0 - f);
  let a = dice(i); let b = dice(i + vec3i(1, 0, 0)); let c = dice(i + vec3i(0, 1, 0)); let e = dice(i + vec3i(1, 1, 0)); let g = dice(i + vec3i(0, 0, 1)); let h = dice(i + vec3i(1, 0, 1)); let k = dice(i + vec3i(0, 1, 1)); let l = dice(i + vec3i(1, 1, 1));
  let x0 = mix(a, b, u.x); let x1 = mix(c, e, u.x); let x2 = mix(g, h, u.x); let x3 = mix(k, l, u.x); let y0 = mix(x0, x1, u.y); let y1 = mix(x2, x3, u.y);
  return vec4f(mix(y0, y1, u.z), d.x * mix(mix(b - a, e - c, u.y), mix(h - g, l - k, u.y), u.z), d.y * mix(x1 - x0, x3 - x2, u.z), d.z * (y1 - y0));
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = batches[g.x]; let alone = b.z == 1u; if (!alone && l >= b.y) { return; } let id = b.x + select(l, 0u, alone); let p = points[id]; let low = f32(p.x >> 21u) * 0.0625 - 10.0; let t = vec4f(vec4u(p.y, p.y >> 8u, p.y >> 16u, p.y >> 24u) & vec4u(255u)) * 0.25;
  let o = F.area.xy + (vec2f(f32(p.x & 2047u), f32((p.x >> 11u) & 1023u)) + 0.5) * 4.0; let mean = (t.x + t.y + t.z + t.w) * 0.25; let slope = vec2f(t.y + t.w - t.x - t.z, t.z + t.w - t.x - t.y) * 0.125; let stretch = sqrt(1.0 + dot(slope, slope)); let n0 = vec3f(-slope, 1.0) / stretch;
  let mid = vec3f(o + 2.0, low + mean); let to = F.eye.xyz - mid; let far = length(to); let facing = dot(n0, to) / far; if (facing < -0.25) { return; } let c0 = F.vp * vec4f(mid, 1.0); if (c0.w < 2.0) { return; }
  let wide = c0.w * F.lod.y; let pixel = wide * wide; let area = 16.0 * stretch * clamp(facing + 0.1, 0.06, 1.0); let want = F.lod.x * 0.6 * area / pixel; let luck = hash1(id ^ 0x2f6e2b1u); if (want < 1.0 && luck > want) { return; }
  // A square with its middle and all four corners behind something is skipped whole.
  if (want > 6.0) { var seen = false; for (var k = 0u; k < 5u && !seen; k++) { let q = vec2f(f32(k & 1u), f32(k >> 1u)); let at = select(vec3f(o + q * 4.0, low + t[min(k, 3u)] + 0.8), mid + vec3f(0.0, 0.0, 0.8), k == 4u); let v = F.vp * vec4f(at, 1.0); seen = v.w < 1.6 || abs(v.x) > v.w || abs(v.y) > v.w || !blocked(v, 3.0); } if (!seen) { return; } } let full = max(1.0, min(want, MOST)); let each = min(F.lod.z, area / (min(max(want, 1e-3), MOST) * pixel)); let s1 = hash1(id + 40503u); let loose = 0.9 / sqrt(full); let close = smoothstep(0.35, 0.1, wide);
  for (var i = select(0.0, f32(l), alone); i < full; i += select(1.0, 64.0, alone)) {
    let roll = hash1(id * 797u + u32(i)); let uv = fract(vec2f(luck * 7.31, s1) + i * vec2f(0.7548776662, 0.5698402910) + (vec2f(roll, fract(roll * 57.3)) - 0.5) * loose); let high = mix(mix(t.x, t.y, uv.x), mix(t.z, t.w, uv.x), uv.y); if (high < 1.6) { continue; }
    let rise = vec2f(mix(t.y - t.x, t.w - t.z, uv.y), mix(t.z - t.x, t.w - t.y, uv.x)) * 0.25; let face = normalize(vec3f(-rise, 1.0)); var w = vec3f(o + uv * 4.0, low + high); let c1 = F.vp * vec4f(w, 1.0); if (c1.w < 1.6 || abs(c1.x) > c1.w || abs(c1.y) > c1.w) { continue; }
    let s = vec2f(c1.x, -c1.y) / c1.w * 0.5 + 0.5; var day = 0.0; var kept = 1.0; if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); kept = mix(1.0, smoothstep(F.clear.x, F.clear.y, s.x) * smoothstep(F.clear.w, F.clear.z, s.y), day); kept *= kept; }
    let fresh = clamp(full * kept - i, 0.0, 1.0); if (fresh <= 0.0 || hidden(c1)) { continue; }
    var k = lumps(w * vec3f(0.36, 0.36, 0.42)); if (close > 0.0) { let fine = lumps(w * 1.15 + 17.0); k += (fine - vec4f(0.5, 0.0, 0.0, 0.0)) * vec4f(0.35, 0.7, 0.7, 0.7) * close; }
    w += face * (k.x - 0.55) * 2.0 + (vec3f(fract(roll * 191.3), fract(roll * 823.7), fract(roll * 377.9)) - 0.5) * vec3f(1.5, 1.5, 1.3); let n = normalize(face - k.yzw * 0.9); let look_ = normalize(F.eye.xyz - w); if (dot(n, look_) < -0.25) { continue; }
    let c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { continue; }
    let near = F.spot.w * smoothstep(1.0, 0.8, distance(w.xy, F.spot.xy) / F.spot.z); let d = distance(w.xy, F.hand.xy) / F.hand.z; let lamp = 1.0 + 1.6 * near + 1.5 * F.hand.w * exp(-d * d); var sum = vec3f(0.0); let deep = smoothstep(0.2, 0.75, k.x);
    if (day < 1.0) { // the sky from above, and a little light from the ground underneath
      let ring = ringLight(w.xy, high); let under = exp(-high / 3.5) * (0.6 - 0.4 * n.z); let light = (0.008 + 0.06 * deep * (0.62 + 0.38 * n.z) + 0.10 * under) * ring.x + ring.y * F.film.w * deep; let warm = mix(F.tint[2].rgb, vec3f(1.0, 0.86, 0.62), max(min(1.0, under * 1.5), ring.y * 0.8));
      sum = (warm * light * F.more.x * lamp + 0.05 * thrown(w.xy)) * (mood(w, far) * (1.0 - day));
    }
    // On paper the sun picks out the clumps, and the ink sits between them.
    if (day > 0.0) { let sun = max(dot(n, vec3f(0.627, -0.33, 0.706)), 0.0); sum += vec3f(mix(0.62, 0.03, smoothstep(0.05, 0.7, sun)) * (1.25 - 0.75 * deep) * lamp * (1.0 + 1.6 * ringLight(w.xy, 0.0).y) * day * faint(far)); }
    shine(c, sum * (each * fresh), fract(roll * 13.7));
  }
}`;

// One entry for every square of 4 m between four measured crowns, 8 bytes each: where it is, how high the ground is, and the height of the leaves at its corners. Sorted into tiles of 128 m, like the walls.
export function plant(top, w, h, floor, origin) {
  const cols = (w >> 5) + 1, many = cols * ((h >> 5) + 1), list = []; const at = (x, y) => (y >> 5) * cols + (x >> 5), count = new Uint32Array(many + 1);
  for (let y = 1; y < h - 2; y++) for (let x = 1; x < w - 2; x++) { const q = y * w + x, a = top[q], b = top[q + 1], c = top[q + w], d = top[q + w + 1]; if (a + b + c + d < 8) continue; const g = floor(x * 2 + 1.5, y * 2 + 1.5), z = (v) => Math.min(255, Math.round(v * 4)); list.push((x | (y << 11) | (Math.max(0, Math.min(2047, Math.round((g + 10) * 16))) << 21)) >>> 0, (z(a) | (z(b) << 8) | (z(c) << 16) | (z(d) << 24)) >>> 0); count[at(x, y) + 1]++; }
  for (let k = 1; k <= many; k++) count[k] += count[k - 1]; const next = count.slice(), out = new Uint32Array(list.length), tiles = new Map();
  for (let k = 0; k < list.length; k += 2) { const x = list[k] & 2047, y = (list[k] >>> 11) & 1023, t = at(x, y), i = next[t]++; out[i * 2] = list[k]; out[i * 2 + 1] = list[k + 1]; const low = (list[k] >>> 21) / 16 - 10, v = list[k + 1], high = low + Math.max(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, v >>> 24) / 4 + 2; let e = tiles.get(t); if (!e) { const x0 = origin[0] + (t % cols) * 128, y0 = origin[1] + Math.floor(t / cols) * 128; tiles.set(t, e = { first: count[t], n: count[t + 1] - count[t], x0: x0 - 3, y0: y0 - 3, x1: x0 + 137, y1: y0 + 137, z0: low, z1: high }); } e.z0 = Math.min(e.z0, low); e.z1 = Math.max(e.z1, high); }
  return { out, tiles: [...tiles.values()] };
}
