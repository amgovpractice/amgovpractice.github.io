// The flag's measurements and nothing else. How it's drawn is up to each option, and no two may draw it the same way.
// Units: the flag's height is 1. x runs from the pole (0) to the loose end (1.9). y runs down from the top (0) to the bottom (1).
// No word or letter ever goes on it (4 U.S.C. § 8(g)).

export const HEIGHT = 1, LENGTH = 1.9, STRIPES = 13, STRIPE = 1 / 13;
export const UNION = Object.freeze({ width: 0.76, height: 7 / 13 });
export const STAR = Object.freeze({ across: 0.0616, radius: 0.0308, inner: (3 - Math.sqrt(5)) / 2 }); // inner is the notch radius as a share of the tip radius
export const HEX = Object.freeze({ red: '#B31942', white: '#FFFFFF', blue: '#0A3161' });

const linear = (h) => [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
export const LINEAR = Object.freeze({ red: linear(HEX.red), white: linear(HEX.white), blue: linear(HEX.blue) });

// All 50 star centers, [x, y]. Rows 1 to 9: odd rows at steps 1, 3, 5, 7, 9, 11 and even rows at steps 2, 4, 6, 8, 10.
export const STARS = Object.freeze(Array.from({ length: 9 }, (_, r) => Array.from({ length: 11 }, (_, c) => [c + 1, r + 1])).flat().filter(([c, r]) => (c + r) % 2 === 0).map(([c, r]) => Object.freeze([(UNION.width / 12) * c, (UNION.height / 10) * r])));

// The ten corners of one star around its center, first tip straight up. Scale and move as needed.
export const starCorners = (radius = STAR.radius) => Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + (k * Math.PI) / 5, r = k % 2 ? radius * STAR.inner : radius; return [Math.cos(a) * r, Math.sin(a) * r]; });

// Distance to the edge of a star centered on 0,0. Negative inside. y runs down, so the tip points to -y.
export function starDistance(x, y, radius = STAR.radius) {
  const k1x = 0.809016994375, k1y = -0.587785252292, k2x = -k1x, k2y = k1y; let px = Math.abs(x), py = -y, d = Math.max(k1x * px + k1y * py, 0) * 2;
  px -= d * k1x; py -= d * k1y; d = Math.max(k2x * px + k2y * py, 0) * 2; px -= d * k2x; py -= d * k2y; px = Math.abs(px); py -= radius;
  const bx = STAR.inner * -k1y, by = STAR.inner * k1x - 1, h = Math.min(Math.max((px * bx + py * by) / (bx * bx + by * by), 0), radius); return Math.hypot(px - bx * h, py - by * h) * Math.sign(py * bx - px * by);
}

export const isUnion = (x, y) => x >= 0 && x < UNION.width && y >= 0 && y < UNION.height;
export const stripeAt = (y) => Math.min(12, Math.max(0, Math.floor(y * 13))); // 0 to 12, even ones are red

// Which ink is at a point: 'red', 'white' or 'blue', or null off the flag.
export function inkAt(x, y) {
  if (x < 0 || x > LENGTH || y < 0 || y > 1) return null;
  if (isUnion(x, y)) return STARS.some(([sx, sy]) => starDistance(x - sx, y - sy) <= 0) ? 'white' : 'blue';
  return stripeAt(y) % 2 ? 'white' : 'red';
}

// The same distance function for shaders, so nobody has to work it out twice. Points use the flag's own units, y down.
// nearestStar gives the vector from the closest star's center, so one call covers all fifty.
export const WGSL = /* wgsl */`
fn flagStarDistance(q: vec2f, r: f32) -> f32 {
  let k1 = vec2f(0.809016994375, -0.587785252292); let k2 = vec2f(-0.809016994375, -0.587785252292);
  var p = vec2f(abs(q.x), -q.y); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  let b = 0.381966011250 * vec2f(0.587785252292, 0.809016994375) - vec2f(0.0, 1.0); let h = clamp(dot(p, b) / dot(b, b), 0.0, r);
  return length(p - b * h) * sign(p.y * b.x - p.x * b.y);
}
fn flagNearestStar(p: vec2f) -> vec2f {
  let g = vec2f(0.76 / 12.0, 7.0 / 130.0); let s = p / g; let a = clamp(floor((s - 1.0) * 0.5 + 0.5) * 2.0 + 1.0, vec2f(1.0), vec2f(11.0, 9.0)); let b = clamp(floor(s * 0.5 + 0.5) * 2.0, vec2f(2.0), vec2f(10.0, 8.0));
  let da = p - a * g; let db = p - b * g; return select(db, da, dot(da, da) < dot(db, db));
}`;
export const GLSL = /* glsl */`
float flagStarDistance(vec2 q, float r) {
  const vec2 k1 = vec2(0.809016994375, -0.587785252292), k2 = vec2(-0.809016994375, -0.587785252292);
  vec2 p = vec2(abs(q.x), -q.y); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 b = 0.381966011250 * vec2(0.587785252292, 0.809016994375) - vec2(0.0, 1.0); float h = clamp(dot(p, b) / dot(b, b), 0.0, r);
  return length(p - b * h) * sign(p.y * b.x - p.x * b.y);
}
vec2 flagNearestStar(vec2 p) {
  vec2 g = vec2(0.76 / 12.0, 7.0 / 130.0), s = p / g, a = clamp(floor((s - 1.0) * 0.5 + 0.5) * 2.0 + 1.0, vec2(1.0), vec2(11.0, 9.0)), b = clamp(floor(s * 0.5 + 0.5) * 2.0, vec2(2.0), vec2(10.0, 8.0));
  vec2 da = p - a * g, db = p - b * g; return dot(da, da) < dot(db, db) ? da : db;
}`;
