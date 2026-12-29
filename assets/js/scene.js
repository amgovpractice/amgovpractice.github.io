// The world behind the pages. This file decides where the camera stands, when it's day, and what answers to a touch. Drawing happens in engine/.
// The words live somewhere else and only talk to this:
//   const scene = await createScene(canvas, { place, day, still })
//   scene.go(place, { day, cut, along })   scene.along(t)   scene.step(t)   scene.on('leave' | 'arrive' | 'frame' | 'flag', fn)   scene.where(name)   scene.light(name | null)
//   scene.words([{ x, y, w, h, soft }, ...])   scene.tight(true | false)   scene.ring(x, y)   scene.flag(true | false)   scene.small(canvas)   scene.quiet(true | false)   scene.still(true | false)   scene.dawn
import { createQuality } from './quality.js';
import { createFlight } from './engine/flight.js';
import { createMall } from './engine/mall.js';
import { createStreets } from './engine/streets.js';

// ---------- Places ----------
// Meters from the Washington Monument: x is east, y is north, z is height above the sea. eye is where the camera stands, look is what it looks at, and at says where on the picture that ends up, as shares of its width and height.
// view is the same thing said directly: x, y, z, which way it looks, how far up or down, how wide, and how far the picture is slid. clear is how fast light falls off with distance, and wide how much it gathers along the Mall.
// By day the drawing stands on the right and the words have the rest. b is where the camera has moved to once somebody is all the way through.
// tall is the same place on a phone: the whole landmark in a strip along the top, with its middle at v.
const DAY = [0.8, 0.5];
const PLACES = {
  home: { view: [3150, 38, 265, 180, 0, 40, 0.45, -0.1444], phone: [3150, 38, 220, 180, 0, 51, 0, -0.46], clear: 1 / 4800, wide: 0.86 },
  diagnostic: { eye: [840, -16, 30], look: [2272, 38, 62], fov: 27, at: [0.73, 0.6], day: DAY, b: { eye: [1560, -10, 30] }, tall: { eye: [1180, 8, 40], fov: 31, b: { eye: [1290, 6, 40] } } },
  primers: { view: [4150, 20, 1500, 180, -27, 44, 0.22, -0.014], phone: [4150, 20, 1500, 182, -27, 56, 0, -0.34], clear: 1 / 12000, wide: 0.3, day: DAY },
  practice: { eye: [-440, -22, 24], look: [-1296, -22, 24], fov: 30, at: [0.75, 0.58], day: DAY, b: { eye: [-930, -22, 18] }, tall: { eye: [-880, -22, 20], look: [-1296, -22, 24], fov: 28, b: { eye: [-960, -22, 18] } } },
  test: { eye: [-140, 70, 11], look: [0, 0, 88], fov: 70, at: [0.74, 0.55], day: [0.8, 0.5], b: { eye: [56, -84, 150], look: [0, 0, 168], pitch: 6 }, tall: { eye: [-640, -96, 26], look: [0, 0, 95], fov: 62, b: { eye: [-560, -84, 44] }, lit: { eye: [-190, -84, 98], look: [0, 0, 139], fov: 84, b: { eye: [-170, -76, 118] } } } },
  constitution: { eye: [985, 170, 52], look: [1062, 370, 34], fov: 40, at: [0.74, 0.6], day: DAY, tall: { eye: [1030, 90, 34], look: [1062, 370, 29], fov: 54 } },
  institutions: { eye: [1850, -110, 52], look: [2272, 38, 62], fov: 34, at: [0.74, 0.58], day: DAY, tall: { eye: [1760, -90, 60], look: [2272, 38, 70], fov: 56 } },
  liberties: { eye: [2470, 60, 44], look: [2672, 126, 44], fov: 38, at: [0.74, 0.6], day: DAY, tall: { eye: [2400, 36, 46], look: [2672, 126, 42], fov: 57 } },
  parties: { eye: [150, 1452, 46], look: [-700, 1449, 40], fov: 46, at: [0.74, 0.5], clear: 1 / 3200, wide: 0, day: DAY, tall: { fov: 62 } },
  beliefs: { eye: [-1130, -78, 16], look: [-1296, -22, 26], fov: 38, at: [0.74, 0.6], day: DAY, tall: { eye: [-1080, -84, 18], look: [-1296, -22, 24], fov: 45 } },
  library: { eye: [2370, -250, 125], look: [2652, -87, 48], fov: 34, at: [0.74, 0.6], pitch: -10, clear: 1 / 900, day: DAY, tall: { eye: [2350, -160, 72], look: [2652, -87, 57], fov: 62, pitch: 0 } }
};
// The top of each landmark, for the names on posts, and how far around it to brighten when somebody points at the name.
const TOPS = { home: [2272, 38, 114, 130], institutions: [2272, 38, 114, 130], test: [0, 0, 181, 34], beliefs: [-1296, -22, 42, 52], practice: [-795, -22, 4, 330], constitution: [1062, 370, 52, 68], liberties: [2672, 126, 57.5, 66], parties: [180, 1447, 60, 150], library: [2652, -87, 88, 92], diagnostic: [1150, 20, 8, 200] };
// Scrolling the front page flies down the Mall. The vanishing point stays on the right, so the left half is quiet the whole way.
const ALONG = [[3150, 38, 265, 180, 0, 40, 0.45, -0.1444], [2250, 34, 222, 180, -3, 40, 0.47, 0], [1200, 6, 118, 180, -3, 40, 0.48, 0.02], [420, -165, 74, 177, -1, 38, 0.5, -0.05], [-300, -70, 34, 180, 0, 28, 0.5, -0.12], [-860, -17, 11, 180, 0, 19.5, 0.46, -0.16]], ALONG_PHONE = ALONG.map((k, i) => !i ? PLACES.home.phone : [...k.slice(0, 3), 180, k[4], [53, 53, 53, 48, 36, 25][i], 0, [-0.42, -0.42, -0.42, -0.42, -0.5, -0.6][i]]);
// Where the flag flies on the front page, as shares of the picture: left, top, width, height. Its waves stay inside.
const SKY = [745 / 1440, 78 / 900, 650 / 1440, 334 / 900], SKY_PHONE = [30 / 390, 325 / 844, 330 / 390, 170 / 844], CAPITOL = [2272, 38];

const RAD = Math.PI / 180, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const FIELDS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov', 'sx', 'sy'], HAZE = 1 / 3200, GATHER = 0.92;
// Moves something from where it is, at the speed it has, to where it should be, and gets there at rest.
const glide = (p, v, to, T, t) => { const u = clamp(t / T), a = u * u * u; return p * (1 - 10 * a + 15 * a * u - 6 * a * u * u) + v * T * (u - 6 * a + 8 * a * u - 3 * a * u * u) + to * (10 * a - 15 * a * u + 6 * a * u * u); };
const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// WebGPU in Chrome and Edge on Windows and Mac, and WebGL2 everywhere else: phones, Chromebooks, Safari and Firefox. WebGPU could only be tested in Chrome on Windows, and Safari's still has bugs that can close the page.
// Adding ?gl to the address asks for WebGL2, to see what that looks like.
export const modern = !!navigator.gpu && navigator.vendor === 'Google Inc.' && /Windows|Macintosh/.test(navigator.userAgent) && !new URLSearchParams(location.search).has('gl');
async function openCity(canvas, simple, how) {
  if (modern && !simple) try { return await createMall(canvas, how); } catch (e) { console.info('Using WebGL2: ' + e.message); }
  return (await import('./engine/gl.js')).createGL(canvas, how);
}

export async function createScene(canvas, { place = 'home', day = false, still = false, simple = false, seen = 0 } = {}) {
  // The canvas decides how big the picture is, not the window, so a phone's address bar sliding away changes nothing. A 4K screen would be 8 million pixels, which is too many for most laptops, so it stops at 4.
  let sharp = 1; const MOST = 4e6, shape = () => { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, d = Math.min(2, devicePixelRatio || 1, Math.sqrt(MOST / (w * h))) * sharp, a = Math.round(w * d), b = Math.round(h * d); if (canvas.width !== a) canvas.width = a; if (canvas.height !== b) canvas.height = b; return [w, h]; }; let [W, H] = shape(); canvas.style.touchAction = 'pan-y';
  const mall = await openCity(canvas, simple, { base: new URL('../city/', import.meta.url).href, opening: place === 'home' }); if (!mall) return null; mall.calling = place === 'home'; const streets = (mall.makeStreets || createStreets)(mall), flightSoon = (mall.makeFlight || createFlight)(mall), ears = { leave: [], arrive: [], frame: [], flag: [] }, tell = (what, ...a) => { for (const fn of ears[what]) fn(...a); };
  let flight = null, wantFlag = true, flagUp = false, quiet = false, here = place, light = day ? 1 : 0, small = null;

  // ---------- Where the camera should be ----------
  let tight = 0, tightGoal = 0, tightV = 0, step = 0, stepGoal = 0, stepV = 0, along = 0, alongGoal = 0, alongV = 0;
  const tallScreen = () => W < H * 0.85; if (tallScreen()) { mall.eager = 2; mall.gentle = true; } // a phone only fetches what it can show, one file at a time
  // Turns a place into eight numbers: where the camera is, which way it looks, how wide, and how far the picture is slid sideways and up. Sliding instead of turning keeps walls upright, the way it's done for drawings of buildings.
  function rest(name, lit) {
    const p = PLACES[name], air = [p.clear ?? HAZE, p.wide ?? GATHER]; if (name === 'home') return [...(along < 1e-4 ? frontPage() : down(along)), ...air]; if (p.view) { const v = direct(tallScreen() ? p.phone : p.view); if (lit && !tallScreen()) v[6] = 0.6; if (lit && tallScreen()) v[7] = 0.62; return [...v, ...air]; }
    const up = tallScreen(), q = up && p.tall ? { ...p, b: null, pitch: 0, ...p.tall, ...(lit ? p.tall.lit : null) } : p, b = q.b || q, k = ease(step), eye = q.eye.map((v, i) => mix(v, (b.eye || q.eye)[i], k)), look = q.look.map((v, i) => mix(v, (b.look || q.look)[i], k)), pitch = mix(q.pitch || 0, b.pitch ?? q.pitch ?? 0, k) * RAD, dx = look[0] - eye[0], dy = look[1] - eye[1], flat = Math.hypot(dx, dy), small = up && lit ? tight : 0, t = Math.tan(q.fov * RAD / 2) * (up ? 1 + 0.62 * small : lit && p.day ? 1.12 : 1);
    const [u, v] = up ? [0.5, mix(0.19, 0.143, small)] : lit ? p.day || DAY : p.at, off = Math.tan(Math.atan2(look[2] - eye[2], flat) - pitch); return [eye[0], eye[1], eye[2], Math.atan2(dy, dx), pitch, 2 * Math.atan(t), 2 * u - 1, 1 - 2 * v - off / t, ...air];
  }
  // A phone's browser keeps its bars up until somebody scrolls, and they cover the bottom of the picture. So the front page is composed for the part that shows, seen pixels tall, and what's under the bars is extra.
  const part = () => (tallScreen() && seen ? clamp(seen / H, 0.6, 1) : 1), above = (v) => { const k = part(), o = [...v]; o[5] = 2 * Math.atan(Math.tan(v[5] / 2) / k); o[7] = 1 - (1 - v[7]) * k; return o; };
  const direct = (v) => [v[0], v[1], v[2], v[3] * RAD, v[4] * RAD, v[5] * RAD, v[6] || 0, v[7] || 0], frontPage = () => above(direct(tallScreen() ? PLACES.home.phone : PLACES.home.view));
  function down(t) { const keys = tallScreen() ? ALONG_PHONE : ALONG, u = clamp(t, 0, 0.99999) * (keys.length - 1), i = Math.floor(u), q = (k) => direct(keys[clamp(k, 0, keys.length - 1)]), [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)]; return above(a.map((_, k) => spline(a[k], b[k], c[k], d[k], u - i))); }
  // A spring that never overshoots, for scrolling and for the small moves between questions.
  const follow = (x, v, goal, rate, dt) => { const e = Math.exp(-rate * dt), d = x - goal, q = (v + rate * d) * dt; return [goal + (d + q) * e, (v - rate * q) * e]; };

  // ---------- Trips ----------
  let now = rest(here, light), speed = now.map(() => 0), trip = null, sun = null, sunV = 0, drift = 0, moving = 1; const near = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d; };
  const shine = (to, T) => { sun = { p: light, v: sunV, to, T, t: 0 }; };
  function go(name, { day = false, cut = false, along: far } = {}) {
    if (!PLACES[name]) throw new Error('No such place: ' + name); const to = day ? 1 : 0, same = name === here && !trip; tell('leave', here); if (trip) trip.done(false); if (name !== here) { step = stepGoal = stepV = 0; along = alongGoal = name === 'home' ? clamp(far || 0) : 0; alongV = 0; } else if (name === 'home' && far !== undefined) alongGoal = clamp(far); here = name; mall.calling = name === 'home'; if (name !== 'home') letGo();
    return new Promise((ok) => {
      if (cut || stillness) { trip = null; sun = null; light = to; sunV = 0; now = rest(here, light); speed.fill(0); mall.cut = true; settle().then(() => { tell('arrive', here); if (stillness) raise(); else call = 0.5; ok(true); }); return; }
      const goal = rest(here, to), far = Math.hypot(goal[0] - now[0], goal[1] - now[1]), T = same ? 1.1 : 1.4 + 0.8 * clamp(far / 3500);
      trip = { p: now.slice(), v: speed.slice(), t: 0, T, wait: !same && light > 0.5 ? 0.12 : 0, lift: same ? 0 : clamp(far * 0.1, 0, 380) * clamp(1.4 - now[2] / 500, 0.35, 1), day: to, told: false, done: ok };
      if (same) shine(to, 0.75); else if (light > 0) shine(0, 0.16 + 0.24 * light);
    });
  }
  function travel(dt) {
    [step, stepV] = follow(step, stepV, stepGoal, 2.6, dt); [along, alongV] = follow(along, alongV, alongGoal, 5, dt); [tight, tightV] = follow(tight, tightV, tightGoal, 7, dt); const was = now.slice(), goal = rest(here, trip ? trip.day : Math.round(light));
    if (trip) {
      trip.t += dt; const t = Math.max(0, trip.t - trip.wait), u = clamp(t / trip.T), arch = 16 * u * u * (1 - u) * (1 - u); now = goal.map((g, k) => glide(trip.p[k], trip.v[k], k === 3 ? near(trip.p[3], g) : g, trip.T, t)); now[2] += trip.lift * arch; now[4] -= trip.lift / 380 * 0.2 * arch; now[8] = Math.max(now[8], 1 / 20000); now[9] = clamp(now[9]);
      if (!trip.told && t >= trip.T - (trip.day ? 0.4 : 0.3)) { trip.told = true; if (trip.day && (!sun || sun.to !== 1) && light < 1) shine(1, 0.6); tell('arrive', here); if (here === 'home') call = 0.5; }
      if (u >= 1) { const { done } = trip; trip = null; now = goal; done(true); }
    } else now = goal;
    if (dt > 0) for (let k = 0; k < now.length; k++) speed[k] = (now[k] - (k === 3 ? near(now[3], was[3]) : was[k])) / dt;
    if (sun) { sun.t += dt; const old = light; light = clamp(glide(sun.p, sun.v, sun.to, sun.T, sun.t)); if (dt > 0) sunV = (light - old) / dt; if (sun.t >= sun.T) { light = sun.to; sun = null; sunV = 0; } }
    drift += ((trip || light > 0.5 || stillness ? 0 : 1) - drift) * (1 - Math.exp(-dt * 0.8));
  }
  // Puts everything into the camera. At night it hangs in the air and sways a little. By day it stands still.
  function aim(time) {
    const c = mall.camera, high = clamp(now[2] / 330, 0.05, 1.5) * drift; FIELDS.forEach((k, i) => { c[k] = now[i]; }); mall.haze = now[8]; mall.along = now[9]; mall.mirror = c.z < 140 && c.x < 400 && c.x > -1140 && Math.cos(c.yaw) < 0.2; const side = high * 14 * Math.sin(time * 0.17 + 1); c.x += high * 5 * Math.sin(time * 0.21); c.y += side; c.z += high * 2.5 * Math.sin(time * 0.26 + 2);
    if (here === 'home') c.yaw += side / 980 * clamp(1 - along * 8); // it turns as it sways, so the flag stays put and the city slides behind it
    mall.exposure = mix(3.3, 4.8, ease((now[2] - 15) / 190)); // from down on the ground, lawns are close and bright, so the picture takes in less light
    mall.calm = !trip && Math.abs(stepV) + Math.abs(alongV) + Math.abs(tightV) < 1e-4;
    const up = tallScreen(); mall.dawn = light; mall.tall = H; mall.clear = up ? [-2, -1, mix(0.21, 0.17, tight), mix(0.31, 0.222, tight)] : [0.6, 0.8, 2, 3];
  }

  // ---------- Quiet behind words ----------
  // Up to fourteen boxes in CSS pixels, each with its own soft edge. A new box dims in, one that's gone lights up again, and one that only moved keeps its number, so it stays dim the whole way.
  const slots = Array.from({ length: 14 }, (_, i) => ({ i, k: 0, on: false, x: 0, y: 0, w: 0, h: 0, soft: 90 })); let hushing = false;
  function words(list) {
    for (const b of slots) { b.was = b.on; b.on = false; }
    for (const b of list.slice(0, 14)) {
      const x = b.x + b.w / 2, y = b.y + b.h / 2, soft = b.soft ?? 90; let best = null, least = 1e9; for (const o of slots) { if (o.on) continue; const d = o.k > 0.01 ? Math.abs(o.x - x) + Math.abs(o.y - y) : 120; if (d < least) { least = d; best = o; } }
      if (best.x !== x || best.y !== y || best.w !== b.w || best.h !== b.h || best.soft !== soft) { Object.assign(best, { x, y, w: b.w, h: b.h, soft }); mall.words.set([x, y, b.w / 2, b.h / 2], best.i * 4); mall.loud[best.i * 4 + 1] = soft; mall.loud[best.i * 4 + 2] = clamp((soft - 30) / 60); fresh = Math.max(fresh, 45); } best.on = true;
    }
    for (const b of slots) if (b.on !== b.was) fresh = Math.max(fresh, 45); if (stillness) soften(9);
  }
  function soften(dt) { hushing = false; let most = 0; for (const b of slots) { const d = (b.on ? 1 : 0) - b.k; if (d) { b.k = Math.abs(d) < 0.004 ? b.k + d : b.k + d * (1 - Math.exp(-dt * 7)); mall.loud[b.i * 4] = b.k; hushing = true; } if (b.k > 0) most = b.i + 1; } mall.hush[0] = most; }

  // ---------- What answers ----------
  const lamp = { name: null, k: 0 };
  function ground(px, py) { // where a spot on the screen meets the ground
    const c = mall.camera, t = Math.tan(c.fov / 2), sx = (px / W * 2 - 1 - c.sx) * t * W / H, sy = (1 - py / H * 2 - c.sy) * t, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), cy = Math.cos(c.yaw), sn = Math.sin(c.yaw), d = [cy * cp + sn * sx - cy * sp * sy, sn * cp - cy * sx - sn * sp * sy, sp + cp * sy]; if (d[2] > -0.02) d[2] = -0.02;
    let k = 0; for (let i = 0; i < 200; i++) { const h = c.z + d[2] * k - mall.floor(c.x + d[0] * k, c.y + d[1] * k); if (h < 0.5) break; k += h / -d[2] * 0.7; } k = Math.min(k, 9000); return [c.x + d[0] * k, c.y + d[1] * k, k * Math.hypot(...d)];
  }
  // The flag hangs under the words, however tall those turn out to be, and gets smaller when there's less room before the city.
  let floor = 0; const sky = () => { const s = tallScreen() ? SKY_PHONE.map((v, i) => (i % 2 ? v * part() : v)) : SKY, top = Math.max(s[1], floor / H), k = clamp((s[1] + s[3] - top) / s[3], 0.4, 1); return [s[0] + s[2] * (1 - k) / 2, top, s[2] * k, s[3] * k]; };
  const post = () => { const c = {}; frontPage().forEach((v, i) => { c[FIELDS[i]] = v; }); return c; }, flagIs = (up) => { flagUp = up; tell('flag', up); };
  const raise = () => { if (!flight || flagUp || !wantFlag || here !== 'home' || alongGoal > 0.004) return; flagIs(true); if (stillness) flight.snap(true, sky(), post()).then(() => { mall.cut = true; fresh = 60; }); else flight.gather(CAPITOL, sky(), post()); }, letGo = () => { call = -1; if (!flight || !flagUp) return; flagIs(false); if (stillness) flight.snap(false).then(() => { fresh = 60; }); else flight.release(); };
  // The front page plays once: the lit city, a ring of light from the Capitol, and the points that go up behind it. call is how many seconds are left until then, or -1.
  let call = place === 'home' ? 0.35 : -1; function overture(dt) { if (call < 0 || trip || !flight || !shown) return; call -= dt; if (call > 0) return; call = -1; if (!wantFlag || flagUp || here !== 'home' || alongGoal > 0.004) return; mall.rings.unshift({ x: CAPITOL[0], y: CAPITOL[1], r: 0, a: 1.4, v: flight.ring[0], more: flight.ring[1] }); mall.rings.length = Math.min(4, mall.rings.length); raise(); }

  // ---------- Touch ----------
  // Pointing lights the ground, a tap sends a ring of light, and holding lifts the points there like dust. Only the canvas listens, and it never listens to the wheel. Dragging up and down on a phone still scrolls the page.
  const touch = { x: 0, y: 0, over: false, down: 0, held: false, glow: 0, dust: 0, sx: 0, sy: 0 };
  canvas.addEventListener('pointermove', (e) => { touch.x = e.offsetX; touch.y = e.offsetY; if (e.pointerType !== 'touch' || touch.down) touch.over = true; if (touch.down && !touch.held && Math.hypot(e.offsetX - touch.sx, e.offsetY - touch.sy) > 14) touch.down = 0; fresh = Math.max(fresh, 45); });
  canvas.addEventListener('pointerdown', (e) => { if (e.button) return; touch.x = touch.sx = e.offsetX; touch.y = touch.sy = e.offsetY; touch.over = true; touch.down = performance.now(); touch.held = false; fresh = 60; });
  const lift = (e) => { if (e.type === 'pointerup' && touch.down && !touch.held) scene.ring(e.offsetX, e.offsetY); touch.down = 0; touch.held = false; if (e.pointerType === 'touch' || e.type !== 'pointerup') touch.over = false; fresh = 60; };
  for (const k of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(k, lift); canvas.addEventListener('contextmenu', (e) => { if (touch.down || touch.held) e.preventDefault(); });
  function feel(dt) {
    if (touch.down && !touch.held && performance.now() - touch.down > 260) touch.held = true; const on = touch.over && !trip && !stillness; if (on || touch.held) { const [x, y, far] = ground(touch.x, touch.y), a = 2 * Math.tan(mall.camera.fov / 2) / H, k = touch.glow < 0.02 ? 1 : 1 - Math.exp(-dt * 14); mall.hand[0] += (x - mall.hand[0]) * k; mall.hand[1] += (y - mall.hand[1]) * k; mall.hand[2] = clamp(64 * a * far, 3, 420); if (touch.dust < 0.02 || touch.held) { const j = touch.dust < 0.02 ? 1 : 1 - Math.exp(-dt * 5); mall.dust[0] += (x - mall.dust[0]) * j; mall.dust[1] += (y - mall.dust[1]) * j; mall.dust[2] = clamp(150 * a * far, 5, 900); } }
    touch.glow += ((on ? 1 : 0) - touch.glow) * (1 - Math.exp(-dt * (on ? 9 : 4))); touch.dust += ((touch.held && !stillness ? 1 : 0) - touch.dust) * (1 - Math.exp(-dt * (touch.held ? 1.5 : 1.1))); mall.hand[3] = touch.glow < 0.01 ? 0 : touch.glow * 0.9; mall.dust[3] = touch.dust < 0.012 ? 0 : touch.dust;
  }

  // ---------- Time ----------
  let stillness = still, before = 0, shown = 0, fresh = 60, ready = null; const first = new Promise((ok) => { ready = ok; });
  // A finished picture for exact moments and for people who asked for no motion: everything loaded, every point up, many frames added together.
  async function settle(enough) { mall.show(); travel(0); aim(0); mall.draw(before, 0); await mall.ready(enough); mall.whole(); travel(0); aim(0); mall.cut = true; for (let k = 0; k < 24; k++) mall.draw(before, 0); await mall.device.queue.onSubmittedWorkDone(); fresh = 30; }
  let ratio = devicePixelRatio, strain = 0; function tick(ms) { // while the city loads, quality only steps in when the card is clearly struggling
    requestAnimationFrame(tick); const time = ms / 1000, gap = before ? time - before : 0, dt = Math.min(0.05, gap); before = time; if (held) return; if (ratio !== devicePixelRatio) { ratio = devicePixelRatio; shape(); fresh = 60; } // moved to a screen with finer dots
    if (quiet) { if (!stillness) flight?.tick(dt); return; } if (!mall.opened() && !mall.ahead()) return; // nothing is shown until there's a city to show
    travel(Math.min(0.1, gap)); aim(time); soften(dt); const box = sky(); mall.cloth = [(box[0] + box[2] / 2) * W, (box[1] + box[3] / 2) * H, box[2] / 2 * W, box[3] / 2 * H]; mall.flying = flagUp ? Math.min(1, mall.flying + dt * 2) : Math.max(0, mall.flying - dt * 2); overture(dt); feel(dt); for (const g of mall.rings) g.r += ((g.v || 560) + (g.more || 0) * g.r) * dt; while (mall.rings.length && mall.rings.at(-1).r > 6000) mall.rings.pop();
    lamp.k += ((lamp.name ? 1 : 0) - lamp.k) * (1 - Math.exp(-dt * 7)); mall.spot[3] = lamp.k < 0.004 ? 0 : lamp.k;
    // A picture where nothing moves is finished after a while, so there's nothing left to draw.
    const busy = trip || sun || hushing || touch.dust > 0.012 || touch.glow > 0.01 && touch.glow < 0.99 || mall.rings.length || flight?.mode && !stillness || drift > 0.01 || mall.busy() || lamp.k > 0.004 && lamp.k < 0.996 || Math.abs(stepV) + Math.abs(alongV) + Math.abs(tightV) > 1e-4; fresh = busy ? 45 : fresh - 1; if (fresh > 0) { mall.draw(time, dt); strain = clamp(strain + ((mall.clock.total ?? gap * 1000) > 22 ? 1 : -1), 0, 60); if (shown > 2 && (!mall.busy() || strain > 20)) quality?.frame(ms, mall.clock.total); } else if (!stillness) flight?.tick(dt);
    if (shown < 3 && mall.opened()) { shown++; if (shown === 2) { performance.mark('first-picture'); ready(); } } tell('frame', time);
  }
  // The city stays sharp. A busy graphics card gets a few fewer dots, and a smaller picture only if the computer can't manage 25 frames a second.
  const quality = still ? null : createQuality({ steps: [[1, 2], [1, 1.6], [1, 1.3], [0.8, 1.2], [0.6, 1]], start: tallScreen() ? 2 : 0, keep: 3, budget: 15.5, rest: 0.8, forgive: 0.1, onChange: ([size, per]) => { sharp = size; mall.perPixel = per; shape(); fresh = 60; } });
  let held = false; flightSoon.then((f) => { flight = f; if (small) f.small(small); if (stillness) raise(); });
  if (place !== 'home' || day) await settle(3); else { mall.show(); }
  aim(0); requestAnimationFrame(tick);
  new ResizeObserver(() => { const w = W, h = H; [W, H] = shape(); if (w === W && h === H) return; fresh = 60; if (flagUp && flight) flight.place(sky(), post()); }).observe(canvas);

  const scene = {
    get dawn() { return light; }, get place() { return here; }, get flying() { return !!trip; },
    go, on(what, fn) { ears[what].push(fn); return () => { ears[what] = ears[what].filter((f) => f !== fn); }; },
    where(name) { const p = TOPS[name], m = mall.view; if (!p) return { x: 0, y: 0, on: false }; const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15], x = (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, y = (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w; return { x: (x + 1) / 2 * W, y: (1 - y) / 2 * H, on: w > 1 && Math.abs(x) < 1 && Math.abs(y) < 1 }; },
    light(name) { lamp.name = name && TOPS[name] ? name : null; if (lamp.name) { const p = TOPS[name]; mall.spot[0] = p[0]; mall.spot[1] = p[1]; mall.spot[2] = p[3]; } fresh = 60; },
    ring(x, y) { if (stillness) return; const [gx, gy, far] = ground(x, y); mall.rings.unshift({ x: gx, y: gy, r: 0, a: 1, v: clamp(far * 0.35, 40, 560), more: 0.6 }); mall.rings.length = Math.min(4, mall.rings.length); },
    flag(up) { wantFlag = up; if (up) raise(); else letGo(); },
    along(t) { if (here !== 'home') return; alongGoal = clamp(t); if (stillness) { along = alongGoal; fresh = 60; } if (alongGoal > 0.012) letGo(); else if (alongGoal < 0.004 && call < 0) raise(); },
    step(t) { stepGoal = clamp(t); if (stillness) { step = stepGoal; fresh = 60; } },
    tight(on) { tightGoal = on ? 1 : 0; if (stillness) { tight = tightGoal; fresh = 60; } fresh = Math.max(fresh, 45); }, // somebody is answering a question on a phone, so the drawing takes less room
    get hem() { const s = sky(); return (s[1] + s[3]) * H; }, // the bottom of the flag's place in the sky
    words, under(px, tall = seen) { if (Math.abs(px - floor) < 1 && Math.abs(tall - seen) < 1) return; floor = px; seen = tall; fresh = 60; if (flagUp && flight) flight.place(sky(), post()); }, // where the words on the front page end, and how much of the picture shows before anybody scrolls
    small(c) { small = c; if (flight) return flight.small(c); },
    wake() { fresh = Math.max(fresh, 60); }, quiet(on) { quiet = on; fresh = 60; }, still(on) { stillness = on; if (on) { if (trip) { const t = trip; trip = null; t.done(true); } sun = null; light = Math.round(light); drift = 0; now = rest(here, light); } fresh = 60; },
    mall, streets, places: PLACES, flightSoon, hold(on) { held = on; }, settle
  };
  await first; return scene;
}
