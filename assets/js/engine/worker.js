// Undoes the packing and hands back points the graphics card can read as they are. Runs beside the page, so the page never waits.
import { STARS, STRIPE, UNION, starDistance } from '../flag.js';

import { crownTops } from './crowns.js';

let info, ground, marks = [], leaves = null, tiled = null, cw = 0, ch = 0; const seat = new Map();
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const squash = (v) => { v &= 0x55555555; v = (v | (v >>> 1)) & 0x33333333; v = (v | (v >>> 2)) & 0x0f0f0f0f; v = (v | (v >>> 4)) & 0x00ff00ff; return (v | (v >>> 8)) & 0xffff; };
const mix = (n) => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return (n ^ (n >>> 15)) >>> 0; };

// The ground at 8 m, the roofs at 2 m and the tree crowns at 4 m. From all three comes a map of everything solid, with coarser and coarser copies that hold the highest point, so a ray can cross empty air in big steps.
async function land({ index, bytes, main, clear }) {
  info = index; marks = clear; const { w, h, z } = index.ground, b = await inflate(bytes), n = w * h, g = new Float32Array(n), R = index.roofs, roofs = b.subarray(n * 2, n * 2 + R.w * R.h), crowns = b.subarray(n * 2 + R.w * R.h); let p = 0;
  for (let y = 0; y < h; y++) { let last = 0; for (let x = 0; x < w; x++, p++) { const d = b[p] | (b[p + n] << 8); last += (d >>> 1) ^ -(d & 1); g[p] = last * z + index.origin[2]; } }
  ground = g; for (const [l, x, y, ...rect] of index.flock) seat.set(l * 1048576 + y * 1024 + x, rect); shuffle(index.lifts);
  tiled = roofs; cw = R.w >> 1; ch = R.h >> 1; const soft = (map, w, h, fx, fy) => { fx = Math.min(w - 1.01, Math.max(0, fx)); fy = Math.min(h - 1.01, Math.max(0, fy)); const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, k = iy * w + ix; return (map[k] * (1 - u) + map[k + 1] * u) * (1 - v) + (map[k + w] * (1 - u) + map[k + w + 1] * u) * v; };
  leaves = crownTops(crowns, cw, ch, index.crowns.z, (x, y) => soft(g, w, h, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5)); if (!main) return null;
  // The landmarks have exact shapes of their own (landmarks.js), so on this map there's only ground where they stand.
  for (const [x0, y0, x1, y1] of clear) for (let y = Math.floor((y0 - index.origin[1]) / R.step); y <= (y1 - index.origin[1]) / R.step; y++) for (let x = Math.floor((x0 - index.origin[0]) / R.step); x <= (x1 - index.origin[0]) / R.step; x++) roofs[y * R.w + x] = 0;
  const W = R.w, H = R.h, solid = new Uint8Array(W * H), leafy = leaves.map((t) => (t > 2 ? 255 : 0));
  for (let y = 0, q = 0; y < H; y++) for (let x = 0; x < W; x++, q++) { const low = soft(g, w, h, (x + 0.5) / 4 - 0.5, (y + 0.5) / 4 - 0.5), leaf = soft(leaves, cw, ch, (x + 0.5) / 2 - 0.5, (y + 0.5) / 2 - 0.5); solid[q] = roofs[q] || Math.max(0, Math.floor((low + Math.max(-1.6, leaf - 0.6)) / R.z)); }
  // The rays treat the space between four heights as one smooth patch, so from the second copy on, each square holds the highest corner of the patches inside it.
  const levels = [{ w: W, h: H, data: solid }], tops = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = y * W + x, r = x < W - 1 ? 1 : 0, d = y < H - 1 ? W : 0; tops[q] = Math.max(solid[q], solid[q + r], solid[q + d], solid[q + d + r]); }
  while (levels.length < 8) { const a = levels.length === 1 ? { w: W, h: H, data: tops } : levels.at(-1), nw = Math.max(1, a.w >> 1), nh = Math.max(1, a.h >> 1), d = new Uint8Array(nw * nh); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { let m = 0; for (let j = y * 2; j < Math.min(a.h, y * 2 + (y === nh - 1 ? 3 : 2)); j++) for (let i = x * 2; i < Math.min(a.w, x * 2 + (x === nw - 1 ? 3 : 2)); i++) { const v = a.data[j * a.w + i]; if (v > m) m = v; } d[y * nw + x] = m; } levels.push({ w: nw, h: nh, data: d }); }
  return { ground: g, levels, leafy: { w: cw, h: ch, data: Uint8Array.from(leafy) } };
}
// Where a point sits on the flag, and which ink it wears there: 15 bits across, 15 bits down, 2 bits of color. 0 white, 1 red, 2 blue.
// The flag is a grid with one seat for every point that can lift, so it's equally full everywhere. Each tile gets its own rectangle of seats.
// Then whole rows slide sideways and whole columns slide up or down. That mixes the rectangles into shapes with no straight edges, and since a slide only trades places, every seat still has one point.
// Long, slow waves bend the shapes. On top of that every row and column moves by its own amount: most hardly at all, some a little, and one in eight far, the way a few birds in a flock do.
let ROWS = 0, COLS = 0; const TAU = Math.PI * 2, slides = [];
const own = (n, size) => { const e = mix(Math.imul(n + 1, 0x9e3779b1)); return size * ((e & 7) === 0 ? 0.09 : (e & 7) < 4 ? 0.02 : 0.004) * (((e >>> 8) & 4095) / 2047.5 - 1); };
function shuffle(total) {
  ROWS = Math.ceil(Math.sqrt(total / 1.9)); COLS = Math.ceil(ROWS * 1.9);
  for (const [n, size, a, p, q, b, r, t, salt] of [[ROWS, COLS, 0.035, 2, 0.7, 0.016, 5, 2.1, 0], [COLS, ROWS, 0.06, 3, 1.9, 0.03, 8, 0.4, 70001], [ROWS, COLS, 0.022, 4, 4.4, 0.008, 13, 1.2, 140003], [COLS, ROWS, 0.028, 6, 3.3, 0.012, 21, 5.1, 210011]]) slides.push(Int32Array.from({ length: n }, (_, k) => Math.round(size * (a * Math.sin(TAU * p * k / n + q) + b * Math.sin(TAU * r * k / n + t)) + own(k + salt, size) * (n === ROWS ? 0.53 : 1) + size * 4)));
}
function trade(c, r) { c = (c + slides[0][r]) % COLS; r = (r + slides[1][c]) % ROWS; c = (c + slides[2][r]) % COLS; r = (r + slides[3][c]) % ROWS; return [c, r]; }
// The seats of one rectangle, in the same order the points come in, so neighbors on the ground stay neighbors on the flag.
function bench(rect) { const c0 = Math.round(rect[0] * COLS), r0 = Math.round(rect[1] * ROWS), w = Math.max(1, Math.round(rect[2] * COLS) - c0), h = Math.max(1, Math.round(rect[3] * ROWS) - r0), list = new Uint32Array(w * h); let n = 1, m = 0; while (n < Math.max(w, h)) n *= 2; for (let k = 0; k < n * n; k++) { const c = squash(k), r = squash(k >>> 1); if (c < w && r < h) list[m++] = (r0 + r) * COLS + c0 + c; } return list; }
function place(u, v) {
  const x = u * 1.9, y = v; let ink = Math.floor(y / STRIPE) % 2 ? 0 : 1; if (x < UNION.width && y < UNION.height) { ink = 2; for (const [a, b] of STARS) if (Math.abs(x - a) < 0.032 && Math.abs(y - b) < 0.032 && starDistance(x - a, y - b) <= 0) { ink = 0; break; } }
  return (Math.min(32767, Math.floor(u * 32768)) | (Math.min(32767, Math.floor(v * 32768)) << 15) | (ink << 30)) >>> 0;
}
// How high the leaves go at this spot, from the four nearest squares of the map.
function crown(x, y) { const fx = Math.min(cw - 1.01, Math.max(0, x / 4 - 0.5)), fy = Math.min(ch - 1.01, Math.max(0, y / 4 - 0.5)), ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, q = iy * cw + ix; return (leaves[q] * (1 - u) + leaves[q + 1] * u) * (1 - v) + (leaves[q + cw] * (1 - u) + leaves[q + cw + 1] * u) * v; }
// Whether a point has nothing under it. In 2014 there were cranes over a building site by the Monument, and all the survey got of them is lines in the air.
function hanging(x, y, z) { const R = info.roofs, i = Math.floor(x / R.step), j = Math.floor(y / R.step); let top = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) top = Math.max(top, tiled[(j + b) * R.w + i + a] || 0); return z > top * R.z + 11.4; }
function open(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length), count = v.getUint32(0, true), tiles = []; let o = 4, total = 0;
  for (let t = 0; t < count; t++, o += 18) { const many = [0, 1, 2, 3, 4].map((k) => v.getUint16(o + 8 + k * 2, true)), n = many.reduce((a, c) => a + c); tiles.push({ x: v.getInt16(o, true), y: v.getInt16(o + 2, true), l: v.getUint16(o + 4, true), all: v.getUint16(o + 6, true), many, n, at: total, low: 9999, high: -9999 }); total += n; }
  const at = []; let s = o + 20; for (let k = 0; k < 5; k++, o += 4) { at.push(s); s += v.getUint32(o, true); } let [G, G2, Z, Z2, S] = at;
  const out = new Uint32Array(total * 2), gw = info.ground.w, gh = info.ground.h, gs = info.ground.step, z0 = info.origin[2]; let seats = null;
  for (const t of tiles) {
    // Points arrive in order of place. They're put back shuffled, so that the first tenth, or the first half, is spread evenly over the whole tile. That's what lets detail grow one point at a time.
    // A tile that only brought its first part puts each of those points exactly where the full tile will have it.
    const size = info.tile[t.l], step = info.step[t.l], fine = size / 2048, sub = Math.round(step / fine), spot = new Uint32Array(t.all), id = t.l * 16777216 + t.y * 4096 + t.x; let bits = 0; while (1 << bits < t.all) bits++; for (let k = 0, r = 0, full = 1 << bits; k < full; k++) { let j = k, q = 0; for (let a = 0; a < bits; a++) { q = (q << 1) | (j & 1); j >>= 1; } if (q < t.all) spot[q] = r++; }
    const ox = t.x * size, oy = t.y * size, rect = seat.get(t.l * 1048576 + t.y * 1024 + t.x); let k = 0, low = 9999, high = 0, glow = 0; const seatsHere = rect ? bench(rect) : null, X = info.origin[0] + ox, Y = info.origin[1] + oy, near = marks.filter((m) => X < m[2] && X + size > m[0] && Y < m[3] && Y + size > m[1]); if (rect) { seats ||= new Uint32Array(total); t.flock = true; }
    for (let kind = 0; kind < 5; kind++) {
      const zs = info.zstep[kind], loose = Math.round(zs / 0.05); let m = 0, z1 = 0, z2 = 0, z3 = 0, s1 = 10, s2 = 10, s3 = 10;
      for (let c = 0; c < t.many[kind]; c++, k++) {
        while (spot[k] >= t.n) k++;
        let d = b[G++]; if (d >= 224) { if (d === 255) { d = b[G2] | (b[G2 + 1] << 8) | (b[G2 + 2] << 16); G2 += 3; } else d = 224 + ((d - 224) << 8 | b[G2++]); } m += d;
        d = b[Z++]; if (d >= 224) { if (d === 255) { d = b[Z2] | (b[Z2 + 1] << 8) | (b[Z2 + 2] << 16); Z2 += 3; } else d = 224 + ((d - 224) << 8 | b[Z2++]); } const z = ((d >>> 1) ^ -(d & 1)) + ((2 * z1 + z2 + z3 + 2) >> 2); z3 = z2; z2 = z1; z1 = z;
        d = b[S++]; const light = ((d >>> 1) ^ -(d & 1)) + ((2 * s1 + s2 + s3 + 2) >> 2); s3 = s2; s2 = s1; s1 = light; glow += light * light;
        const x = squash(m), y = squash(m >>> 1), gx = Math.min(gw - 1.01, Math.max(0, (ox + (x + 0.5) * step) / gs - 0.5)), gy = Math.min(gh - 1.01, Math.max(0, (oy + (y + 0.5) * step) / gs - 0.5)), ix = gx | 0, iy = gy | 0, u = gx - ix, q = iy * gw + ix, f = gy - iy, floor = (ground[q] * (1 - u) + ground[q + 1] * u) * (1 - f) + (ground[q + gw] * (1 - u) + ground[q + gw + 1] * u) * f;
        // Places are stored to 12, 25 or 50 cm, which is about as well as the survey itself knows them. A small scatter inside that keeps the rounding from showing up as a grid.
        const e = mix(Math.imul(k + 1, 0x9e3779b1) ^ id), cap = kind === 2 ? crown(ox + (x + 0.5) * step, oy + (y + 0.5) * step) : 0, tall = cap > 3 && z * zs > cap + 0.8 ? cap + 0.8 * ((e >>> 12) & 255) / 255 : z * zs, zq = Math.max(0, Math.min(4095, Math.round((floor + tall - z0) / 0.05) + (loose > 1 ? ((e >>> 8) % loose) - (loose >> 1) : 0))); if (zq < low) low = zq; if (zq > high) high = zq;
        // The survey's roofs stay on the landmarks, a little darker, because the walls carry the light now. The few points it got on the Monument's steep sides go.
        let shown = light; if (kind && kind !== 3 && tall > 38 && !near.length && hanging(ox + (x + 0.5) * step, oy + (y + 0.5) * step, floor + tall)) shown = 0; if (near.length && kind && z * zs > 3) for (const m of near) if (X + x * step > m[0] && X + x * step < m[2] && Y + y * step > m[1] && Y + y * step < m[3]) shown = z * zs < 10 ? 0 : Math.round(light * m[4]);
        const up = kind === 0 || kind === 3 ? 0 : Math.min(255, Math.round(Math.sqrt(Math.max(0, z * zs)) * 19)), i = t.at + spot[k]; out[i * 2] = (x * sub + (e % sub)) | ((y * sub + ((e >>> 4) % sub)) << 11) | (zq << 22); out[i * 2 + 1] = (zq >>> 10) | (shown << 4) | (kind << 10) | (up << 13);
        // Neighbors on the ground stay neighbors on the flag.
        if (rect) {
          const q = seatsHere[Math.floor((k + 0.5) / t.all * seatsHere.length)], [c, r] = trade(q % COLS, Math.floor(q / COLS)); seats[i] = place((c + 0.5 + 0.6 * (((e >>> 7) & 255) / 255 - 0.5)) / COLS, (r + 0.5 + 0.6 * (((e >>> 17) & 255) / 255 - 0.5)) / ROWS);
        }
      }
    }
    t.glow = glow / (info.lights ** 2); t.low = low * 0.05 + z0; t.high = high * 0.05 + z0;
  }
  return { tiles, out, seats };
}
onmessage = async ({ data }) => {
  try {
    if (data.index) { const g = await land(data); postMessage(data.main ? g : { ready: true }); return; }
    const b = await inflate(data.bytes), t = performance.now(), { tiles, out, seats } = open(b); postMessage({ id: data.id, tiles, out, seats, ms: performance.now() - t }, seats ? [out.buffer, seats.buffer] : [out.buffer]);
  } catch (e) { postMessage({ id: data.id, error: String(e.stack || e) }); }
};
