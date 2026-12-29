// Lowers quality before frames drop, and raises it again when there's room. It has no idea what you're drawing.
//
//   const quality = createQuality({ steps: [{ scale: 1, count: 100000 }, { scale: .85, count: 80000 }, ...], budget: 10.5, onChange: (step, i) => apply(step) });
//   each frame:  quality.frame(now, gpuMs)      now is the time requestAnimationFrame gives you, gpuMs is the card's time for a recent frame, or null
//
// Steps go from best to lightest. The change should be too small to see, so use many small steps and not three big ones.
// keep is how many of the first steps nobody would notice. The ones after them make the picture softer, so they only come in after 3 seconds below 22 frames a second, and it leaves them again after 3 seconds above 33.
// Once the full picture has run smoothly for 5 seconds, this computer can do it, and being slow later is somebody else's fault. Then the soft steps never come in.
// budget is the most card time a frame may take. The frame is 16.6 ms on this computer and the browser needs some of it, so stay near 10 or 11.
export function createQuality({ steps, start = 0, budget = 10.5, onChange = () => {}, key = null, floor = steps.length - 1, ceiling = 0, keep = steps.length, rest = 0.62, forgive = 0.03 }) {
  let at = Math.min(floor, Math.max(ceiling, start)), last = 0, cost = 0, seen = 0, late = 0, calm = 0, hold = 0, raisedAt = -1e9, pace = 16, slow = 0, proven = 0; const blocked = new Map();
  try { const saved = key && sessionStorage.getItem('quality-' + key); if (saved !== null && saved !== false && steps[saved]) at = Math.min(floor, Math.max(ceiling, Number(saved))); } catch { /* storage is blocked, start from the default */ }
  const move = (to, now) => {
    to = Math.min(floor, Math.max(ceiling, to)); if (to === at) return;
    if (to > at && now - raisedAt < (to < keep ? 4000 : 9000)) blocked.set(at, now + (to < keep ? 20000 : 10000) * 2 ** Math.min(to < keep ? 4 : 3, (blocked.get('n' + at) || 0))), blocked.set('n' + at, (blocked.get('n' + at) || 0) + 1);
    if (to < at) raisedAt = now;
    at = to; cost = 0; seen = 0; late = 0; calm = 0; slow = 0; if (at >= keep) proven = 0; hold = now + 500; try { if (key) sessionStorage.setItem('quality-' + key, at); } catch { /* fine */ } onChange(steps[at], at);
  };
  const api = {
    get step() { return steps[at]; }, get index() { return at; }, get cost() { return cost; },
    frame(now, gpuMs = null) {
      const gap = last ? now - last : 0; last = now; if (gap > 250) { hold = now + 700; late = 0; return; } // the tab was hidden or something else stalled
      if (gpuMs !== null && gpuMs > 0) { cost = seen ? cost + (gpuMs - cost) * (gpuMs > cost ? 0.35 : 0.06) : gpuMs; seen++; }
      if (now < hold) return;
      late = Math.max(0, late + (gap > 24 ? 1 : -forgive)); pace += (gap - pace) * 0.02; slow = pace > 45 ? slow + gap : 0; if (at < keep && pace < 28) proven += gap; const most = slow > 3000 && proven < 5000 ? floor : Math.max(at, keep - 1);
      if (seen > 4 && cost > budget && at < most) return move(Math.min(most, at + (cost > budget * 1.5 ? 2 : 1)), now);
      if (late > 2.5 && at < most && (seen < 5 || cost > budget * 0.6)) return move(at + 1, now); // late frames with a quiet card are somebody else's fault
      calm = at >= keep ? (pace < 30 ? calm + gap : 0) : seen > 4 ? (cost < budget * rest ? calm + gap : 0) : late < 0.5 ? calm + gap * 0.4 : 0;
      if (calm > 3000 && at > ceiling && (blocked.get(at - 1) || 0) < now) move(at - 1, now);
    },
    set(i) { move(i, last); }
  };
  onChange(steps[at], at); return api;
}

// The card's own clock for plain WebGPU. Ask for the 'timestamp-query' feature when you make the device.
//   const clock = createGpuClock(device);   pass { timestampWrites: clock.pass('crowd') } to each pass   clock.finish(encoder) before submit   clock.read() after submit
//   clock.total is the newest whole-frame time in ms, clock.parts has each pass by name.
export function createGpuClock(device, most = 24) {
  if (!device.features.has('timestamp-query')) return { pass: () => undefined, finish() {}, read() {}, total: null, parts: {} };
  const set = device.createQuerySet({ type: 'timestamp', count: most * 2 }), solve = device.createBuffer({ size: most * 16, usage: 0x200 | 0x4 }), free = Array.from({ length: 4 }, () => device.createBuffer({ size: most * 16, usage: 0x1 | 0x8 })); let names = [], waiting = null;
  const clock = {
    total: null, parts: {},
    pass(name) { if (names.length >= most) return undefined; const i = names.push(name) - 1; return { querySet: set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 }; },
    finish(encoder) { const b = names.length && free.pop(); if (b) { encoder.resolveQuerySet(set, 0, names.length * 2, solve, 0); encoder.copyBufferToBuffer(solve, 0, b, 0, names.length * 16); waiting = [b, names]; } names = []; },
    read() { if (!waiting) return; const [b, list] = waiting; waiting = null; b.mapAsync(1).then(() => { const t = new BigUint64Array(b.getMappedRange()); let first = t[0], end = t[0]; const parts = {}; list.forEach((n, i) => { const s = t[i * 2], e = t[i * 2 + 1]; if (s < first) first = s; if (e > end) end = e; parts[n] = (parts[n] || 0) + Number(e - s) / 1e6; }); clock.total = Number(end - first) / 1e6; clock.parts = parts; b.unmap(); free.push(b); }).catch(() => {}); }
  };
  return clock;
}
