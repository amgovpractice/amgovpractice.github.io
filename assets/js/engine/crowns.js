// The map of tree crowns keeps the middle height of the leaves and trims every tree by one square, so it never covers its own points. This gives the trees back their full width and height, with round shoulders.
// c is the map, w by h squares of 4 m, in steps of so many meters above the sea, and floor says how high the ground is under a square. What comes back is in meters above the ground, 0 where there's no tree.
export function crownTops(c, w, h, step, floor) {
  const wide = new Float32Array(w * h), top = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const q = y * w + x; let m = 0; for (let j = -w; j <= w; j += w) for (let i = -1; i <= 1; i++) if (c[q + j + i] > m) m = c[q + j + i]; if (m) wide[q] = Math.max(0, m * step + 2.8 - floor(x, y)); }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const q = y * w + x; if (wide[q] < 3) continue; let s = 0; for (let j = -w; j <= w; j += w) for (let i = -1; i <= 1; i++) s += wide[q + j + i]; top[q] = Math.min(40, s / 9); }
  return top;
}
