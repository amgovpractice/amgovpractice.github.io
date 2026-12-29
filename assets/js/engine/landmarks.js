// The walls and columns of the five landmarks, as a list of surfaces.
// A plane looks down, so the survey has roofs and lawns and hardly any walls. Outlines, floors and roof heights here were read off the survey itself. Column counts and sizes are the published ones:
// Lincoln Memorial and Washington Monument from the National Park Service, the Archives' columns from the National Archives, the dome's height from the Architect of the Capitol. Window rhythms, moldings and the seated Lincoln are simplified by me.
// Meters from the Washington Monument: x is east, y is north, z is height above the sea.
const RAD = Math.PI / 180, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(...a), add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
export const LOOK = { stone: 0, windows: 1, column: 2, dentils: 3, balusters: 4, steps: 5, swags: 6, names: 7, ribs: 8, gable: 9, glow: 10, drum: 11, shaft: 12, tip: 13, skin: 14 };

function make(name, { mid, radius, base, sun, clear, keep = [] }) {
  const pieces = [], tris = []; let seed = name.length * 97;
  const B = {
    name, mid, radius, base, sun: [Math.sin(sun[0] * RAD) * Math.cos(sun[1] * RAD), Math.cos(sun[0] * RAD) * Math.cos(sun[1] * RAD), Math.sin(sun[1] * RAD)], clear, keep, pieces, tris,
    // A flat piece from a corner along two sides. It faces u x v. taper narrows it toward the top, so 0 makes a triangle.
    flat(o, u, v, { look = 'stone', a = 0, b = 0, c = 0, d = 0, lit = 0.6, taper = 1, deep = 0, warm = 0, solid = true, draw = true } = {}) {
      const n = cross(u, v), area = len(n); if (area < 1e-6) return; const face = n.map((k) => k / area);
      if (draw) pieces.push({ data: [...o, 0, ...u, deep, ...v, warm, ...face, LOOK[look], a, b, c, d, lit, taper, 0, seed++], area: area * (1 + taper) / 2, mid: add(add(o, u, 0.5), v, 0.5), face, reach: Math.max(len(u), len(v)) / 2 });
      if (solid) { const p = o, q = add(o, u), r = add(add(o, v), u, 0.5 + taper / 2), s = add(add(o, v), u, 0.5 - taper / 2); tris.push(...p, ...q, ...r); if (taper > 0) tris.push(...p, ...r, ...s); }
    },
    // Walls run so that the outside is on the right.
    wall: ([x0, y0], [x1, y1], z0, z1, o = {}) => { const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l, k = o.out || 0; B.flat([x0 + uy * k - ux * k, y0 - ux * k - uy * k, z0], [x1 - x0 + 2 * ux * k, y1 - y0 + 2 * uy * k, 0], [0, 0, z1 - z0], o); if (k > 0.3) for (const [z, up] of [[z0, false], [z1, true]]) { const a = [x0 - ux * k, y0 - uy * k, z], along = [x1 - x0 + 2 * ux * k, y1 - y0 + 2 * uy * k, 0], out = [uy * k, -ux * k, 0]; up ? B.flat(add(a, out), along, out.map((v) => -v), { lit: o.lit * 0.5, draw: false }) : B.flat(a, along, out, { lit: o.lit * 0.9 }); } },
    ring: ([x0, y0, x1, y1], z0, z1, o) => { B.wall([x0, y0], [x1, y0], z0, z1, o); B.wall([x1, y0], [x1, y1], z0, z1, o); B.wall([x1, y1], [x0, y1], z0, z1, o); B.wall([x0, y1], [x0, y0], z0, z1, o); },
    top: ([x0, y0, x1, y1], z, o = {}) => B.flat([x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], { draw: false, ...o }),
    under: ([x0, y0, x1, y1], z, o = {}) => B.flat([x0, y0, z], [0, y1 - y0, 0], [x1 - x0, 0, 0], o),
    box: ([x0, y0, x1, y1], z0, z1, o) => { B.ring([x0, y0, x1, y1], z0, z1, o); B.top([x0, y0, x1, y1], z1, { ...o, draw: true }); },
    // Something round: a column, or one ring of a dome. face is the way its light comes from, in degrees from east.
    round(x, y, z0, h, r0, r1, { look = 'column', a = 0, b = 0, c = 0, d = 0, lit = 0.7, shape = 0, face = null, warm = 0, sides = 10, from = 0, to = 360, solid = true, inset = 0.97, deep = 0 } = {}) {
      const mean = (r0 + r1) / 2; pieces.push({ data: [x, y, z0, 1, r0, r1, h, shape, from * RAD, to * RAD, warm, face === null ? 99 : face * RAD, 0, 0, deep, LOOK[look], a, b, c, d, lit, 1, 0, seed++], area: (to - from) * RAD * mean * Math.hypot(h, r1 - r0), mid: [x, y, z0 + h / 2], face: null, reach: Math.max(h / 2, r0) });
      if (solid) for (let k = 0; k < sides; k++) { const p = (from + (to - from) * k / sides) * RAD, q = (from + (to - from) * (k + 1) / sides) * RAD, at = (w, r, z) => [x + Math.cos(w) * r * inset, y + Math.sin(w) * r * inset, z], A = at(p, r0, z0), C = at(q, r0, z0), D = at(q, r1, z0 + h), E = at(p, r1, z0 + h); tris.push(...A, ...C, ...D, ...A, ...D, ...E); }
    },
    column: (x, y, z, h, r0, r1, face, o = {}) => B.round(x, y, z, h, r0, r1, { a: 20, shape: 1, face, ...o }),
    row: ([x0, y0], [x1, y1], n, z, h, r0, r1, o = {}) => { const face = Math.atan2(-(x1 - x0), y1 - y0) / RAD; for (let k = 0; k < n; k++) B.column(x0 + (x1 - x0) * (n > 1 ? k / (n - 1) : 0), y0 + (y1 - y0) * (n > 1 ? k / (n - 1) : 0), z, h, r0, r1, face, o); },
    // The same stack of layers along a wall: [bottom, top, options].
    front: (p, q, layers) => { for (const [z0, z1, o] of layers) B.wall(p, q, z0, z1, o); },
    // Stairs rising from one edge to another, with n steps, and a low wall down each side if cheek says how wide it is.
    stairs([x0, y0], [x1, y1], [ox, oy], z0, z1, n, { lit = 0.62, cheek = 0, high = 0.9 } = {}) {
      const l = Math.hypot(x1 - x0, y1 - y0), along = [(x1 - x0) / l, (y1 - y0) / l], run = Math.hypot(ox, oy), rise = Math.hypot(run, z1 - z0); B.flat([x0, y0, z0], [x1 - x0, y1 - y0, 0], [ox, oy, z1 - z0], { look: 'steps', a: rise / n, lit });
      if (cheek) for (const [x, y, s] of [[x0, y0, -1], [x1, y1, 1]]) { const p = [x, y], q = [x + along[0] * cheek * s, y + along[1] * cheek * s], xs = [p[0], q[0], p[0] + ox, q[0] + ox], ys = [p[1], q[1], p[1] + oy, q[1] + oy]; B.box([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], z0 - 0.4, (z0 + z1) / 2 + high, { lit: lit * 1.05, a: 0.8 }); }
    },
    // A triangle over a porch, with its two sloping edges.
    gable: ([x0, y0], [x1, y1], z, h, o = {}) => { B.flat([x0, y0, z], [x1 - x0, y1 - y0, 0], [0, 0, h], { look: 'gable', a: 1.1, lit: 0.86, ...o, taper: 0 }); }
  };
  return B;
}

// ---------- Lincoln Memorial ----------
function lincoln() {
  const X = -1295.35, Y = -21.1, box = (hx, hy) => [X - hx, Y - hy, X + hx, Y + hy], B = make('lincoln', { mid: [X, Y, 25], radius: 54, base: 10, sun: [128, 36], clear: [box(32, 42)], keep: [[X - 10.5, Y + 12, X + 10.5, Y + 21.5], [X - 10.5, Y - 21.5, X + 10.5, Y - 12]] });
  const wall = { a: 0.7, lit: 0.55 }, [x0, y0, x1, y1] = box(28.5, 39.15); B.wall([x1, y0], [x1, Y - 20], 9.8, 14.5, wall); B.wall([x1, Y + 20], [x1, y1], 9.8, 14.5, wall); B.wall([x1, y1], [x0, y1], 9.8, 14.5, wall); B.wall([x0, y1], [x0, y0], 9.8, 14.5, wall); B.wall([x0, y0], [x1, y0], 9.8, 14.5, wall);
  [[20.1, 30.76, 14.8, 15.75], [19.55, 30.2, 15.75, 16.65], [19, 29.65, 16.65, 17.55]].forEach(([a, b, lo, hi]) => { B.ring(box(a, b), lo, hi, { lit: 0.68 }); B.top(box(a, b), hi); });
  B.stairs([X + 36.4, Y - 20], [X + 36.4, Y + 20], [-7.9, 0], 10.4, 14.5, 27, { cheek: 2, high: 1 }); B.stairs([X + 24.6, Y - 10], [X + 24.6, Y + 10], [-4.5, 0], 14.6, 17.4, 18, { lit: 0.82 }); B.top([X + 20, Y - 39, X + 28.5, Y + 39], 14.45, { draw: true, lit: 0.61 });
  // 36 columns, twelve across the front and eight down the side, counting the corners twice.
  const z = 17.55, h = 13.41, px = 16.92, py = 27.57, doric = { shape: 1, lit: 0.95 };
  B.row([X + px, Y - py], [X + px, Y + py], 12, z, h, 1.13, 0.9, doric); B.row([X - px, Y + py], [X - px, Y - py], 12, z, h, 1.13, 0.9, doric); B.row([X - px + 4.834, Y - py], [X + px - 4.834, Y - py], 6, z, h, 1.13, 0.9, doric); B.row([X + px - 4.834, Y + py], [X - px + 4.834, Y + py], 6, z, h, 1.13, 0.9, doric);
  B.column(X + 13, Y - 2.5, z, 12.1, 1.05, 0.85, 0, { lit: 0.94 }); B.column(X + 13, Y + 2.5, z, 12.1, 1.05, 0.85, 0, { lit: 0.94 });
  // The walls inside the columns, and the room with the statue, lit from within.
  const inner = { a: 1.1, lit: 0.76, deep: 0.5, warm: 0.8 }, [cx0, cy0, cx1, cy1] = box(13.7, 24.4); B.wall([cx1, cy0], [cx1, Y - 7.6], z, 31, inner); B.wall([cx1, Y + 7.6], [cx1, cy1], z, 31, inner); B.wall([cx1, Y - 7.6], [cx1, Y + 7.6], 29.65, 31, inner); B.wall([cx1, cy1], [cx0, cy1], z, 31, inner); B.wall([cx0, cy1], [cx0, cy0], z, 31, inner); B.wall([cx0, cy0], [cx1, cy0], z, 31, inner);
  const room = { look: 'glow', warm: 1, deep: 0.8 }; B.wall([X - 9.5, Y - 9], [X - 9.5, Y + 9], z, 29.65, { ...room, lit: 0.75 }); B.wall([X - 9.5, Y + 9], [cx1, Y + 9], z, 29.65, { ...room, lit: 0.79 }); B.wall([cx1, Y - 9], [X - 9.5, Y - 9], z, 29.65, { ...room, lit: 0.79 }); B.top([X - 9.5, Y - 9, cx1, Y + 9], z + 0.05, { ...room, lit: 0.57, draw: true }); B.under([X - 9.5, Y - 9, cx1, Y + 9], 29.65, { ...room, lit: 0.52 });
  // Lincoln in his chair, 5.8 m tall on a base 3 m high, looking east.
  const s = z + 3.05, S = X - 5.6, man = { look: 'skin', lit: 0.86, warm: 0 }; B.box([S - 2.9, Y - 2.6, S + 2.6, Y + 2.6], z, s, { look: 'skin', lit: 0.76, warm: 0.6 }); B.box([S - 2.4, Y - 2, S - 1.3, Y + 2], s, s + 4.1, man); for (const k of [-1, 1]) { B.box([S - 1.4, Y + k * 1.62 - 0.42, S + 1.5, Y + k * 1.62 + 0.42], s, s + 2.35, man); B.round(S + 1.55, Y + k * 0.72, s, 2.3, 0.5, 0.58, { ...man, sides: 8 }); B.box([S - 0.6, Y + k * 0.72 - 0.55, S + 1.75, Y + k * 0.72 + 0.55], s + 1.9, s + 2.75, man); }
  B.round(S - 0.55, Y, s + 2.3, 1.7, 1.02, 1.18, { ...man, sides: 10 }); B.round(S - 0.55, Y, s + 4, 0.55, 1.18, 0.5, { ...man, sides: 10 }); B.round(S - 0.3, Y, s + 4.5, 0.65, 0.42, 0.58, { ...man, sides: 8 }); B.round(S - 0.35, Y, s + 5.15, 0.62, 0.58, 0.2, { ...man, sides: 8 });
  // Beam, the band with the states' names, and the cornice. Then the attic with its garlands.
  B.ring(box(17.95, 28.6), 30.96, 32.35, { lit: 0.9, a: 5 }); B.ring(box(17.9, 28.55), 32.35, 33.5, { look: 'names', a: 2.5, lit: 0.85 }); for (const [p, q, r, t] of [[17.95, 28.6, 19.35, 30], [13.7, 24.4, 17.95, 28.6]]) { const low = p > 15, o = low ? { lit: 0.94 } : { lit: 0.61, warm: 0.6, deep: 0.6 }, at = low ? 33.5 : 30.96; B.under([X + p, Y - t, X + r, Y + t], at, o); B.under([X - r, Y - t, X - p, Y + t], at, o); B.under([X - p, Y + q, X + p, Y + t], at, o); B.under([X - p, Y - t, X + p, Y - q], at, o); }
  B.ring(box(19.35, 30), 33.5, 34.35, { look: 'dentils', a: 1.25, lit: 0.95 }); B.ring(box(19.2, 29.85), 34.35, 35.25, { look: 'balusters', a: 2.5, b: 0.42, lit: 0.9, solid: false }); B.top(box(19.3, 29.95), 34.35); B.ring(box(13.7, 24.4), 34.35, 40.5, { look: 'swags', a: 4.06, lit: 0.89 }); B.ring(box(14.1, 24.8), 40.5, 41.55, { look: 'dentils', a: 1, lit: 0.95 }); B.top(box(14.1, 24.8), 41.5);
  return B;
}

// ---------- Washington Monument ----------
function monument() {
  const white = { warm: -1 }, B = make('monument', { mid: [0, 0, 96], radius: 88, base: 12, sun: [205, 35], clear: [[-13, -13, 13, 13]] }), z = 11.9, lo = 8.4, hi = 5.25, h = 152.4;
  for (const [ux, uy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const nx = uy, ny = -ux; B.flat([nx * lo - ux * lo, ny * lo - uy * lo, z], [ux * lo * 2, uy * lo * 2, 0], [-nx * (lo - hi), -ny * (lo - hi), h], { look: 'shaft', a: 0.61, b: 46.3, taper: hi / lo, lit: 0.95, ...white }); B.flat([nx * hi - ux * hi, ny * hi - uy * hi, z + h], [ux * hi * 2, uy * hi * 2, 0], [-nx * hi, -ny * hi, 16.8], { look: 'tip', a: 0.61, taper: 0, lit: 0.98, ...white }); }
  return B;
}

// ---------- National Archives ----------
function archives() {
  const B = make('archives', { mid: [1066.5, 372, 26], radius: 78, base: 2.4, sun: [222, 40], clear: [[1007, 326, 1126, 419]], keep: [[1031, 357, 1103, 391]] });
  const z = 8.4, h = 16.15, beam = z + h, X = [1010.4, 1015.6, 1026.4, 1048, 1086, 1107, 1117.6, 1123], S = [329.6, 337, 343.2, 354], N = [416.6, 412.6, 406.4, 396.4];
  const upper = [[beam, beam + 1.6, { a: 5, lit: 0.84 }], [beam + 1.6, beam + 2.8, { look: 'names', a: 4.9, lit: 0.81 }], [beam + 2.8, beam + 4, { look: 'dentils', a: 1.1, lit: 0.94, out: 0.9 }], [beam + 4, beam + 4.7, { lit: 0.75 }]], foot = [2.2, z, { look: 'windows', a: 4.9, b: 1.5, c: 0.42, d: 0.82, lit: 0.6 }];
  // Porches with columns step back toward the corners. Each stretch is a beam on columns with a wall 3 m behind it.
  const porch = (p, q, n) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, back = (a, k) => [a[0] - uy * k, a[1] + ux * k], e = l / n / 2; B.front(p, q, [foot, ...upper]); const m = (a, k) => back([a[0] + ux * k, a[1] + uy * k], 1.15); B.row(m(p, e), m(q, -e), n, z, h, 0.87, 0.74, { shape: 2, lit: 0.95, a: 24 }); B.wall(back(p, 3.6), back(q, 3.6), z, beam, { look: 'windows', a: 4.9, b: 2, c: 0.12, d: 0.72, lit: 0.61, deep: 0.5 }); const lip = [p, q].map((a) => back(a, 3.6)); B.flat([lip[0][0], lip[0][1], beam], [lip[1][0] - lip[0][0], lip[1][1] - lip[0][1], 0], [uy * 3.6, -ux * 3.6, 0], { lit: 0.6, deep: 0.5 }); };
  const pier = (p, q) => B.front(p, q, [foot, [z, beam, { look: 'windows', a: 5.2, b: 1.6, c: 0.2, d: 0.62, lit: 0.76 }], ...upper]);
  for (const [Y, dir] of [[S, 1], [N, -1]]) { const go = (x0, x1, y, f, n) => (dir > 0 ? f([x0, y], [x1, y], n) : f([x1, y], [x0, y], n)), side = (x, y0, y1, f, n) => (dir > 0 ? f([x, y0], [x, y1], n) : f([x, y0], [x, y1], n)); go(X[2], X[3], Y[1], porch, 4); go(X[4], X[5], Y[1], porch, 4); go(X[1], X[2], Y[2], pier); go(X[5], X[6], Y[2], pier); if (dir > 0) { side(X[2], Y[2], Y[1], pier); side(X[5], Y[1], Y[2], pier); side(X[1], Y[3], Y[2], pier); side(X[6], Y[2], Y[3], pier); go(X[0], X[1], Y[3], pier); go(X[6], X[7], Y[3], pier); } else { side(X[2], Y[1], Y[2], pier); side(X[5], Y[2], Y[1], pier); side(X[1], Y[2], Y[3], pier); side(X[6], Y[3], Y[2], pier); go(X[0], X[1], Y[3], pier); go(X[6], X[7], Y[3], pier); } }
  porch([X[0], N[3]], [X[0], S[3]], 8); porch([X[7], S[3]], [X[7], N[3]], 8); B.top([X[1], S[2], X[6], N[2]], beam + 4.6); B.top([X[0], S[3], X[7], N[3]], beam + 4.6); B.top([X[2], S[1], X[5], N[1]], beam + 4.6);
  B.stairs([X[3], 311.4], [X[4], 311.4], [0, 16.6], 2.5, z, 39, { cheek: 3.2, high: 0.4 }); B.box([X[3] - 3.2, 328, X[4] + 3.2, S[0] + 0.4], 2.2, z, { lit: 0.68, a: 0.9 }); B.front([X[4], N[0]], [X[3], N[0]], [foot]);
  // The two big porches: eight columns under a triangle.
  for (const [y, wy, k] of [[S[0], S[1] + 1.4, 1], [N[0], N[1] - 1.4, -1]]) { const L = X[3], R = X[4], a = k > 0 ? [L, y] : [R, y], b = k > 0 ? [R, y] : [L, y], row = (yy, n) => B.row([k > 0 ? L + 1.9 : R - 1.9, yy], [k > 0 ? R - 1.9 : L + 1.9, yy], n, z, h, 0.87, 0.74, { shape: 2, lit: 0.95, a: 24 }); row(y + k * 1.7, 8); B.column(L + 1.9, y + k * 6.2, z, h, 0.87, 0.74, 180, { shape: 2, a: 24 }); B.column(R - 1.9, y + k * 6.2, z, h, 0.87, 0.74, 0, { shape: 2, a: 24 }); B.front(a, b, upper.slice(0, 3)); B.gable([a[0] - k * 0.9, y - k * 0.9], [b[0] + k * 0.9, y - k * 0.9], beam + 4, 5.9);
    for (const x of [L, R]) { const W = x === L, p = W ? [x, k > 0 ? wy : y] : [x, k > 0 ? y : wy], q = W ? [x, k > 0 ? y : wy] : [x, k > 0 ? wy : y]; B.front(p, q, upper); } const w0 = k > 0 ? [L, wy] : [R, wy], w1 = k > 0 ? [R, wy] : [L, wy]; B.wall(w0, w1, z, beam, { lit: 0.68, deep: 0.5, a: 1.2 }); const M = (L + R) / 2; B.wall([M - k * 3.1, wy - k * 0.1], [M + k * 3.1, wy - k * 0.1], z, z + 11.8, { look: 'glow', lit: 0.2, deep: 1 }); B.under([L, Math.min(y, wy), R, Math.max(y, wy)], beam, { lit: 0.64, deep: 0.5 }); B.top([L, Math.min(y, wy), R, Math.max(y, wy)], z); B.top([L, Math.min(y, wy), R, Math.max(y, wy)], beam + 4); }
  // The windowless block on top, where the records are.
  const block = [1022.8, 348.6, 1111.2, 400.6], cap = [1027.4, 353, 1107, 395.2]; B.ring(block, 29, 43, { a: 2.4, lit: 0.68 }); B.ring(block, 43, 44.5, { look: 'dentils', a: 1.4, lit: 0.84, out: 0.7 }); B.top(block, 44.4); B.ring(cap, 44.4, 50.6, { a: 2, lit: 0.63 }); B.top(cap, 50.6);
  return B;
}

// ---------- Supreme Court ----------
function court() {
  const B = make('court', { mid: [2674, 128, 42], radius: 82, base: 28.5, sun: [236, 38], clear: [[2611, 108, 2739, 148], [2626, 76.6, 2724, 178]], keep: [[2629, 116, 2731, 140], [2633, 84, 2717, 107], [2633, 149, 2717, 171]] }), x0 = 2615.6, x1 = 2735.4, y0 = 111.6, y1 = 144.4, z = 34.4, h = 14.1, beam = z + h, my = 128;
  // The temple in the middle. Sixteen columns hold up the west porch, two rows of eight.
  const top = [[beam, beam + 1.3, { look: 'names', a: 14, lit: 0.94 }], [beam + 1.3, beam + 2.5, { lit: 0.9, a: 4 }], [beam + 2.5, beam + 3.7, { look: 'dentils', a: 0.95, lit: 0.92, out: 0.8 }]];
  const west = [[x0, y1], [x0, y0]], east = [[x1, y0], [x1, y1]]; for (const [p, q] of [west, east]) { B.front(p, q, top); const k = Math.sign(q[1] - p[1]); B.gable([p[0] + k * 0.8, p[1] - k * 0.8], [q[0] + k * 0.8, q[1] + k * 0.8], beam + 3.7, 5.1); }
  for (const x of [x0 + 1.5, x0 + 5.7]) B.row([x, y1 - 2.2], [x, y0 + 2.2], 8, z, h, 0.74, 0.63, { shape: 2, a: 24, lit: x < x0 + 3 ? 1 : 0.8 }); B.row([x1 - 1.4, y0 + 2.2], [x1 - 1.4, y1 - 2.2], 6, z, h, 0.74, 0.63, { shape: 2, a: 24 });
  B.wall([x0 + 10.4, y1 - 0.6], [x0 + 10.4, y0 + 0.6], z, beam, { lit: 0.76, deep: 0.5, warm: 0.4, a: 1.2 }); B.wall([x0 + 10.3, my + 2.6], [x0 + 10.3, my - 2.6], z, z + 8.2, { look: 'glow', lit: 0.6, warm: 1, deep: 1 }); B.under([x0, y0, x0 + 10.4, y1], beam, { lit: 0.75, warm: 0.5, deep: 0.5 }); B.top([x0, y0, x0 + 10.4, y1], z); B.wall([x0, y0 - 1.2], [x0 + 14, y0 - 1.2], 28.5, z, { a: 0.8, lit: 0.64 }); B.wall([x0 + 14, y1 + 1.2], [x0, y1 + 1.2], 28.5, z, { a: 0.8, lit: 0.64 }); B.stairs([2601.6, y1 - 1.4], [2601.6, y0 + 1.4], [13.2, 0], 28.6, z, 38, { cheek: 3.4, high: 0.2, lit: 0.84 }); B.wall([x0 - 0.8, y1], [x0 - 0.8, y0], 33.6, z, { lit: 0.82 }); B.front([x0, y0], [x0 + 10.4, y0], top); B.front([x0 + 10.4, y1], [x0, y1], top); B.wall([x0 + 7.6, y0], [x0 + 10.4, y0], z, beam, { lit: 0.75, a: 1.2 }); B.wall([x0 + 10.4, y1], [x0 + 7.6, y1], z, beam, { lit: 0.75, a: 1.2 });
  for (const [cy, s] of [[y0 - 0.4, -1], [y1 + 0.4, 1]]) { const m = { look: 'skin', lit: 0.92 }; B.box([2604.6, cy - 1.1, 2607.6, cy + 1.1], 31.6, 33.2, m); B.round(2606.4, cy, 33.2, 2.2, 0.95, 0.75, { ...m, sides: 8 }); B.round(2606.4, cy, 35.4, 0.8, 0.42, 0.34, { ...m, sides: 8 }); }
  const long = [[z - 5.9, z, { a: 0.8, lit: 0.6 }], [z, beam, { look: 'windows', a: 4.6, b: 1.7, c: 0.14, d: 0.62, lit: 0.71 }], ...top]; B.front([x0 + 10.4, y0], [x1, y0], long); B.front([x1, y1], [x0 + 10.4, y1], long); B.wall([x1, y0], [x1, y1], 28.5, beam, { look: 'windows', a: 4.6, b: 1.7, c: 0.3, d: 0.7, lit: 0.68 }); for (const k of [-1, 1]) B.flat(k < 0 ? [x0 - 0.6, y0 - 0.8, 52.1] : [x1 + 0.6, y1 + 0.8, 52.1], [k < 0 ? x1 - x0 + 1.2 : x0 - x1 - 1.2, 0, 0], [0, -k * 17.2, 5], { draw: false });
  // The two wings.
  const wing = [[28.5, 33.4, { look: 'windows', a: 4.4, b: 1.3, c: 0.3, d: 0.78, lit: 0.57 }], [33.4, 39.4, { look: 'windows', a: 4.4, b: 1.6, c: 0.12, d: 0.8, lit: 0.68 }], [39.4, 42, { look: 'windows', a: 4.4, b: 1.4, c: 0.2, d: 0.78, lit: 0.65 }], [42, 43.4, { look: 'dentils', a: 0.9, lit: 0.84, out: 0.6 }], [43.4, 44.6, { look: 'balusters', a: 0.6, b: 0.6, lit: 0.71, solid: false }]], wx0 = 2629, wx1 = 2721;
  B.front([wx0, y0], [wx0, 79.6], wing); B.front([wx0, 79.6], [wx1, 79.6], wing); B.front([wx1, 79.6], [wx1, y0], wing); B.front([wx1, y1], [wx1, 175], wing); B.front([wx1, 175], [wx0, 175], wing); B.front([wx0, 175], [wx0, y1], wing); B.top([wx0, 79.6, wx1, y0], 43.4); B.top([wx0, y1, wx1, 175], 43.4);
  return B;
}

// ---------- The Capitol ----------
function capitol() {
  const X = 2270.5, Y = 38.46, B = make('capitol', { mid: [2271, 39.5, 55], radius: 128, base: 26, sun: [228, 38], clear: [[2228, 103, 2318, 157], [2260, 89, 2297, 108], [2249, 62, 2304, 94], [2224, 10, 2311, 68], [2249, -17, 2304, 15], [2260, -31, 2297, -12], [2228, -79, 2318, -27]], keep: [[2240, 112, 2303, 145], [2256, 69, 2297, 89], [2232, 17, 2248, 60], [2292, 17, 2300, 60], [2256, -10, 2297, 9], [2240, -66, 2303, -34]] });
  const f = 31.4, c = 42.3, cap = [[c, c + 2.4, { look: 'dentils', a: 0.85, lit: 0.92, out: 0.55 }], [c + 2.4, c + 3.9, { look: 'balusters', a: 0.55, b: 0.6, lit: 0.76, solid: false }]], ground = [25.6, f, { look: 'windows', a: 4.3, b: 1.5, c: 0.34, d: 0.78, lit: 0.61 }], main = [[f, 38.4, { look: 'windows', a: 4.3, b: 1.7, c: 0.1, d: 0.78, lit: 0.79 }], [38.4, c, { look: 'windows', a: 4.3, b: 1.5, c: 0.16, d: 0.6, lit: 0.76 }]], plain = [ground, ...main, ...cap];
  // A porch of columns, standing in front of the wall by d.
  const porch = (p, q, n, d, tri = 0) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, out = (a, k, e = 0) => [a[0] + uy * k + ux * e, a[1] - ux * k + uy * e], P = out(p, d), Q = out(q, d); B.row(out(p, d - 0.7, 0.9), out(q, d - 0.7, -0.9), n, f, c - f, 0.52, 0.44, { shape: 2, a: 24, lit: 0.95 }); B.wall(P, Q, 25.6, f, { look: 'windows', a: 4.3, b: 1.9, c: 0.1, d: 0.72, lit: 0.68 }); B.wall(p, P, 25.6, f, { lit: 0.6, a: 0.8 }); B.wall(Q, q, 25.6, f, { lit: 0.6, a: 0.8 }); for (const [a, b] of [[P, Q], [p, P], [Q, q]]) B.front(a, b, tri && a === P ? cap.slice(0, 1) : cap); const box = [Math.min(p[0], q[0], P[0], Q[0]), Math.min(p[1], q[1], P[1], Q[1]), Math.max(p[0], q[0], P[0], Q[0]), Math.max(p[1], q[1], P[1], Q[1])]; B.under(box, c, { lit: 0.75, deep: 0.4 }); B.top(box, f); B.top(box, c + 2.4); if (tri) B.gable(out(P, 0.5, -0.5), out(Q, 0.5, 0.5), c + 2.4, tri); };
  const run = (pts) => { for (let k = 0; k + 1 < pts.length; k++) B.front(pts[k], pts[k + 1], plain); };
  // Around the whole building with the outside on the right: up the east side, down the west.
  const S = [2235.8, -69.6, 2307.5, -30], N = [2235.8, 107.4, 2307.5, 148.6];
  run([[S[0], S[1]], [S[2], S[1]], [S[2], S[3]], [2294, S[3]], [2294, -14], [2300.6, -14], [2300.6, 13], [2304.5, 13], [2304.5, 65.5], [2300.6, 65.5], [2300.6, 92.5], [2294, 92.5], [2294, N[1]], [N[2], N[1]], [N[2], N[3]], [N[0], N[3]], [N[0], N[1]], [2263.4, N[1]], [2263.4, 92.5], [2252, 92.5], [2252, 65.5], [2231.5, 65.5], [2231.5, 13], [2252, 13], [2252, -14], [2263.4, -14], [2263.4, S[3]], [S[0], S[3]], [S[0], S[1]]]);
  porch([S[2], -62.5], [S[2], -37.5], 10, 6.6, 4.6); porch([2304.5, 28], [2304.5, 50.5], 8, 3.6, 4.6); porch([N[2], 115.5], [N[2], 141], 10, 6.6, 4.6); porch([S[0], -35.5], [S[0], -64.5], 10, 4.2); porch([N[0], 142.5], [N[0], 113.5], 10, 4.2); porch([2231.5, 60], [2231.5, 18.5], 14, 3.5); porch([2290.4, N[3]], [2250.5, N[3]], 14, 3.8); porch([2250.5, S[1]], [2290.4, S[1]], 14, 3.8);
  for (const r of [S, N, [2263.4, -30, 2294, -14], [2263.4, 92.5, 2294, 107.4], [2252, -14, 2300.6, 13], [2252, 65.5, 2300.6, 92.5], [2231.5, 13, 2304.5, 65.5]]) B.top(r, c + 3);
  // Stairs up to the three east porches, and the terrace that carries the west side above the lawn.
  B.stairs([2323, 28], [2323, 50.5], [-14.8, 0], 27.2, f, 26, { cheek: 1.6 }); B.stairs([2327, -62.5], [2327, -37.5], [-12.8, 0], 27.2, f, 26, { cheek: 1.6 }); B.stairs([2327, 115.5], [2327, 141], [-12.8, 0], 27.2, f, 26, { cheek: 1.6 });
  const low = (z0) => [[z0, 24.4, { look: 'windows', a: 5.2, b: 1.9, c: 0.3, d: 0.74, lit: 0.68 }], [24.4, 25.2, { look: 'dentils', a: 1.3, lit: 0.76, out: 0.35 }], [25.2, 26.4, { look: 'balusters', a: 0.6, b: 0.6, lit: 0.75, solid: false }]], edge = [[2282, 167], [2217, 167], [2217, 72], [2197, 72], [2197, 5], [2217, 5], [2217, -91], [2282, -91]], foot = [20.5, 18.5, 17, 14, 17, 18.5, 20]; for (let k = 0; k + 1 < edge.length; k++) B.front(edge[k], edge[k + 1], low(foot[k]));
  B.top([2217, -91, 2236, 167], 25.2); B.top([2197, 5, 2232, 72], 25.2); for (const [a, b] of [[60, 71], [6, 17]]) B.stairs([2184, b], [2184, a], [13, 0], 13.6, 24.6, 48, { cheek: 1.2, lit: 0.75 });
  // The dome, from its measured outline: skirt, a ring of 36 columns, two more drums, the shell with its 36 ribs, the lantern with 12 columns, and the statue.
  const ring = (z0, r0, z1, r1, o = {}) => B.round(X, Y, z0, z1 - z0, r0, r1, { look: 'skin', lit: 0.95, sides: 48, inset: 0.985, warm: -1, ...o }), lid = (z, r0, r1, o = {}) => B.round(X, Y, z, 0.02, r0, r1, { look: 'skin', lit: 0.75, sides: 48, inset: 1, warm: -1, ...o });
  ring(48, 24.4, 52.6, 24.2, { lit: 0.82, sides: 8 }); lid(52.6, 24.2, 22.2); ring(52.6, 22.2, 55.4, 19.2, { look: 'ribs', a: 36, lit: 0.94 }); ring(55.4, 19.2, 56.4, 18.8); lid(56.4, 18.8, 15.4); ring(56.4, 15.6, 64.7, 15.6, { look: 'drum', a: 36, b: 0.34, c: 0.12, d: 0.82, lit: 0.75, deep: 0.4 });
  for (let k = 0; k < 36; k++) { const w = k * 10 + 5; B.column(X + Math.cos(w * RAD) * 17.9, Y + Math.sin(w * RAD) * 17.9, 56.4, 8.2, 0.5, 0.42, w, { shape: 2, a: 24, lit: 1, sides: 6, warm: -1 }); }
  lid(64.6, 15.6, 18.7, { lit: 0.82 }); ring(64.6, 18.7, 65.8, 18.7, { look: 'dentils', a: 1 }); ring(65.8, 18.9, 66.5, 20.2, { lit: 1 }); lid(66.5, 20.2, 15.2); ring(66.5, 19.7, 67.6, 19.7, { look: 'balusters', a: 0.62, b: 0.6, solid: false, lit: 0.9 }); ring(66.5, 15.5, 74.4, 15.1, { look: 'drum', a: 36, b: 0.4, c: 0.18, d: 0.8, lit: 0.95 }); ring(74.4, 15.6, 75.6, 17.5, { look: 'dentils', a: 0.9, lit: 1 }); lid(75.6, 17.5, 15.8); ring(75.6, 16, 78.2, 15.8, { look: 'ribs', a: 36, lit: 0.94 }); lid(78.2, 16, 14.7);
  const shell = [[78.2, 14.75], [79.5, 14.4], [81.5, 13.95], [83.5, 13.4], [85.5, 12.5], [87, 11.6], [88.5, 10.5], [89.5, 9.6], [90.5, 8.5], [91.5, 7.2], [92.5, 6], [93.2, 5.6]]; for (let k = 0; k + 1 < shell.length; k++) ring(shell[k][0], shell[k][1], shell[k + 1][0], shell[k + 1][1], { look: 'ribs', a: 36, b: [79.5, 85.5, 88.5].includes(shell[k][0]) ? 1 : 0, lit: 1 });
  ring(93.2, 5.7, 94.3, 5.7, { look: 'balusters', a: 0.5, b: 0.6, solid: false }); lid(94.2, 5.7, 2); ring(94.2, 2.4, 100.6, 2.4, { look: 'glow', lit: 0.94, warm: 1, sides: 16 }); for (let k = 0; k < 12; k++) B.column(X + Math.cos(k * 30 * RAD) * 3.4, Y + Math.sin(k * 30 * RAD) * 3.4, 94.2, 6.4, 0.32, 0.27, k * 30, { shape: 2, lit: 0.95, sides: 6, warm: -1 }); ring(100.6, 3.9, 102.3, 4.3, { sides: 16 }); ring(102.3, 4, 103.6, 3.2, { sides: 16 }); ring(103.6, 3.2, 105.2, 1.7, { sides: 16 }); ring(105.2, 1.6, 108, 1.1, { sides: 12 });
  [[108, 1.15, 110, 1], [110, 1, 111.6, 0.95], [111.6, 0.95, 112.5, 0.5], [112.5, 0.42, 113.3, 0.45], [113.3, 0.45, 114, 0.12]].forEach(([a, p, b, q]) => ring(a, p, b, q, { sides: 8, lit: 0.71 }));
  return B;
}

export const landmarks = () => [lincoln(), monument(), archives(), court(), capitol()];
