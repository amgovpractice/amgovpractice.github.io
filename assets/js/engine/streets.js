// The walls of ordinary buildings: about 250,000 pieces, found by edges.js where the survey's roofs end. The five landmarks have their own in landmarks.js.
// Nothing is downloaded or stored for them. For each piece the card places as many points as the picture needs, always in the same spots. The windows, and which of them are lit, are made up.
import { landmarks } from './landmarks.js';
import { FRAME, POINT } from './shaders.js';
import { TREES } from './trees.js';

const ENDS = /* wgsl */`// Where a piece starts and ends inside its square of the map, in meters. The last eight are the two sides of a corner.
const ENDS = array<vec4f, 24>(vec4f(0.0), vec4f(1.0, 0.0, 0.0, 1.0), vec4f(1.0, 0.0, 2.0, 1.0), vec4f(0.0, 1.0, 2.0, 1.0), vec4f(0.0, 1.0, 1.0, 2.0), vec4f(1.0, 0.0, 1.0, 2.0), vec4f(0.0), vec4f(2.0, 1.0, 1.0, 2.0), vec4f(2.0, 1.0, 1.0, 2.0), vec4f(0.0), vec4f(1.0, 0.0, 1.0, 2.0), vec4f(0.0, 1.0, 1.0, 2.0), vec4f(0.0, 1.0, 2.0, 1.0), vec4f(1.0, 0.0, 2.0, 1.0), vec4f(1.0, 0.0, 0.0, 1.0), vec4f(0.0),
  vec4f(0.0, 1.0, 2.5, 1.0), vec4f(1.0, 0.0, 1.0, 2.5), vec4f(2.0, 1.0, -0.5, 1.0), vec4f(1.0, 0.0, 1.0, 2.5), vec4f(0.0, 1.0, 2.5, 1.0), vec4f(1.0, 2.0, 1.0, -0.5), vec4f(2.0, 1.0, -0.5, 1.0), vec4f(1.0, 2.0, 1.0, -0.5));
`;
// Close walls also go into the exact map of shapes, as plain rectangles, so nothing shines through them and their edges are clean.
const SHAPES = /* wgsl */`${FRAME}${ENDS}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> points: array<vec2u>;
@vertex fn main(@builtin(vertex_index) v: u32, @builtin(instance_index) id: u32) -> @builtin(position) vec4f {
  let p = points[id]; let e = ENDS[(p.x >> 23u) & 31u]; let turn = f32((p.y >> 20u) & 63u) * (6.2831853 / 64.0); let a = F.area.xy + (vec2f(f32(p.x & 4095u), f32((p.x >> 12u) & 2047u)) + 0.5) * 2.0 + e.xy + vec2f(cos(turn), sin(turn)) * 1.5; let k = (0x32u >> v) & 1u; let up = (0x2cu >> v) & 1u;
  return F.vp * vec4f(a + (e.zw - e.xy) * (f32(k) * 1.1 - 0.05), mix(f32(p.y & 1023u), f32((p.y >> 10u) & 1023u), f32(up)) * 0.25 - 10.0, 1.0);
}`;

const STREETS = /* wgsl */`${POINT}
override MOST = 480.0;
${ENDS}@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let b = batches[g.x]; let alone = b.z == 1u; if (!alone && l >= b.y) { return; } let id = b.x + select(l, 0u, alone); let p = points[id]; let shape = (p.x >> 23u) & 31u; let up = f32((p.x >> 28u) & 1u); let low = f32(p.y & 1023u) * 0.25 - 10.0; let top = f32((p.y >> 10u) & 1023u) * 0.25 - 10.0; let turn = f32((p.y >> 20u) & 63u) * (6.2831853 / 64.0); let n = vec2f(cos(turn), sin(turn));
  // The map keeps roofs a little small, so they never hide their own points. The wall belongs a meter and a half farther out.
  let e = ENDS[shape]; let a = F.area.xy + (vec2f(f32(p.x & 4095u), f32((p.x >> 12u) & 2047u)) + 0.5) * 2.0 + e.xy + n * 1.5; let along = e.zw - e.xy; let tall = top - low;
  let mid = vec3f(a + along * 0.5, (low + top) * 0.5); let to = F.eye.xyz - mid; let far = length(to); let facing = dot(n, to.xy) / far; if (facing < 0.015) { return; } let c0 = F.vp * vec4f(mid, 1.0); if (c0.w < 2.0) { return; }
  let wide = c0.w * F.lod.y; let pixel = wide * wide; let area = length(along) * tall * facing; let want = F.lod.x * 0.75 * area / pixel; let luck = hash1(id); if (want < 1.0 && luck > want) { return; } let full = max(1.0, min(want, MOST)); let each = min(F.lod.z, area / (min(max(want, 1e-3), MOST) * pixel)); let s1 = hash1(id + 7919u);
  // Buildings differ. Near the Mall they're stone, lit from below, with no windows to speak of. Farther off they're offices.
  let house = hash1(u32(top * 2.0) + 31u); let stone = smoothstep(430.0, 330.0, abs(mid.y - 20.0)) * step(-250.0, mid.x) * step(mid.x, 2840.0); let offices = (1.0 - stone) * (1.0 - up) * step(7.0, tall); let sun = dot(n, vec2f(0.57, -0.30)); let run = vec2f(-n.y, n.x);
  let loose = 0.9 / sqrt(full); // a little scatter, so the even spacing never shows up as a pattern
  for (var i = select(0.0, f32(l), alone); i < full; i += select(1.0, 64.0, alone)) {
    let roll = hash1(id * 613u + u32(i)); let w = vec3f(a + along * fract(luck * 7.31 + i * 0.7548776662 + (roll - 0.5) * loose), low + tall * fract(s1 + i * 0.5698402910 + (fract(roll * 57.3) - 0.5) * loose)); let c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w) { continue; }
    let s = vec2f(c.x, -c.y) / c.w * 0.5 + 0.5; var day = 0.0; var kept = 1.0; if (F.dawn.w > 0.0) { day = dayAt(s.y * F.size.y); kept = mix(1.0, smoothstep(F.clear.x, F.clear.y, s.x) * smoothstep(F.clear.w, F.clear.z, s.y), day); kept *= kept; }
    let fresh = clamp(full * kept - i, 0.0, 1.0); if (fresh <= 0.0 || hidden(c)) { continue; }
    let h = w.z - low; let under = top - w.z; let bay = vec2f(dot(w.xy, run) / 3.4, (h - 1.0) / 3.9); let q = fract(bay); let pane = offices * step(0.2, q.x) * step(q.x, 0.8) * step(0.22, q.y) * step(q.y, 0.76) * step(0.0, bay.y) * step(1.4, under); let cell = vec2i(floor(bay));
    let near = F.spot.w * smoothstep(1.0, 0.8, distance(w.xy, F.spot.xy) / F.spot.z); let d = distance(w.xy, F.hand.xy) / F.hand.z; let lamp = 1.0 + 1.6 * near + 1.5 * F.hand.w * exp(-d * d); var sum = vec3f(0.0);
    if (day < 1.0) {
      let on = step(hash1(u32(cell.x + 4096) * 131u + u32(cell.y) * 7u + u32(top * 4.0) * 977u), 0.08 + 0.34 * house * house); let ring = ringLight(w.xy, h * 0.05); let street = exp(-h / 5.0) * (1.0 - up);
      let wall = mix(0.035 + 0.05 * house + 0.12 * street, 0.06 + 0.2 * exp(-h / 10.0), stone); let light = mix(wall, on * (0.7 + 0.6 * house) + 0.012, pane) * ring.x + ring.y * F.film.w; let warm = mix(mix(vec3f(0.80, 0.90, 1.0), F.tint[1].rgb, stone), vec3f(1.0, 0.82, 0.58), max(max(pane, street * 0.6), ring.y * 0.8));
      sum = (warm * light * F.more.x * lamp + 0.14 * thrown(w.xy)) * (mood(w, far) * (1.0 - day));
    }
    // On paper: sunlit walls are nearly bare, the others are in shade, and windows are the darkest thing on both.
    if (day > 0.0) { let tone = mix(0.16, 0.03, smoothstep(-0.06, 0.12, sun)); let line = step(under, 0.9) * 0.3 + (1.0 - pane) * offices * step(q.y, 0.07) * 0.10; sum += vec3f((mix(tone, tone + 0.24, pane) + line) * lamp * (1.0 + 1.6 * ringLight(w.xy, 0.0).y) * day * faint(far)); }
    shine(c, sum * (each * fresh), fract(roll * 13.7));
  }
  // At night a thin line runs along the edge of the roof where it faces you, so a building reads as one from the air.
  let edge = smoothstep(1.3, 0.6, wide) * smoothstep(25.0, 90.0, F.eye.z - top) * select(1.0, 0.5, up > 0.5) * step(4.0, tall); if (edge <= 0.0 || F.dawn.w > 0.0) { return; } let long = length(along) / wide; let dots = clamp(ceil(long * 1.6), 1.0, 32.0);
  for (var i = select(0.0, f32(l), alone); i < dots; i += select(1.0, 64.0, alone)) {
    let w = vec3f(a + along * ((i + hash1(id * 97u + u32(i))) / dots), top); let c = F.vp * vec4f(w, 1.0); if (c.w < 1.6 || abs(c.x) > c.w || abs(c.y) > c.w || hidden(c)) { continue; }
    let ring = ringLight(w.xy, 1.0); shine(c, vec3f(1.0, 0.95, 0.88) * (0.5 * edge * long / dots * ring.x * F.more.x * mood(w, far)), hash1(id * 31u + u32(i)));
  }
}`;

// Runs the walls and the trees: which squares of the map are in the picture, and how the card gets to them.
export function createStreets(mall) {
  const { device, buf, group } = mall, B = GPUBufferUsage, MOST = 24000, others = mall.extra, streets = { on: true, ready: null }, layers = [];
  const lShapes = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }, { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }] }), shaping = device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [lShapes] }), vertex: { module: device.createShaderModule({ code: SHAPES }) }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count: 4 } }); let pShapes = null, gShapes = null, plain = [];
  const layer = (name, code) => { const o = { name, pieces: null, tiles: [], pipe: null, bind: null, bound: null, batches: new Uint32Array(MOST * 4), list: buf(MOST * 16, B.STORAGE | B.COPY_DST, name + ' batches'), count: 0, drawn: 0, m: 0, slot: name === 'trees' ? 6 : 5 }; streets[name] = o; layers.push(o); return mall.compute([mall.lCity], code).then((p) => { o.pipe = p; }); };
  const worker = new Worker(new URL('./edges.js', import.meta.url), { type: 'module' }), built = [layer('streets', STREETS), layer('trees', TREES)], found = new Promise((ok) => { worker.onmessage = ({ data }) => { worker.terminate(); for (const [o, d] of [[streets.streets, data.walls], [streets.trees, data.trees]]) { o.pieces = buf(Math.max(8, d.out.byteLength), B.STORAGE | B.COPY_DST, o.name); device.queue.writeBuffer(o.pieces, 0, d.out); o.tiles = d.tiles; o.count = d.out.length / 2; } ok(); }; });
  streets.ready = Promise.all([...built, found, shaping.then((p) => { pShapes = p; })]).then(() => { gShapes = group(lShapes, [{ buffer: mall.frameBuf }, { buffer: streets.streets.pieces }]); streets.set = true; });
  worker.postMessage({ index: { ground: mall.index.ground, roofs: mall.index.roofs, crowns: mall.index.crowns, origin: mall.index.origin }, url: mall.base + 'land.bin', clear: landmarks().map((b) => b.clear).flat() });
  const outside = (t) => { const planes = mall.planes; for (let k = 0; k < 4; k++) { const a = planes[k * 4], b = planes[k * 4 + 1], d = planes[k * 4 + 2]; if (a * (a > 0 ? t.x1 : t.x0) + b * (b > 0 ? t.y1 : t.y0) + d * (d > 0 ? t.z1 : t.z0) + planes[k * 4 + 3] < 0) return true; } return false; };
  const away = (t) => { const c = mall.camera; return Math.hypot(Math.max(t.x0 - c.x, 0, c.x - t.x1), Math.max(t.y0 - c.y, 0, c.y - t.y1)); }, reach = () => 0.22 / (2 * Math.tan(mall.camera.fov / 2) / mall.shared.H); // from here on, a piece needs so few points that one worker can do it
  mall.shapes = (r) => {
    if (!streets.set || !streets.on || !mall.shared) return;
    if (mall.turn(5) || !plain.length) { const far = reach(), b = device.createRenderBundleEncoder({ colorFormats: [], depthStencilFormat: 'depth32float', sampleCount: 4 }); b.setPipeline(pShapes); b.setBindGroup(0, gShapes); for (const t of streets.streets.tiles) if (away(t) < far && !outside(t)) b.draw(6, t.n, 0, t.first); plain = [b.finish()]; }
    r.executeBundles(plain);
  };
  mall.extra = (e) => {
    others?.(e); if (!streets.set || !streets.on || !mall.shared) return; const s = mall.shared, far = reach();
    for (const o of layers) {
      if (o.bound !== s) { o.bound = s; o.bind = group(mall.lCity, [{ buffer: mall.frameBuf }, { buffer: o.pieces }, { buffer: mall.tilesBuf }, { buffer: o.list }, { buffer: s.image }, { buffer: s.veil }, s.detail.createView(), s.linear, s.cast.createView(), s.built.createView()]); } const pick = !o.m || mall.turn(o.slot); let m = pick ? 0 : o.m; if (pick) o.drawn = 0;
      if (pick) for (const t of o.tiles) { if (outside(t)) continue; o.drawn += t.n; const close = away(t) < far && m + t.n < MOST - 6000, many = close ? 1 : 64;
        for (let at = 0; at < t.n && m < MOST; at += many) { const q = m++ * 4; o.batches[q] = t.first + at; o.batches[q + 1] = Math.min(many, t.n - at); o.batches[q + 2] = close ? 1 : 0; } }
      o.m = m; if (!m) continue; if (pick) device.queue.writeBuffer(o.list, 0, o.batches, 0, m * 4); const p = e.beginComputePass({ timestampWrites: mall.clock.pass(o.name) }); p.setPipeline(o.pipe); p.setBindGroup(0, o.bind); p.dispatchWorkgroups(m); p.end();
    }
  };
  return streets;
}
