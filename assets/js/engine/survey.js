// Everything about the city that doesn't depend on what draws it: loading the survey a piece at a time, the camera's numbers, and which points are worth drawing.
// Whoever draws hands over a card: points(byte, data, from, n), tiles(first, rows), detail(dots, w, h), ground(levels, leafy).
import { LINEAR } from '../flag.js';

export function mul(o, a, b) { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
const calm = (c, k) => { const g = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map((v) => g + (v - g) * k); }; // the same color, partway to gray
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PLANAR = 0.7, S = 2, MOST = 8192, GROW = 900; // PLANAR: points per square meter when no two are closer than 1 m. S: the light lands on a grid this many times finer than the picture. GROW: how long new points take to appear, in ms
const radical = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, SHIFTS = Array.from({ length: 16 }, (_, k) => [(radical(k + 1, 2) - 0.5) / S, (radical(k + 1, 3) - 0.5) / S]);
const bits32 = new Uint32Array(1), asFloat = new Float32Array(bits32.buffer), half = (v) => { if (v < 6.2e-5) return 0; asFloat[0] = v; return (bits32[0] >>> 13) - (112 << 10); };

// The files the first picture needs, all asked for at once.
export function fetchSurvey(base, opening) { const get = (f) => fetch(base + f).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.arrayBuffer(); }); return { get, index: get('index.json').then((bytes) => ({ size: bytes.byteLength, ...JSON.parse(new TextDecoder().decode(bytes)) })), land: get('land.bin'), opening: opening ? get('opening.bin') : null }; }
export const looks = (index) => ({ index, shared: null, tiles: [], used: 0, loaded: 0, bytes: index.size, drawn: 0, eager: 0.45, gentle: false, calm: false, stats: { cpu: 0, most: 0, batches: 0, decode: 0 }, ground: null, shown: false, hideFlock: false, early: [], glow: [0, 0, 1, 0], rings: [], camera: { ...index.start, yaw: index.start.yaw * Math.PI / 180, pitch: index.start.pitch * Math.PI / 180, fov: index.start.fov * Math.PI / 180 },
    // The look. perPixel: points wanted per pixel. speck: the most light one point may give. keep: how many old frames a moving picture blends in.
    perPixel: 2, speck: 3, contrast: 1.45, unlit: 1, light: 1, haze: 1 / 3200, along: 0.92, edgeOn: 0.5, exposure: 4.8, film: 1.55, black: 0.008, flash: 0.32, keep: 8,
    // Warm white for what people built, a little cool for trees and water, and real color only for the flag. The last number is how strongly each one shines.
    hush: [0, 0.3, 0.13, 0.34], words: new Float32Array(56), loud: new Float32Array(56), pool: [-1125, -41, -510, 10], water: [2.14, 0.5], mirror: false, clear: [0.6, 0.8, 2, 3], spot: [0, 0, 1, 0], hand: [0, 0, 1, 0], dust: [0, 0, 1, 0], cloth: [0, 0, 0, 0], flying: 0, dawn: 0,
    ink: [0.42, 1.5, 0.5, 0.1, 0.3, 2.6, 1.5], sky: [hex('#0b1426'), hex('#14213d'), hex('#1a2846'), hex('#07090f')], paper: hex('#fcf9f2'), pen: hex('#14161c'),
    tints: [[1, 0.9, 0.76, 0.6], [1, 0.94, 0.85, 0.95], [0.66, 0.86, 0.84, 0.55], [0.42, 0.66, 1, 0.8], [1, 0.84, 0.66, 0.8], [...calm(LINEAR.red, 0.6), 1.15], [...calm(LINEAR.white, 0.8), 1.35], [...calm(LINEAR.blue, 0.6), 1.7]]
});

export function createSurvey(mall, { files, land, clear, card, space }) {
  const { index } = mall, { get } = files, openingSoon = files.opening, landBytes = land, R = index.roofs, frame = new Float32Array(320), batches = new Uint32Array(MOST * 4); mall.bytes += landBytes.byteLength; let W = 0, H = 0, count = 0, cap = 0;
  const state = index.bundles.map(() => 0), waiting = [], helpers = [], parcels = [], known = new Map(); let coming = 0;
  // How many points per square meter there are by now, for every 64 m square. New points fade in and the rest give up light to them, so detail grows without the brightness jumping.
  const DW = Math.round(R.w * R.step / 64), DH = Math.round(R.h * R.step / 64), goal = new Float32Array(DW * DH), dense = new Float32Array(DW * DH).fill(0.004), dots = new Uint16Array(DW * DH), uneven = [], marked = new Uint8Array(DW * DH), stir = (i) => { if (!marked[i]) { marked[i] = 1; uneven.push(i); } }; let settling = true, dotted = 0; for (let i = 0; i < goal.length; i++) stir(i);
  function thicken(now) { if (!settling) return; const k = 1 - Math.exp(-Math.min(200, now - dotted) / (GROW * 0.36)); dotted = now; let left = 0; for (const i of uneven) { const g = Math.max(0.004, goal[i]); dense[i] += (g - dense[i]) * k; if (Math.abs(g - dense[i]) > g * 0.004) uneven[left++] = i; else { dense[i] = g; marked[i] = 0; } dots[i] = half(dense[i]); } uneven.length = left; settling = left > 0; card.detail(dots, DW, DH); }

    const grounded = new Promise((ok) => { for (let k = 0; k < 2; k++) { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = true; helpers.push(w); w.postMessage({ index, bytes: landBytes, main: k === 1, clear }); w.onmessage = ({ data }) => { if (data.ground) { mall.ground = data.ground; card.ground(data.levels, data.leafy); ok(); } if (data.ground || data.ready) { w.busy = false; next(); } else got(w, data); }; } });
  function hand() { for (const w of helpers) { if (w.busy || !parcels.length || mall.gentle && mall.tiles.length && helpers.some((o) => o.busy)) continue; const { id, bytes } = parcels.shift(); w.busy = true; w.postMessage({ id, bytes }, [bytes]); } }
  function got(w, m) { w.busy = false; hand(); if (m.error) { console.error('Could not open a file of points: ' + m.error); if (m.id >= 0) state[m.id] = 3; return; } mall.stats.decode += m.ms; if (m.id >= 0) state[m.id] = 2; waiting.push(m); }
  let sent = 0; function settle(now, all = !mall.tiles.length) { // the card gets a fifth of a megabyte a frame, so no frame has too much to do
    const m = waiting[0]; if (!m) return; const n = m.out.length / 2, at = mall.used, part = Math.min(m.out.length - sent, all ? 1e9 : 40960); if (at + n > space) { waiting.shift(); return; }
    if (part) { card.points(at * 8 + sent * 4, m.out, sent, part); sent += part; if (!all) return; } waiting.shift(); sent = 0; mall.used += n; const rows = [], first = mall.tiles.length, lifts = [];
    for (const t of m.tiles) {
      const key = t.l * 1048576 + t.y * 1024 + t.x, old = known.get(key), size = index.tile[t.l], fine = size / 2048, hi = PLANAR / index.spacing[t.l] ** 2, lo = t.l ? PLANAR / index.spacing[t.l - 1] ** 2 : 0, x = index.origin[0] + t.x * size, y = index.origin[1] + t.y * size, tile = old || { k: mall.tiles.length, from: 0, x0: x, y0: y, x1: x + size, y1: y + size, l: t.l, lo, hi, all: t.all, flock: !!t.flock, z0: t.low, z1: t.high };
      if (old && old.n >= t.n) continue; tile.from = old ? old.n : 0; tile.first = at + t.at; tile.n = t.n; tile.born = m.id < 0 ? -1e9 : now; tile.z0 = Math.min(tile.z0, t.low); tile.z1 = Math.max(tile.z1, t.high); mall.loaded += t.n - tile.from; if (!old) { known.set(key, tile); mall.tiles.push(tile); rows.push(x + fine / 2, y + fine / 2, index.origin[2], 1 / t.all, fine, fine, 0.05, lo, hi, 0, 0, 0); }
      const rho = lo + (hi - lo) * t.n / t.all; for (let j = Math.floor((y - index.origin[1]) / 64); j < (y - index.origin[1] + size) / 64; j++) for (let i = Math.floor((x - index.origin[0]) / 64); i < (x - index.origin[0] + size) / 64; i++) if (i >= 0 && j >= 0 && i < DW && j < DH && goal[j * DW + i] < rho) { goal[j * DW + i] = rho; stir(j * DW + i); if (m.id < 0) dense[j * DW + i] = rho; if (!settling) dotted = now; settling = true; }
      if (tile.flock) lifts.push([tile, m.seats.subarray(t.at, t.at + t.n), t.glow]);
    }
    if (rows.length) card.tiles(first, new Float32Array(rows)); if (mall.onFlock) for (const [tile, seats, glow] of lifts) mall.onFlock(tile, seats, glow); else mall.early.push(...lifts); // tiles that come before anybody asks about them wait
  }
  // The files with points that become the flag come before the rest while it's wanted. On slow internet it takes off without some of them, and those spots fill in by themselves.
  const crew = index.bundles.map((b) => index.flock.some(([l, x, y]) => { if (l !== b.l) return false; const s = index.tile[l], cx = index.origin[0] + (x + 0.5) * s, cy = index.origin[1] + (y + 0.5) * s; return cx > b.box[0] && cx < b.box[2] && cy > b.box[1] && cy < b.box[3]; })); mall.calling = false; mall.crewed = () => !waiting.some((m) => m.id < 0 || crew[m.id]) && state.every((v, i) => !crew[i] || v >= 2);
  const worth = (i) => { const b = index.bundles[i], c = mall.camera, dx = Math.max(b.box[0] - c.x, 0, c.x - b.box[2]), dy = Math.max(b.box[1] - c.y, 0, c.y - b.box[3]), d = Math.hypot(dx, dy, c.z), lo = b.l ? PLANAR / index.spacing[b.l - 1] ** 2 : 0.012, ax = (b.box[0] + b.box[2]) / 2 - c.x, ay = (b.box[1] + b.box[3]) / 2 - c.y, facing = (Math.cos(c.yaw) * ax + Math.sin(c.yaw) * ay) / (Math.hypot(ax, ay) + 1); return (b.l === 0 ? 20 : 1) * (crew[i] && mall.calling ? 12 : 1) * (mall.per * Math.min(1, Math.max(0, c.z) / d + 0.12) / (d * d) / lo) * (facing > 0.3 || d < 400 ? 1 : 0.3); };
  function next() { // the file whose absence shows the most comes next
    hand(); if (!mall.shown || !mall.per) return; const free = 4 - Math.max(coming, parcels.length); if (free <= 0) return; const best = []; for (let i = 0; i < state.length; i++) { if (state[i]) continue; const v = worth(i); if (v <= mall.eager) continue; let k = best.length; while (k > 0 && best[k - 1][1] < v) k--; if (k < free) { best.splice(k, 0, [i, v]); best.length = Math.min(best.length, free); } }
    for (const [id] of best) { state[id] = 1; coming++; get(index.bundles[id].f).then((bytes) => { mall.bytes += bytes.byteLength; parcels.push({ id, bytes }); }, () => { state[id] = 0; }).finally(() => { coming--; next(); }); }
  }
  openingSoon?.then((bytes) => { mall.bytes += bytes.byteLength; mall.openingBytes = mall.bytes; parcels.unshift({ id: -1, bytes }); hand(); });


  // ---------- The camera ----------
  const P = new Float32Array(16), V = new Float32Array(16), VP = new Float32Array(16), J = new Float32Array(16), PREV = new Float32Array(16), planes = new Float32Array(16), seen = new Float64Array(9), put = (o, a, b, c, d) => { frame[o] = a; frame[o + 1] = b; frame[o + 2] = c; frame[o + 3] = d; }; mall.view = VP;
  // How much each of the four nearest samples counts, for every one of the small shifts.
  const WEIGHTS = SHIFTS.map((shift) => new Float32Array(shift.flatMap((j) => { const w = [-0.75, -0.25, 0.25, 0.75].map((v) => Math.exp(-((v - j) ** 2) / (2 * 0.4 * 0.4))), s = w[0] + w[1] + w[2] + w[3]; return w.map((g) => g * 2 / s); })));
  // The colors hardly ever change, so they only go in now and then.
  function mix() { mall.tints.forEach((v, k) => frame.set(v, 92 + k * 4)); put(124, index.origin[0], index.origin[1], 1 / (DW * 64), 1 / (DH * 64)); mall.sky.forEach((v, k) => frame.set(v, 156 + k * 4)); frame.set(mall.paper, 172); frame.set(mall.pen, 176); frame.set(mall.pool, 180); }
  mall.view = VP; mall.planes = planes;
  function look() {
    const c = mall.camera, t = Math.tan(c.fov / 2), a = W / H, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), fx = cy * cp, fy = sy * cp, fz = sp, rx = sy, ry = -cy, ux = -cy * sp, uy = -sy * sp, uz = cp, angle = 2 * t / H; PREV.set(VP);
    V.set([rx, ux, -fx, 0, ry, uy, -fy, 0, 0, uz, -fz, 0, -(rx * c.x + ry * c.y), -(ux * c.x + uy * c.y + uz * c.z), fx * c.x + fy * c.y + fz * c.z, 1]); const n = 1.5, f = 12000; P.fill(0); P[0] = 1 / (t * a); P[5] = 1 / t; P[8] = -(c.sx || 0); P[9] = -(c.sy || 0); P[10] = f / (n - f); P[11] = -1; P[14] = n * f / (n - f); mul(VP, P, V); if (!count) PREV.set(VP);
    // Each frame the whole grid moves by a fraction of a sample. Blended over time, specks glide between pixels instead of hopping.
    const [jx, jy] = SHIFTS[count % SHIFTS.length], ox = 2 * jx / W, oy = -2 * jy / H; J.set(VP); for (let k = 0; k < 4; k++) { J[k * 4] += ox * VP[k * 4 + 3]; J[k * 4 + 1] += oy * VP[k * 4 + 3]; }
    let same = true; const is = (k, v) => { if (seen[k] !== v) { seen[k] = v; same = false; } }; is(0, c.x); is(1, c.y); is(2, c.z); is(3, c.yaw); is(4, c.pitch); is(5, c.fov); is(6, c.sx || 0); is(7, c.sy || 0); is(8, mall.dawn); mall.per = mall.perPixel / angle ** 2; cap = !count || mall.cut ? 0 : same ? Math.min(40, cap + 1) : Math.min(mall.keep, cap + 1); if (mall.cut || count % 30 === 0) mix(); mall.cut = false;
    frame.set(J, 0); frame.set(PREV, 16); put(32, c.x, c.y, c.z, mall.time || 0); put(36, rx * t * a, ry * t * a, 0, mall.glow[0]); put(40, ux * t, uy * t, uz * t, mall.glow[1]); put(44, fx - rx * t * a * (c.sx || 0) - ux * t * (c.sy || 0), fy - ry * t * a * (c.sx || 0) - uy * t * (c.sy || 0), fz - uz * t * (c.sy || 0), 1 / mall.glow[2]); put(48, W, H, W * S, H * S); put(52, mall.perPixel, angle, mall.speck, mall.contrast); frame.set(WEIGHTS[count % SHIFTS.length], 56); put(64, mall.light, cap, count, mall.unlit); put(68, mall.haze, mall.along, mall.edgeOn, mall.glow[3]); put(72, mall.exposure, mall.film, mall.black, mall.flash);
    for (let k = 0; k < 4; k++) { const s = k & 1 ? -1 : 1, r = k >> 1; const edge = mall.dawn < 1 ? (mall.calm ? 1.015 : 1.06) : k === 0 ? 1 - 2 * Math.max(0, mall.clear[0]) : k === 2 ? 1 - 2 * Math.max(0, 1 - mall.clear[3]) : 1; for (let j = 0; j < 4; j++) planes[k * 4 + j] = VP[j * 4 + 3] * edge + s * VP[j * 4 + r]; const g = mall.rings[k]; if (g) put(76 + k * 4, g.x, g.y, g.r, g.a); else put(76 + k * 4, 0, 0, 0, 0); }
    const px = H / Math.max(1, mall.tall || H), day = mall.dawn; put(128, (day * (H / px + 120) - 60) * px, 60 * px, 1.4 * px, day > 0 ? 1 : 0); frame.set(mall.clear, 132); frame.set(mall.hush, 136); frame.set(mall.spot, 140); frame.set(mall.hand, 144); frame.set(mall.ink, 148); put(184, mall.water[0], mall.water[1], mall.time || 0, mall.flying); for (let k = 0; k < 4; k++) frame[304 + k] = mall.cloth[k] * px; for (let k = 0; k < 56; k++) { frame[188 + k] = mall.words[k] * px; frame[244 + k] = mall.loud[k] * (k % 4 === 1 ? px : 1); } frame.set(mall.dust, 300);
  }
  // Decides how many points of each tile to draw. It works from the tile's nearest corner, and the shader trims the rest point by point.
  function choose(now) {
    let m = 0, sum = 0; const c = mall.camera, per = mall.per;
    for (const t of mall.tiles) {
      if (mall.hideFlock && t.flock) continue; let out = false; for (let k = 0; k < 4 && !out; k++) { const a = planes[k * 4], b = planes[k * 4 + 1], d = planes[k * 4 + 2]; if (a * (a > 0 ? t.x1 : t.x0) + b * (b > 0 ? t.y1 : t.y0) + d * (d > 0 ? t.z1 : t.z0) + planes[k * 4 + 3] < 0) out = true; } if (out) continue;
      const dx = Math.max(t.x0 - c.x, 0, c.x - t.x1), dy = Math.max(t.y0 - c.y, 0, c.y - t.y1), dz = Math.max(t.z0 - c.z, 0, c.z - t.z1), d2 = Math.max(4, dx * dx + dy * dy + dz * dz), slant = Math.min(1, Math.max(0.12, Math.max(0, c.z - t.z0) / Math.sqrt(d2) + 0.12)), part = Math.min(1, (per * slant / d2 - t.lo) / (t.hi - t.lo)); if (part <= 0) continue;
      const grown = t.from + (t.n - t.from) * Math.min(1, (now - t.born) / GROW), n = Math.ceil(Math.min(grown, t.all * part)); sum += n; for (let at = 0; at < n && m < MOST; at += 2048) { const q = m++ * 4; batches[q] = t.first + at; batches[q + 1] = Math.min(2048, n - at); batches[q + 2] = t.k; batches[q + 3] = at; }
      if (mall.mirror && t.x1 > -1750 && t.x0 < -420 && t.y1 > -520 && t.y0 < 480) for (let at = 0; at < n && m < MOST; at += 2048) { const q = m++ * 4; batches[q] = t.first + at; batches[q + 1] = Math.min(2048, n - at) | 65536; batches[q + 2] = t.k; batches[q + 3] = at; }
    }
    mall.drawn = sum; mall.stats.batches = m; return m;
  }

  // For exact moments: waits until every file this view needs is on the card and all of it has come up.
  mall.complete = async () => { for (let calm = 0; calm < 3;) { next(); const busy = coming || parcels.length || waiting.length || helpers.some((w) => w.busy); calm = busy ? 0 : calm + 1; settle(performance.now(), true); await new Promise((ok) => setTimeout(ok, 12)); } mall.whole(); };
  // Resolves when the files that matter most for this view are in. The finest detail can follow.
  mall.ready = async (enough = 1.6) => { for (;;) { next(); const least = Math.max(enough, mall.eager), missing = state.some((v, i) => v !== 2 && v !== 3 && worth(i) > least); /* never wait for a file next() won't ask for */ if (!missing && !waiting.length && mall.tiles.length) return; if (waiting.length) { settle(performance.now(), true); await new Promise((ok) => setTimeout(ok, 0)); } else await new Promise((ok) => setTimeout(ok, 12)); } };
  // Everything that's on the card shows at once, without fading in.
  mall.whole = () => { for (const t of mall.tiles) t.born = -1e9; for (let i = 0; i < goal.length; i++) { dense[i] = Math.max(0.004, goal[i]); stir(i); } settling = true; dotted = 0; };
  mall.busy = () => settling || waiting.length > 0 || coming > 0 || parcels.length > 0; // still filling in
  // True once the opening is on the card.
  mall.opened = () => mall.tiles.length > 0; mall.ahead = () => waiting.length > 0; mall.show = () => { mall.shown = true; next(); };
  mall.floor = (x, y) => { const g = mall.ground, i = index.ground, fx = Math.min(i.w - 1.01, Math.max(0, (x - index.origin[0]) / i.step - 0.5)), fy = Math.min(i.h - 1.01, Math.max(0, (y - index.origin[1]) / i.step - 0.5)), ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, q = iy * i.w + ix; return (g[q] * (1 - u) + g[q + 1] * u) * (1 - v) + (g[q + i.w] * (1 - u) + g[q + i.w + 1] * u) * v; };

  return { frame, batches, look, settle, thicken, choose, next, grounded, size(w, h) { W = w; H = h; count = 0; }, get count() { return count; }, counted() { count++; } };
}
