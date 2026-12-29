// The same city for browsers that have WebGL2 and no WebGPU: the same places, cameras and points, by night and by day, and the flag whole and waving.
// It leaves out what needs WebGPU: the points that fly up and become the flag, the dust under a held finger, the filled-in leaves and the fifty flags around the Monument.
// To the rest of the page it looks just like mall.js. The programs are in gl-shaders.js, and loading and the camera are shared, in survey.js.
import { LINEAR, STAR } from '../flag.js';
import { CLOTH, DOT, EMPTY, FLAG, FULL, HOUSE, HOUSES, LAND, MERGE, POINTS, SHOW, STONE, VEIL, WALLS } from './gl-shaders.js';
import { landmarks } from './landmarks.js';
import { createSurvey, fetchSurvey, looks } from './survey.js';

const REACH = [[0, 0, 0], [0, -1, 0]]; // the farthest the cloth ever swings, in flag heights
for (const [x, y, z] of [[0.95, 1.05, 0.32], [1.9, 1.09, 0.42]]) for (const a of [0, -y]) for (const b of [z, -z]) REACH.push([x, a, b]);
const ROW = 1024, FLOATS = 24, NX = 41, NY = 22, RAD = Math.PI / 180; // ROW: numbers about tiles in one row of their picture. NX, NY: the cloth's grid

function tools(gl) {
  const unit = {}, shader = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); return s; };
  return {
    program(vs, fs) {
      const p = gl.createProgram(), a = shader(gl.VERTEX_SHADER, vs), b = shader(gl.FRAGMENT_SHADER, fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); let at = null;
      // Waiting to ask until the first use lets the browser build them all at the same time.
      return { use(uniforms = {}, pictures = {}) {
        if (!at) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('WebGL: ' + (gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p))); at = {}; const f = gl.getUniformBlockIndex(p, 'Frame'); if (f !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, f, 0); }
        gl.useProgram(p); const where = (n) => (n in at ? at[n] : (at[n] = gl.getUniformLocation(p, n)));
        for (const [n, v] of Object.entries(uniforms)) { const l = where(n); if (!l) continue; if (typeof v === 'number') gl.uniform1f(l, v); else gl[`uniform${v.size || v.length}fv`](l, v); }
        let k = 0; for (const [n, t] of Object.entries(pictures)) { const l = where(n); if (!l) { k++; continue; } gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, k++); } return where;
      } };
    },
    picture(w, h, format, smooth = false, levels = 1) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, smooth ? gl.LINEAR : levels > 1 ? gl.NEAREST_MIPMAP_NEAREST : gl.NEAREST], [gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; },
    easel(color, depth) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); if (depth instanceof WebGLRenderbuffer) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); else if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return f; },
    store(data, usage = gl.STATIC_DRAW) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; }
  };
}

export async function createGL(canvas, { base, opening = true } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' }); if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null; const multi = gl.getExtension('WEBGL_multi_draw'), { program, picture, easel, store } = tools(gl);
  const files = fetchSurvey(base, opening), index = await files.index, R = index.roofs, mall = Object.assign(looks(index), { canvas, base, gl, clock: { total: null, parts: {} }, device: { queue: { onSubmittedWorkDone: async () => gl.finish() } }, calling: false, streetsOn: true }), marks = landmarks();
  const P = { walls: program(FULL, WALLS), veil: program(FULL, VEIL), points: program(POINTS(!!multi), DOT), flat: program(LAND(false), STONE), round: program(LAND(true), STONE), flatDepth: program(LAND(false), EMPTY), roundDepth: program(LAND(true), EMPTY), houses: program(HOUSES, HOUSE), housesDepth: program(HOUSES, EMPTY), flag: program(FLAG(false), CLOTH(false, STAR.radius)), flagDepth: program(FLAG(false), EMPTY), merge: program(FULL, MERGE), show: program(FULL, SHOW) };

  // ---------- What's on the card ----------
  const total = index.bundles.reduce((n, b) => n + b.n, index.opening.n), points = store(total * 8), empty = gl.createVertexArray(), eye = gl.createBuffer(), rows = new Float32Array(ROW * 13 * 4), asked = new Uint32Array(1024 * 4 * 4); gl.bindBuffer(gl.UNIFORM_BUFFER, eye); gl.bufferData(gl.UNIFORM_BUFFER, 1280, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, eye); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const tiles = picture(ROW, 13, gl.RGBA32F), draws = picture(1024, 4, gl.RGBA32UI), solid = picture(R.w, R.h, gl.R8, false, 8), leafy = picture(R.w >> 1, R.h >> 1, gl.R8), nothing = picture(1, 1, gl.R8); let detail = null;
  const cloud = gl.createVertexArray(); gl.bindVertexArray(cloud); gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 0, 0);
  const send = (t, level, x, y, w, h, format, type, data, from = 0) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, level, x, y, w, h, format, type, data, from); };
  const survey = createSurvey(mall, { files, land: await files.land, space: total, clear: marks.map((b) => b.clear.map((r) => [...r, b.name === 'monument' ? 0 : 0.5])).flat(), card: {
    points(at, data, from, n) { gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.bufferSubData(gl.ARRAY_BUFFER, at, data, from, n); },
    tiles(first, list) { rows.set(list, first * 12); const a = Math.floor(first * 3 / ROW), b = Math.floor((first * 3 + list.length / 4 - 1) / ROW); send(tiles, 0, 0, a, ROW, b - a + 1, gl.RGBA, gl.FLOAT, rows, a * ROW * 4); },
    detail(dots, w, h) { detail ||= picture(w, h, gl.R16F, true); send(detail, 0, 0, 0, w, h, gl.RED, gl.HALF_FLOAT, dots); },
    ground(levels, green) { levels.forEach((m, k) => send(solid, k, 0, 0, m.w, m.h, gl.RED, gl.UNSIGNED_BYTE, m.data)); send(leafy, 0, 0, 0, green.w, green.h, gl.RED, gl.UNSIGNED_BYTE, green.data); }
  } });

  // The landmarks' pieces, flat ones and round ones apart, and where the sun stands for each building.
  const pieces = { flat: [], round: [] }, suns = new Float32Array(32); suns.size = 4; marks.forEach((b, house) => { const s = b.sun, l = Math.hypot(...s); suns.set(s.map((v) => v / l), house * 4); for (const p of b.pieces) { const d = [...p.data]; d[23] = d[23] + house * 65536; pieces[d[3] > 0.5 ? 'round' : 'flat'].push(d); } });
  const stone = Object.fromEntries(Object.entries(pieces).map(([k, list]) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); store(new Float32Array(list.flat())); for (let a = 0; a < 6; a++) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, FLOATS * 4, a * 16); gl.vertexAttribDivisor(a, 1); } return [k, { v, n: list.length, corners: k === 'round' ? 20 * 12 * 6 : 6 }]; }));
  const build = (kind, p, uniforms, pictures) => { const s = stone[kind]; p.use(uniforms, pictures); gl.bindVertexArray(s.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, s.corners, s.n); };

  // Ordinary buildings, found by the same helper as always. Trees keep the points the survey has.
  let houses = null; { const w = new Worker(new URL('./edges.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { w.terminate(); const v = gl.createVertexArray(), b = store(data.walls.out); gl.bindVertexArray(v); gl.enableVertexAttribArray(0); gl.vertexAttribDivisor(0, 1); houses = { v, b, tiles: data.walls.tiles }; mall.cut = true; }; w.postMessage({ index: { ground: index.ground, roofs: R, crowns: index.crowns, origin: index.origin }, url: base + 'land.bin', clear: marks.map((b) => b.clear).flat() }); }
  const outside = (t) => { const p = mall.planes; for (let k = 0; k < 4; k++) { const a = p[k * 4], b = p[k * 4 + 1], d = p[k * 4 + 2]; if (a * (a > 0 ? t.x1 : t.x0) + b * (b > 0 ? t.y1 : t.y0) + d * (d > 0 ? t.z1 : t.z0) + p[k * 4 + 3] < 0) return true; } return false; };
  let near = []; const town = (p, pictures) => { if (!houses) return; p.use({}, pictures); gl.bindVertexArray(houses.v); gl.bindBuffer(gl.ARRAY_BUFFER, houses.b); for (const t of near) { gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 0, t.first * 8); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, t.n); } };


  // ---------- The flag ----------
  const flag = createFlag(gl, mall, P, store); mall.makeFlight = async () => flag; mall.makeStreets = () => ({ on: true, ready: Promise.resolve() });

  // ---------- The picture ----------
  let W = 0, H = 0, made = null, flip = 0; const tall = mall;
  function size() {
    const w = canvas.width, h = canvas.height; if (w === W && h === H) return; W = w; H = h; survey.size(W, H); if (made) { for (const t of made.all) gl.deleteTexture(t); for (const f of made.easels) gl.deleteFramebuffer(f); gl.deleteRenderbuffer(made.water); }
    const w4 = Math.ceil(W / 4), h4 = Math.ceil(H / 4), walls = picture(w4, h4, gl.R32F), veil = picture(w4, h4, gl.R32F), built = picture(W, H, gl.DEPTH_COMPONENT32F), now = picture(W, H, gl.RGBA16F), past = [0, 1].map(() => picture(W, H, gl.RGBA16F, true)), water = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, water); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    made = { w4, h4, walls, veil, built, now, past, water, all: [walls, veil, built, now, ...past], toWalls: easel(walls), toVeil: easel(veil), solid: easel(now, built), light: easel(now), mirror: easel(now, water), toPast: past.map((t) => easel(t)) }; made.easels = [made.toWalls, made.toVeil, made.solid, made.light, made.mirror, ...made.toPast]; mall.shared = { W, H }; mall.onSize?.();
  }
  let before = 0, picked = 0, round = 0, jump = true, first = [], counts = []; const last = [0, 0, 0, 0, 0], turned = (k, v) => { if (last[k] !== v) { last[k] = v; jump = true; } }; mall.turn = (k) => jump || (mall.calm ? (round & 7) === k : (round & 1) === (k & 1));
  // One draw for each tile. What a draw needs to know about its tile is in a small picture.
  function list(m) { const b = survey.batches; let n = -1; first.length = counts.length = 0; for (let i = 0; i < m; i++) { const q = i * 4, many = b[q + 1] & 65535, water = b[q + 1] >> 16; if (b[q + 3] === 0) { n++; if (n >= 4096) break; first.push(b[q]); counts.push(many); asked.set([b[q + 2], b[q], water, 0], n * 4); } else counts[n] += many; } picked = Math.min(n + 1, 4096); if (picked) send(draws, 0, 0, 0, 1024, Math.ceil(picked / 1024), gl.RGBA_INTEGER, gl.UNSIGNED_INT, asked); first = Int32Array.from(first); counts = Int32Array.from(counts); }
  const full = (f, w, h, p, uniforms, pictures) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); p.use(uniforms, pictures); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  mall.draw = (time, dt = Math.min(0.05, Math.max(0, time - before))) => {
    const t0 = performance.now(); before = time; size(); mall.time = time; jump = mall.cut || !survey.count || !picked; turned(0, W); turned(1, H); turned(2, mall.hideFlock); turned(3, mall.mirror); turned(4, mall.perPixel); round++; flag.step(dt); mall.hideFlock = false;
    survey.look(); survey.settle(t0); if (mall.turn(1)) survey.thicken(t0); gl.bindBuffer(gl.UNIFORM_BUFFER, eye); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, survey.frame); if (mall.turn(0)) { const m = survey.choose(t0); first = []; counts = []; list(m); } if (mall.turn(5) && houses) near = houses.tiles.filter((t) => !outside(t) && Math.hypot(Math.max(t.x0 - mall.camera.x, 0, mall.camera.x - t.x1), Math.max(t.y0 - mall.camera.y, 0, mall.camera.y - t.y1)) < 5200);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); full(made.toWalls, made.w4, made.h4, P.walls, { box: [index.origin[0], index.origin[1], R.step, 255 * R.z] }, { solid, leafy }); full(made.toVeil, made.w4, made.h4, P.veil, {}, { walls: made.walls });
    // First everything solid goes into a map of depths, then the light on it, and then the points.
    gl.bindFramebuffer(gl.FRAMEBUFFER, made.solid); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false);
    build('flat', P.flatDepth, { flip: 1 }); build('round', P.roundDepth, { flip: 1 }); town(P.housesDepth); flag.draw(P.flagDepth); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    const maps = { veil: made.veil, built: nothing, detail }; build('flat', P.flat, { flip: 1, suns }, maps); build('round', P.round, { flip: 1, suns }, maps); town(P.houses, maps); flag.draw(P.flag);
    if (mall.mirror && mall.dawn < 1) { gl.bindFramebuffer(gl.FRAMEBUFFER, made.mirror); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.colorMask(false, false, false, false); build('flat', P.flatDepth, { flip: -1 }); build('round', P.roundDepth, { flip: -1 }); gl.colorMask(true, true, true, true); gl.depthMask(false); const wet = { ...maps, built: made.built }; build('flat', P.flat, { flip: -1, suns }, wet); build('round', P.round, { flip: -1, suns }, wet); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, made.light); gl.disable(gl.DEPTH_TEST); const all = { veil: made.veil, built: made.built, detail };
    if (picked && detail) { const where = P.points.use({}, { ...all, tiles, draws }); gl.bindVertexArray(cloud); if (multi) multi.multiDrawArraysWEBGL(gl.POINTS, first, 0, counts, 0, picked); else for (let k = 0; k < picked; k++) { gl.uniform1i(where('ID'), k); gl.drawArrays(gl.POINTS, first[k], counts[k]); } }
    gl.disable(gl.BLEND); full(made.toPast[flip], W, H, P.merge, {}, { now: made.now, past: made.past[1 - flip], walls: made.walls, built: made.built }); full(null, W, H, P.show, {}, { kept: made.past[flip], walls: made.walls, built: made.built }); flip ^= 1; survey.counted();
    const spent = performance.now() - t0, u = mall.stats; u.cpu += (spent - u.cpu) * (survey.count < 9 ? 1 : 0.05); u.most = Math.max(u.most * 0.99, spent); if (mall.turn(7)) survey.next();
  };
  await survey.grounded; size(); return mall;
}

// The flag, whole and in the wind. The cloth is a smaller grid than the WebGPU one and the processor moves it, but the wind and the threads are the same.
function createFlag(gl, mall, P, store) {
  const n = NX * NY, C = 1.9 / (NX - 1), D = 1 / (NY - 1), x = new Float64Array(n * 3), was = new Float64Array(n * 3), v = new Float64Array(n * 3), y = new Float64Array(n * 3), out = new Float32Array(n * 8), corners = []; for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; x.set([i * C, -j * D, 0.02 * Math.sin(i * 0.26 + j * 0.12) * (i / NX)], k * 3); out[k * 8 + 6] = i * C; out[k * 8 + 7] = j * D; if (i < NX - 1 && j < NY - 1) corners.push(k, k + 1, k + NX, k + 1, k + NX + 1, k + NX); }
  // The twelve threads at every point, in flat lists the processor gets through quickly: which point each one runs to, how long it is at rest, how strongly it pulls, and whether it only works when it's squeezed, like the ones that resist a fold.
  const THREADS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 0.12], [-1, -1, 0.12], [1, -1, 0.12], [-1, 1, 0.12], [2, 0, 0.006], [-2, 0, 0.006], [0, 2, 0.006], [0, -2, 0.006]], who = new Int32Array(n * 12).fill(-1), long = THREADS.map(([i, j]) => Math.hypot(i * C, j * D)), pull = THREADS.map((t) => 1.2e6 * t[2]), bends = THREADS.map((t) => t[2] === 0.006);
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) THREADS.forEach(([a, b], s) => { if (i + a >= 0 && j + b >= 0 && i + a < NX && j + b < NY) who[(j * NX + i) * 12 + s] = ((j + b) * NX + i + a) * 3; });
  const sheet = gl.createVertexArray(), b = store(out.byteLength, gl.DYNAMIC_DRAW); gl.bindVertexArray(sheet); gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [a, size, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 32, at); } const order = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW); gl.bindVertexArray(null);
  let T = 0, much = 0, warm = 240, tiny = null; const top = new Float32Array(4), along = new Float32Array(4), lamp = new Float32Array(3); lamp.size = 3;
  const f = { mode: 0, since: 0, ring: [420, 1.9], active: false, count: 0, time: 0 };
  function move(h) {
    was.set(x); T += h; const U = 1.3;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = (j * NX + i) * 3; if (!i && (!j || j === NY - 1)) { x[k] = 0; x[k + 1] = -j * D; x[k + 2] = 0; y[k] = x[k]; y[k + 1] = x[k + 1]; y[k + 2] = 0; continue; }
      const i1 = Math.min(i + 1, NX - 1), i0 = Math.max(i - 1, 0), j1 = Math.min(j + 1, NY - 1), j0 = Math.max(j - 1, 0), a = (j * NX + i1) * 3, c = (j * NX + i0) * 3, d = (j0 * NX + i) * 3, e = (j1 * NX + i) * 3, ux = was[a] - was[c], uy = was[a + 1] - was[c + 1], uz = was[a + 2] - was[c + 2], vx = was[d] - was[e], vy = was[d + 1] - was[e + 1], vz = was[d + 2] - was[e + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, size = Math.hypot(nx, ny, nz) || 1e-9, area = size / (C * D * (i1 - i0) * (j1 - j0)), px = was[k], py = was[k + 1], q = px - T * U * 0.8, A = Math.sin(q * 2.3 + py * 1.7 + T * 0.31), B = Math.sin(q * 4.1 - py * 3.1 + 1.3 + T * 0.53), S = Math.sin(py * 2.7 + T * 0.9), g = Math.sin(T * 0.47) * 0.5 + Math.sin(T * 1.13 + 2) * 0.3;
      const ax = U * (1 + 0.16 * g + 0.1 * B) - v[k], ay = U * (0.05 + 0.1 * A) - v[k + 1], az = U * (0.17 * A + 0.14 * B + 0.07 * S + 0.1 * g) - v[k + 2], into = (ax * nx + ay * ny + az * nz) / size, push = into * (Math.abs(into) + 0.25) * 9 * area / size, h2 = h * h;
      for (let s = 0; s < 3; s++) x[k + s] = was[k + s] + v[k + s] * h; y[k] = x[k] + (push * nx + ax * 0.12) * h2; y[k + 1] = x[k + 1] + (push * ny + ay * 0.12 - 0.5) * h2; y[k + 2] = x[k + 2] + (push * nz + az * 0.12) * h2;
    }
    const m = 1 / (h * h);
    for (let round = 0; round < 5; round++) for (let p = 1; p < n; p++) {
      if (p === (NY - 1) * NX) continue; const k = p * 3, px = x[k], py = x[k + 1], pz = x[k + 2]; let fx = (y[k] - px) * m, fy = (y[k + 1] - py) * m, fz = (y[k + 2] - pz) * m, a = m, bb = m, c = m, d = 0, e = 0, o = 0;
      for (let s = 0, at = p * 12; s < 12; s++, at++) {
        const q = who[at]; if (q < 0) continue; const rx = px - x[q], ry = py - x[q + 1], rz = pz - x[q + 2], l = Math.max(Math.sqrt(rx * rx + ry * ry + rz * rz), 1e-7), L = long[s]; if (bends[s] && l > L) continue;
        const K = !bends[s] && l < L ? pull[s] * 0.25 : pull[s], w = K * (l - L) / l, side = K * Math.max(0, 1 - L / l), main = (K - side) / (l * l); fx -= rx * w; fy -= ry * w; fz -= rz * w; a += side + main * rx * rx; bb += side + main * ry * ry; c += side + main * rz * rz; d += main * rx * ry; e += main * rx * rz; o += main * ry * rz;
      }
      const c1 = bb * c - o * o, c2 = e * o - d * c, c3 = d * o - bb * e, det = a * c1 + d * c2 + e * c3, r5 = a * c - e * e, r6 = d * e - a * o, r9 = a * bb - d * d; x[k] = px + (c1 * fx + c2 * fy + c3 * fz) / det; x[k + 1] = py + (c2 * fx + r5 * fy + r6 * fz) / det; x[k + 2] = pz + (c3 * fx + r6 * fy + r9 * fz) / det;
    }
    for (let k = 0; k < n * 3; k++) v[k] = (x[k] - was[k]) / h * 0.9985;
  }
  function facing() { for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, a = (j * NX + Math.min(i + 1, NX - 1)) * 3, c = (j * NX + Math.max(i - 1, 0)) * 3, d = (Math.max(j - 1, 0) * NX + i) * 3, e = (Math.min(j + 1, NY - 1) * NX + i) * 3, ux = x[a] - x[c], uy = x[a + 1] - x[c + 1], uz = x[a + 2] - x[c + 2], vx = x[d] - x[e], vy = x[d + 1] - x[e + 1], vz = x[d + 2] - x[e + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; out[k * 8] = x[k * 3]; out[k * 8 + 1] = x[k * 3 + 1]; out[k * 8 + 2] = x[k * 3 + 2]; out[k * 8 + 3] = nx / l; out[k * 8 + 4] = ny / l; out[k * 8 + 5] = nz / l; } gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, out); }
  f.step = (dt) => { if (dt <= 0) return; const more = Math.min(warm, 2); warm -= more; for (let k = 0; k < more; k++) move(1 / 120); move(Math.min(0.02, dt * 0.6)); facing(); const goal = f.mode === 1 ? 1 : 0; much += (goal - much) * (1 - Math.exp(-dt * (goal ? 1.6 : 3))); if (Math.abs(goal - much) < 0.004) much = goal; mall.light += ((f.mode === 1 ? 0.6 : 1) - mall.light) * (1 - Math.exp(-dt * 0.8)); tiny?.(); };
  f.draw = (p) => { if (much <= 0) return; p.use({ top, along, lamp, how: [0.14, 1.5, 0.35, 0.25], much }); gl.bindVertexArray(sheet); gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0); };
  // It hangs where the other flag hangs: all of it, waves and all, stays inside a box on the screen.
  const TURN = 0.32, AWAY = 980; f.place = (box = [0.5, 0.08, 0.46, 0.38], c = mall.camera) => {
    const a = mall.canvas.width / mall.canvas.height, t = Math.tan(c.fov / 2), fx = Math.cos(c.yaw), fy = Math.sin(c.yaw), rx = fy, ry = -fx, k = Math.cos(TURN), q = Math.sin(TURN); let S = 240, right = 0, high = 200;
    for (let i = 0; i < 12; i++) {
      let l = 9, r = -9, u = 9, d = -9; for (const [X, Y, Z] of REACH) { const far = AWAY + S * (X * q - Z * k), px = ((right + S * (X * k + Z * q)) / far / t / a + (c.sx || 0) + 1) / 2, py = (1 - (high + S * Y) / far / t - (c.sy || 0)) / 2; l = Math.min(l, px); r = Math.max(r, px); u = Math.min(u, py); d = Math.max(d, py); }
      right += (box[0] + box[2] / 2 - (l + r) / 2) * 2 * t * a * AWAY; high -= (box[1] + box[3] / 2 - (u + d) / 2) * 2 * t * AWAY; S *= Math.min(box[2] / (r - l), box[3] / (d - u)) ** 0.8;
    }
    const ax = rx * k + fx * q, ay = ry * k + fy * q, L = [fy * -0.7 + fx * -0.3, -fx * -0.7 + fy * -0.3, 0.85], m = Math.hypot(...L); top.set([c.x + fx * AWAY + rx * right, c.y + fy * AWAY + ry * right, c.z + high, S]); along.set([ax, ay, 0, 0]); lamp.set(L.map((n) => n / m)); f.size = S;
  };
  f.gather = (at, box, c) => { if (f.mode === 1) return; f.place(box, c); f.mode = 1; f.since = 0; f.active = true; };
  f.release = () => { if (f.mode !== 1) return; f.mode = 0; f.since = 0; f.active = false; };
  f.toggle = (...a) => (f.mode === 1 ? f.release() : f.gather(...a));
  f.snap = async (up, box, c) => { if (up) f.gather(null, box, c); else f.release(); much = up ? 1 : 0; mall.light = up ? 0.6 : 1; };
  f.tick = (dt) => { if (tiny) f.step(dt); };
  // ---------- The small flag in the corner ----------
  f.small = async (small) => {
    const g = small.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true }); if (!g) return; const t = tools(g), p = t.program(FLAG(true), CLOTH(true, STAR.radius)), v = g.createVertexArray(), b2 = t.store(out.byteLength, g.DYNAMIC_DRAW), order2 = g.createBuffer(); g.bindVertexArray(v); g.bindBuffer(g.ARRAY_BUFFER, b2);
    for (const [a, size, at] of [[0, 3, 0], [1, 3, 12], [2, 2, 24]]) { g.enableVertexAttribArray(a); g.vertexAttribPointer(a, size, g.FLOAT, false, 32, at); } g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, order2); g.bufferData(g.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), g.STATIC_DRAW);
    let wide = small.clientWidth, high = small.clientHeight; new ResizeObserver(() => { wide = small.clientWidth; high = small.clientHeight; }).observe(small); const inks = new Float32Array([LINEAR.white, LINEAR.red, LINEAR.blue].flat().map((k) => Math.pow(k, 1 / 2.2))); inks.size = 3; const sun = new Float32Array([-0.5, 0.45, 0.74]); sun.size = 3;
    tiny = () => { const d = Math.min(3, devicePixelRatio || 1), w = Math.round(wide * d), h = Math.round(high * d); if (!w || !h) return; if (small.width !== w || small.height !== h) { small.width = w; small.height = h; } const S = Math.min(h * 0.84, w / 1.97); g.bindBuffer(g.ARRAY_BUFFER, b2); g.bufferSubData(g.ARRAY_BUFFER, 0, out); g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clearDepth(1); g.enable(g.DEPTH_TEST); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); p.use({ fit: [2 * S / w, 2 * S / h, -S * 1.9 / w, S / h], lamp: sun, inks }); g.bindVertexArray(v); g.drawElements(g.TRIANGLES, corners.length, g.UNSIGNED_SHORT, 0); };
  };
  mall.hideFlock = false; return f;
}
