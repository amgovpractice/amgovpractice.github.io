// The points that let go of the ground, and the cloth they gather on and turn into.
import { inkAt } from '../flag.js';
import { CAST, COUNT, FLIGHT, HOLD, NX, NY, PUSH, SETTLE, SHEET, SHOW, SMALL, TINY } from './flight-shaders.js';

const STEPS = 2, SWEEPS = 7, WARM = 360, HOME = 9.5, CREW = 1.36e6, REACH = [[0, 0, 0], [0, -1, 0]]; // cloth steps per frame, rounds of solving per step, steps of wind before anybody sees the flag, seconds until everybody is back, most points that can lift

// How far the cloth swings, measured over a minute of wind, in flag heights: along the flag, down, and toward you. proof.js has the ruler, called reach.
for (const [x, y, z] of [[0.95, 1.05, 0.32], [1.9, 1.09, 0.42]]) for (const a of [0, -y]) for (const b of [z, -z]) REACH.push([x, a, b]);

export async function createFlight(mall) {
  const { device, buf, layout, group, clock, frameBuf } = mall, B = GPUBufferUsage, T = GPUTextureUsage, CS = GPUShaderStage.COMPUTE;
  const lCloth = layout(CS, ['uniform', 'write', 'write', 'write', 'write']), store = (binding) => ({ binding, visibility: CS, storageTexture: { format: 'rgba16float' } }), lShow = device.createBindGroupLayout({ entries: [...[0, 1, 2].map(store), { binding: 3, visibility: CS, buffer: { type: 'read-only-storage' } }, { binding: 4, visibility: CS, buffer: { type: 'storage' } }] }), lAir = layout(CS, ['uniform', 'read', 'write', 'picture', 'picture', 'picture', 'write']);
  const lCast = device.createBindGroupLayout({ entries: [{ buffer: { type: 'uniform' } }, { texture: {} }, { texture: {} }, { sampler: {} }, { buffer: { type: 'read-only-storage' } }].map((e, binding) => ({ binding, visibility: CS, ...e })).concat(store(5)) });
  const lSheet = device.createBindGroupLayout({ entries: [{ buffer: { type: 'uniform' } }, { buffer: { type: 'uniform' } }, { texture: {} }, { texture: {} }, { sampler: {} }].map((e, binding) => ({ binding, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, ...e })) }), sheetCode = device.createShaderModule({ code: SHEET });
  const [pPush, pHold, pSettle, pShow, pCast, pFly, pDrift, pCount, pSheet] = await Promise.all([mall.compute([lCloth], PUSH), mall.compute([lCloth], HOLD), mall.compute([lCloth], SETTLE), mall.compute([lCloth, lShow], SHOW), mall.compute([lCast], CAST), mall.compute([mall.lCity, lAir], FLIGHT), mall.compute([mall.lCity, lAir], FLIGHT, { DRAW: 0 }), mall.compute([mall.lCity, lAir], COUNT),
    device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [lSheet] }), vertex: { module: sheetCode }, fragment: { module: sheetCode, targets: [{ format: 'rgba16float' }] }, multisample: { count: 4 }, depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } })]);

  const n = NX * NY, [x, was, v, y] = ['x', 'was', 'v', 'y'].map((l) => buf(n * 16, B.STORAGE | B.COPY_DST | B.COPY_SRC, 'cloth ' + l)), airBuf = buf(240, B.UNIFORM | B.COPY_DST, 'air'), air = new Float32Array(60);
  const pictures = [0, 1, 2].map(() => device.createTexture({ size: [NX, NY], format: 'rgba16float', usage: T.STORAGE_BINDING | T.TEXTURE_BINDING })), views = pictures.map((t) => t.createView()), seatBuf = buf(CREW * 4, B.STORAGE | B.COPY_DST, 'seats'), stateBuf = buf(CREW * 16, B.STORAGE | B.COPY_DST, 'state'), batchBuf = buf(1024 * 16, B.STORAGE | B.COPY_DST, 'flight batches'), inkBuf = buf(130 * 16, B.STORAGE | B.COPY_DST, 'ink'), landedBuf = buf(n * 8, B.STORAGE | B.COPY_DST, 'landed'), coverBuf = buf(n * 4, B.STORAGE | B.COPY_DST, 'cover');
  const corners = new Uint16Array((NX - 1) * (NY - 1) * 6), cornerBuf = buf(corners.byteLength, B.INDEX | B.COPY_DST, 'cloth corners'); for (let j = 0, k = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++, k += 6) { const a = j * NX + i; corners.set([a, a + 1, a + NX, a + 1, a + NX + 1, a + NX], k); } device.queue.writeBuffer(cornerBuf, 0, corners);
  const gCloth = group(lCloth, [{ buffer: airBuf }, ...[x, was, v, y].map((buffer) => ({ buffer }))]), gShow = group(lShow, [...views, { buffer: landedBuf }, { buffer: coverBuf }]), gAir = group(lAir, [{ buffer: airBuf }, { buffer: seatBuf }, { buffer: stateBuf }, ...views, { buffer: landedBuf }]); let gCity, gCast, gSheet;

  const f = {
    mode: 0, since: 0, time: 0, warm: 0, count: 0, active: false, from: [0, 0], x, v, still: false,
    wind: 1.3, weight: 0.5, pace: 0.6, cruise: 430, ring: [420, 1.9], away: 980, turn: 0.32, rush: [1.65, 2.4], // the wind in flag heights a second, how heavy the cloth is, how fast its time runs, how fast points fly, how fast the ring that calls them starts and how much it speeds up, how far away and how far turned the flag is, and how fast flying time runs on the way up and on the way home
    stay: 0.4, dim: 0.6, bright: 1, ambient: 0.14, key: 1.5, through: 0.35, glint: 0.25, own: 0.2, cast: 3.5, lamp: [-0.7, -0.3, 0.85] // the share of points that stay home, how far the city goes down, then the light on the flag: all of it, in the shade, on the lit side, coming through, glinting, how much points differ, what it throws on the ground, and where it comes from
  };
  // A flag that has never moved starts flat, with the smallest ripple, and gets a few seconds of wind before anybody sees it.
  function unfurl() { const p = new Float32Array(n * 4); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) p.set([i * 1.9 / (NX - 1), -j / (NY - 1), 0.02 * Math.sin(i * 0.11 + j * 0.05) * (i / NX), 0], (j * NX + i) * 4); device.queue.writeBuffer(x, 0, p); device.queue.writeBuffer(v, 0, new Float32Array(n * 4)); f.warm = WARM; }
  unfurl();

  // The average color of each piece of cloth, for the light it throws.
  { const ink = new Float32Array(130 * 4), rgb = { red: mall.tints[5], white: mall.tints[6], blue: mall.tints[7] }; for (let k = 0; k < 130; k++) for (let s = 0; s < 100; s++) { const c = rgb[inkAt(((k % 10) + (s % 10 + 0.5) / 10) * 0.19, (Math.floor(k / 10) + (Math.floor(s / 10) + 0.5) / 10) / 13)]; for (let i = 0; i < 3; i++) ink[k * 4 + i] += c[i] * c[3] / 100; } device.queue.writeBuffer(inkBuf, 0, ink); }

  // The tiles that can lift, each with its own stretch of seats.
  const crew = []; let used = 0, batches = 0, usual = 1, more = false, recount = false;
  mall.onFlock = (tile, seats, glow) => { if (tile.slot === undefined) { if (used + tile.all > CREW) { tile.flock = false; return; } tile.slot = used; used += tile.all; crew.push(tile); device.queue.writeBuffer(mall.tilesBuf, tile.k * 48 + 36, new Uint32Array([tile.slot])); } tile.glow = glow; device.queue.writeBuffer(seatBuf, tile.slot * 4, seats); more = true; };
  for (const [tile, seats, glow] of mall.early.splice(0)) mall.onFlock(tile, seats, glow);
  function list() { more = false; recount = true; const d = new Uint32Array(1024 * 4); let glow = 0; batches = 0; f.count = 0; for (const t of crew) { f.count += t.n; glow += t.glow; for (let at = 0; at < t.n; at += 2048) d.set([t.first + at, Math.min(2048, t.n - at), t.k, at], batches++ * 4); } usual = f.count / Math.max(1, glow); device.queue.writeBuffer(batchBuf, 0, d); }
  const rebind = () => { const { image, veil, detail, linear, cast } = mall.shared; gCity = mall.cityGroup(batchBuf); gCast = group(lCast, [{ buffer: airBuf }, views[0], views[1], linear, { buffer: inkBuf }, cast.createView()]); }; mall.onSize = rebind; if (mall.shared) rebind();

  // The flag hangs in the sky so that all of it, waves and all, stays inside a box on the screen, given in shares of the picture. The pole side is on the left, and its loose end is a little farther away.
  f.place = (box = [0.5, 0.08, 0.46, 0.38], c = mall.camera) => {
    const a = mall.canvas.width / mall.canvas.height, t = Math.tan(c.fov / 2), fx = Math.cos(c.yaw), fy = Math.sin(c.yaw), rx = fy, ry = -fx, k = Math.cos(f.turn), q = Math.sin(f.turn); let S = 240, right = 0, high = 200;
    for (let i = 0; i < 12; i++) {
      let l = 9, r = -9, u = 9, d = -9; for (const [x, y, z] of REACH) { const far = f.away + S * (x * q - z * k), px = ((right + S * (x * k + z * q)) / far / t / a + (c.sx || 0) + 1) / 2, py = (1 - (high + S * y) / far / t - (c.sy || 0)) / 2; l = Math.min(l, px); r = Math.max(r, px); u = Math.min(u, py); d = Math.max(d, py); }
      right += (box[0] + box[2] / 2 - (l + r) / 2) * 2 * t * a * f.away; high -= (box[1] + box[3] / 2 - (u + d) / 2) * 2 * t * f.away; S *= Math.min(box[2] / (r - l), box[3] / (d - u)) ** 0.8;
    }
    const x = c.x + fx * f.away + rx * right, y = c.y + fy * f.away + ry * right, ax = rx * k + fx * q, ay = ry * k + fy * q, cx = x + ax * S * 0.95, cy = y + ay * S * 0.95; air.set([x, y, c.z + high, S, ax, ay, 0, 0, 0, 0, 1, 0, ay, -ax, 0, 0], 0); mall.glow = [cx - 1200, cy - 1200, 2400, mall.glow[3]]; f.shine(c); f.size = S;
  };
  f.shine = (c = mall.camera) => { const fx = Math.cos(c.yaw), fy = Math.sin(c.yaw), [a, b, up] = f.lamp, l = [fy * a + fx * b, -fx * a + fy * b, up], q = Math.hypot(...l); air.set([l[0] / q, l[1] / q, l[2] / q, f.ambient, f.key, f.through, f.glint, f.own], 16); };
  f.gather = (at, box, c) => { if (f.mode === 1) return; if (f.mode === 0) { f.place(box, c); f.from = at || [2272, 38]; } f.mode = 1; f.since = 0; f.active = true; mall.hideFlock = true; };
  f.release = () => { if (f.mode !== 1) return; f.mode = 2; f.since = 0; };
  f.toggle = (...a) => (f.mode === 1 ? f.release() : f.gather(...a));

  function send(dt, h) { const up = f.rush[0]; air[7] = f.stay; air[11] = up / f.ring[1]; air[15] = f.hidden ? 1 : dt > 0 ? 1 / 8 : 0; const there = hang(); air.set([f.time, h, f.wind, f.weight, dt * f.rush[f.mode === 2 ? 1 : 0], f.since, f.mode, f.time, f.from[0], f.from[1], f.ring[1] / f.ring[0], f.cruise, mall.glow[0], mall.glow[1], mall.glow[2], f.bright, Math.max(1, f.count * (1 - f.stay)), usual, f.pace, f.bright], 24); device.queue.writeBuffer(airBuf, 0, air); if (there) device.queue.writeBuffer(mall.frameBuf, 1232, place); }
  // The cloth is drawn in a picture of its own, just big enough for the part of the sky it flies in. That's cheap enough to look at every pixel four times. Its camera is the city's, without the small shifts.
  let sheet = null; const place = new Float32Array(4); function hang() {
    if (!f.mode || f.hidden || f.mode === 2 && f.since > 6) { sheet && (sheet.on = false); return false; } const V = mall.view, W = mall.canvas.width, H = mall.canvas.height, S = air[3]; let l = W, r = 0, u = H, d = 0;
    for (const [X, Y, Z] of REACH) { const x = air[0] + (air[4] * X + air[12] * Z) * S, y = air[1] + (air[5] * X + air[13] * Z) * S, z = air[2] + Y * S, w = V[3] * x + V[7] * y + V[11] * z + V[15]; if (w < 2) { l = u = 0; r = W; d = H; break; } const px = (0.5 + (V[0] * x + V[4] * y + V[8] * z + V[12]) / w / 2) * W, py = (0.5 - (V[1] * x + V[5] * y + V[9] * z + V[13]) / w / 2) * H; l = Math.min(l, px); r = Math.max(r, px); u = Math.min(u, py); d = Math.max(d, py); }
    l = Math.max(0, Math.floor(l) - 3); u = Math.max(0, Math.floor(u) - 3); r = Math.min(W, Math.ceil(r) + 3); d = Math.min(H, Math.ceil(d) + 3); if (r - l < 8 || d - u < 8) { sheet && (sheet.on = false); return false; }
    if (!sheet || f.mode === 1 && (r - l > sheet.w || d - u > sheet.h)) {
      for (const t of sheet?.all || []) t.destroy(); const w = Math.min(W, Math.ceil((r - l) * 1.1)), h = Math.min(H, Math.ceil((d - u) * 1.1)), make = (format, sampleCount, usage) => device.createTexture({ size: [w, h], format, sampleCount, usage: T.RENDER_ATTACHMENT | usage }), all = [make('rgba16float', 1, T.TEXTURE_BINDING), make('rgba16float', 4, 0), make('depth24plus', 4, 0)], [view, many, depth] = all.map((t) => t.createView());
      sheet = { w, h, all, view, many, depth, on: true }; mall.wear(view); gSheet ||= group(lSheet, [{ buffer: airBuf }, { buffer: mall.frameBuf }, views[0], views[1], mall.shared.linear]);
    }
    const s = Math.min(1, sheet.w / (r - l), sheet.h / (d - u)), kx = s * W / sheet.w, ky = s * H / sheet.h, bx = kx - 2 * s * l / sheet.w - 1, by = 1 - ky + 2 * s * u / sheet.h; for (let c = 0; c < 16; c += 4) { air[44 + c] = kx * V[c] + bx * V[c + 3]; air[45 + c] = ky * V[c + 1] + by * V[c + 3]; air[46 + c] = V[c + 2]; air[47 + c] = V[c + 3]; } place.set([l, u, s, 1]); return sheet.on = true;
  }
  // The steps of one frame share one clock reading. The wind moves far too slowly for that to show.
  function cloth(e, steps, h) {
    for (let s = 0; s < steps; s++) { e.copyBufferToBuffer(x, 0, was, 0, n * 16); const p = e.beginComputePass({ timestampWrites: s < STEPS ? clock.pass('cloth') : undefined }); p.setBindGroup(0, gCloth); p.setPipeline(pPush); p.dispatchWorkgroups(Math.ceil(n / 64)); p.setPipeline(pHold); for (let k = 0; k < SWEEPS; k++) for (let c = 0; c < 5; c++) p.dispatchWorkgroups(5, Math.ceil(NY / 16), 1 + (c * 2 + k) % 5); p.setPipeline(pSettle); p.dispatchWorkgroups(Math.ceil(n / 64)); p.end(); }
    f.time += h * steps;
  }
  const bare = (e) => { e.clearBuffer(landedBuf, 0, n * 4); e.clearBuffer(coverBuf); }; // no cloth anywhere
  // Everything that has to happen before the city is drawn. The first wind blows a little at a time while nobody is looking, so calling the flag never costs a frame.
  mall.before = (e, dt) => {
    if (more) list();
    const goal = f.mode === 1 ? f.dim : 1, lit = f.mode === 1 ? Math.min(1, Math.max(0, (f.since - 1.5) / 4)) : f.mode === 2 ? Math.max(0, 1 - f.since / 2.5) : 0; mall.light += (goal - mall.light) * (1 - Math.exp(-dt * (f.mode === 1 ? 0.8 : 0.5))); if (Math.abs(goal - mall.light) < 0.002) mall.light = goal; mall.glow[3] = f.cast * lit * lit * (3 - 2 * lit); if (f.hidden) { mall.light = 1; mall.glow[3] = 0; }
    if (!f.mode && !f.warm && !f.tiny) return; f.since += dt * f.rush[f.mode === 2 ? 1 : 0]; if (f.mode === 2 && f.since > HOME) { f.mode = 0; f.active = false; mall.hideFlock = false; mall.glow[3] = 0; bare(e); return; }
    const extra = Math.min(f.warm, 4), steps = dt > 0 ? STEPS + extra : 0, h = extra ? 1 / 120 : dt * f.pace / STEPS; f.warm -= extra * (steps > 0); send(dt, h); if (steps) cloth(e, steps, h); if (!f.mode && !f.tiny) return;
    if (recount && batches) { recount = false; e.clearBuffer(landedBuf, n * 4, n * 4); const p = e.beginComputePass(); p.setPipeline(pCount); p.setBindGroup(0, gCity); p.setBindGroup(1, gAir); p.dispatchWorkgroups(batches); p.end(); }
    const p = e.beginComputePass({ timestampWrites: clock.pass('cloth') }); p.setPipeline(pShow); p.setBindGroup(0, gCloth); p.setBindGroup(1, gShow); p.dispatchWorkgroups(Math.ceil(NX / 8), Math.ceil(NY / 8)); if (f.mode) { p.setPipeline(pCast); p.setBindGroup(0, gCast); p.dispatchWorkgroups(6, 6); } p.end(); f.tiny?.(e);
  };
  // Only the cloth and the small flag, for when the big picture stands still.
  f.tick = (dt) => { if (!f.tiny) return; const e = device.createCommandEncoder(); mall.before(e, dt); clock.finish(e); device.queue.submit([e.finish()]); clock.read(); };
  const others = mall.extra; mall.extra = (e) => { others?.(e); if (!f.mode || !batches || f.hidden) return; const p = e.beginComputePass({ timestampWrites: clock.pass('flight') }); p.setPipeline(pFly); p.setBindGroup(0, gCity); p.setBindGroup(1, gAir); p.dispatchWorkgroups(batches); p.end();
    if (!sheet?.on) return; const r = e.beginRenderPass({ timestampWrites: clock.pass('sheet'), colorAttachments: [{ view: sheet.many, resolveTarget: sheet.view, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'discard' }], depthStencilAttachment: { view: sheet.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } }); r.setPipeline(pSheet); r.setBindGroup(0, gSheet); r.setIndexBuffer(cornerBuf, 'uint16'); r.drawIndexed(corners.length); r.end();
  };
  // Moves time forward without drawing, so an exact moment can be asked for.
  f.skip = (dt) => { const e = device.createCommandEncoder(); mall.before(e, dt); if (f.mode && batches) { const p = e.beginComputePass(); p.setPipeline(pDrift); p.setBindGroup(0, gCity); p.setBindGroup(1, gAir); p.dispatchWorkgroups(batches); p.end(); } device.queue.submit([e.finish()]); };
  f.jump = async (seconds) => { for (let k = 0; k < Math.round(seconds * 60); k++) { f.skip(1 / 60); if (k % 30 === 29) await device.queue.onSubmittedWorkDone(); } };
  f.reset = async () => { f.mode = 0; f.since = 0; f.time = 0; f.active = false; mall.hideFlock = false; mall.light = 1; mall.glow[3] = 0; unfurl(); const e = device.createCommandEncoder(); e.clearBuffer(stateBuf); bare(e); device.queue.submit([e.finish()]); while (f.warm) f.skip(1 / 60); await device.queue.onSubmittedWorkDone(); };
  // ---------- The small flag in the corner ----------
  f.small = async (small) => {
    const N = 48000, rows = Math.round(Math.sqrt(N / 1.9)), cols = Math.floor(N / rows), list = new Uint32Array(rows * cols), format = navigator.gpu.getPreferredCanvasFormat(), ctx = small.getContext('webgpu'); let seed = 7; const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b1 | 0) >>> 8) / 16777216;
    for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const u = (c + 0.1 + 0.8 * rnd()) / cols, v = (r + 0.1 + 0.8 * rnd()) / rows, ink = { white: 0, red: 1, blue: 2 }[inkAt(u * 1.9, v)]; list[k++] = (Math.floor(u * 32767) | (Math.floor(v * 32767) << 15) | (ink << 30)) >>> 0; }
    const l = device.createBindGroupLayout({ entries: [{ buffer: { type: 'uniform' } }, { buffer: { type: 'read-only-storage' } }, { buffer: { type: 'storage' } }, { texture: {} }, { texture: {} }, { sampler: {} }, { buffer: { type: 'uniform' } }].map((e, binding) => ({ binding, visibility: CS, ...e })) }), module = device.createShaderModule({ code: TINY });
    const [pSum, pTiny] = await Promise.all([mall.compute([l], SMALL), device.createRenderPipelineAsync({ layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format }] } })]), seat = buf(list.byteLength, B.STORAGE | B.COPY_DST, 'small seats'), sizeBuf = buf(16, B.UNIFORM | B.COPY_DST, 'small size'); device.queue.writeBuffer(seat, 0, list); ctx.configure({ device, format, alphaMode: 'premultiplied' });
    let w = 0, h = 0, sum, gSum, gTiny; const linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    let wide = small.clientWidth, tall = small.clientHeight; new ResizeObserver(() => { wide = small.clientWidth; tall = small.clientHeight; }).observe(small); // asking for its size in every frame would make the browser lay out the page each time
    f.tiny = (e) => {
      const d = Math.min(3, devicePixelRatio || 1), nw = Math.round(wide * d), nh = Math.round(tall * d); if (!nw || !nh) return;
      if (nw !== w || nh !== h) { w = small.width = nw; h = small.height = nh; sum?.destroy(); sum = buf(w * h * 8, B.STORAGE | B.COPY_DST, 'small sum'); device.queue.writeBuffer(sizeBuf, 0, new Float32Array([w, h, Math.min(h * 0.84, w / 1.97), list.length])); gSum = group(l, [{ buffer: airBuf }, { buffer: seat }, { buffer: sum }, views[0], views[1], linear, { buffer: sizeBuf }]); gTiny = device.createBindGroup({ layout: pTiny.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: sum } }, { binding: 1, resource: { buffer: sizeBuf } }] }); }
      e.clearBuffer(sum); const p = e.beginComputePass(); p.setPipeline(pSum); p.setBindGroup(0, gSum); p.dispatchWorkgroups(Math.ceil(list.length / 128)); p.end(); const r = e.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }] }); r.setPipeline(pTiny); r.setBindGroup(0, gTiny); r.draw(3); r.end();
    };
  };
  // For people who asked for no motion: the flag is simply there, or gone.
  f.snap = async (up, box, c) => { if (up) { f.hidden = true; f.gather(null, box, c); mall.hideFlock = false; for (let k = 0; k < 250 && !mall.crewed(); k++) await new Promise((ok) => setTimeout(ok, 40)); if (f.mode !== 1) { f.hidden = false; return; } await f.jump(0.1); f.since = 1e6; f.skip(1 / 60); f.since = 20; await f.jump(0.5); f.hidden = false; if (f.mode !== 1) return; mall.hideFlock = true; mall.light = f.dim; } else { f.mode = 0; f.active = false; mall.hideFlock = false; mall.light = 1; mall.glow[3] = 0; const e = device.createCommandEncoder(); e.clearBuffer(stateBuf); bare(e); device.queue.submit([e.finish()]); } };
  return f;
}
