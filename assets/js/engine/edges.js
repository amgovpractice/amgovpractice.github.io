import { crownTops } from './crowns.js';
import { plant } from './trees.js';

// Finds the walls of ordinary buildings. The plane looked down, so the survey has their roofs and hardly anything under them. But wherever the map of roofs drops by a floor or more, there has to be a wall.
// Runs beside the page. Every piece of wall is about 2 m long and takes 8 bytes: which square of the map it crosses and how, how high it starts and ends, and which way it faces.
const A = 1, B = 2, C = 4, D = 8, TURN = 64;
// The way each shape faces when it stands alone, in 64ths of a turn from east. A, B, C and D are the corners of a square: west, east, then the same a row north. A shape is the set of corners that are high.
const FACES = { [A]: 8, [B]: 24, [C]: 56, [D]: 40, [A | B]: 16, [C | D]: 48, [A | C]: 0, [B | D]: 32, [A | B | C]: 8, [A | B | D]: 24, [A | C | D]: 56, [B | C | D]: 40 };

onmessage = async ({ data: { index, url, clear } }) => {
  const b = new Uint8Array(await new Response((await fetch(url, { cache: 'force-cache' })).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), { w, h, z } = index.ground, n = w * h, R = index.roofs, W = R.w, H = R.h, roofs = b.subarray(n * 2, n * 2 + W * H), g = new Float32Array(n); let p = 0;
  for (let y = 0; y < h; y++) { let last = 0; for (let x = 0; x < w; x++, p++) { const d = b[p] | (b[p + n] << 8); last += (d >>> 1) ^ -(d & 1); g[p] = last * z + index.origin[2]; } }
  for (const [x0, y0, x1, y1] of clear) for (let y = Math.max(0, Math.floor((y0 - index.origin[1]) / R.step)); y <= Math.min(H - 1, (y1 - index.origin[1]) / R.step); y++) for (let x = Math.max(0, Math.floor((x0 - index.origin[0]) / R.step)); x <= Math.min(W - 1, (x1 - index.origin[0]) / R.step); x++) roofs[y * W + x] = 0;
  // Kiosks, tents and the odd treetop that got into the map don't get walls. Anything under about 300 square meters goes.
  const seen = new Uint8Array(W * H), stack = []; for (let q = 0; q < W * H; q++) { if (!roofs[q] || seen[q]) continue; const list = [q]; seen[q] = 1; stack.push(q); while (stack.length) { const k = stack.pop(), x = k % W; for (const d of [x ? -1 : 0, x < W - 1 ? 1 : 0, -W, W]) { const t = k + d; if (d && t >= 0 && t < W * H && roofs[t] && !seen[t]) { seen[t] = 1; stack.push(t); list.push(t); } } } if (list.length < 75) for (const k of list) roofs[k] = 0; }
  const floor = (x, y) => { const fx = Math.min(w - 1.01, Math.max(0, (x + 0.5) / 4 - 0.5)), fy = Math.min(h - 1.01, Math.max(0, (y + 0.5) / 4 - 0.5)), ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, k = iy * w + ix; return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + w] * (1 - u) + g[k + w + 1] * u) * v; };
  const high = (x, y) => { const r = roofs[y * W + x]; return r ? r * R.z + 1.4 : floor(x, y); }, list = [], put = (x, y, shape, low, top, turn, roof) => { list.push((x | (y << 12) | (shape << 23) | (roof ? 1 << 28 : 0)) >>> 0, (Math.max(0, Math.min(1023, Math.round((low + 10) * 4))) | (Math.max(0, Math.min(1023, Math.round((top + 10) * 4))) << 10) | (turn << 20)) >>> 0); };
  for (let y = 3; y < H - 4; y++) for (let x = 3; x < W - 4; x++) {
    const q = y * W + x; if (!(roofs[q] | roofs[q + 1] | roofs[q + W] | roofs[q + W + 1])) continue;
    const c = [high(x, y), high(x + 1, y), high(x, y + 1), high(x + 1, y + 1)], lo = Math.min(...c), hi = Math.max(...c); if (hi - lo < 3.5) continue;
    const mid = (lo + hi) / 2; let shape = 0, low = 1e9, top = -1e9; for (let k = 0; k < 4; k++) if (c[k] > mid) { shape |= 1 << k; top = Math.max(top, c[k]); } else low = Math.min(low, c[k]);
    // The way it faces, from the 6 by 6 squares around it. At a straight wall they agree, whatever its angle. Where they don't, there's a corner, and each side of it faces its own way.
    let gx = 0, gy = 0; for (let j = -2; j < 4; j++) for (let i = -2; i < 4; i++) { const r = roofs[(y + j) * W + x + i]; if (r && r * R.z + 1.4 > mid) { gx -= i - 0.5; gy -= j - 0.5; } }
    const straight = Math.hypot(gx, gy) > 24, turn = Math.round(Math.atan2(gy, gx) / (2 * Math.PI) * TURN + TURN) % TURN, roof = low > floor(x, y) + 7;
    if (shape === (A | D) || shape === (B | C)) { for (const s of shape === (A | D) ? [A, D] : [B, C]) put(x, y, s, low, top, FACES[s], roof); continue; }
    if (straight) { put(x, y, shape, low, top, turn, roof); continue; }
    const one = [A, B, C, D].indexOf(shape); if (one >= 0) { put(x, y, 16 + one * 2, low, top, one < 2 ? 16 : 48, roof); put(x, y, 17 + one * 2, low, top, one % 2 ? 32 : 0, roof); } // a corner that sticks out gets two short walls that meet
    else if ([A | B, C | D, A | C, B | D].includes(shape)) put(x, y, shape, low, top, FACES[shape], roof);
  }
  // Sorted into squares of 128 m, so the page can skip the ones that aren't in the picture.
  const cols = (W >> 6) + 1, count = new Uint32Array(cols * ((H >> 6) + 1) + 1), where = (k) => ((list[k] >>> 18) & 31) * cols + ((list[k] >>> 6) & 63); for (let k = 0; k < list.length; k += 2) count[where(k) + 1]++; for (let k = 1; k < count.length; k++) count[k] += count[k - 1];
  const next = count.slice(), out = new Uint32Array(list.length), tiles = new Map(); for (let k = 0; k < list.length; k += 2) { const t = where(k), at = next[t]++; out[at * 2] = list[k]; out[at * 2 + 1] = list[k + 1]; const low = (list[k + 1] & 1023) / 4 - 10, top = ((list[k + 1] >>> 10) & 1023) / 4 - 10; let e = tiles.get(t); if (!e) { const x = index.origin[0] + (t % cols) * 128, y = index.origin[1] + Math.floor(t / cols) * 128; tiles.set(t, e = { first: count[t], n: count[t + 1] - count[t], x0: x - 3, y0: y - 3, x1: x + 131, y1: y + 131, z0: low, z1: top }); } e.z0 = Math.min(e.z0, low); e.z1 = Math.max(e.z1, top); }
  const cw = W >> 1, ch = H >> 1, trees = plant(crownTops(b.subarray(n * 2 + W * H), cw, ch, index.crowns.z, (x, y) => floor(x * 2 + 0.5, y * 2 + 0.5)), cw, ch, floor, index.origin);
  postMessage({ walls: { out, tiles: [...tiles.values()] }, trees }, [out.buffer, trees.out.buffer]);
};
