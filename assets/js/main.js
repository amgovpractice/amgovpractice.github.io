// Joins the words to the city. The words and what they do come from site.js, the city from scene.js.
// You choose by night and work by day: the front page, Primers and the opening screens are night, and questions and reading are on paper.
import { startSite } from './site.js';
import { HEX, LENGTH, STARS, UNION, starCorners } from './flag.js';
import * as store from './store.js';

const root = document.documentElement, $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const PLACE = { home: 'home', diagnostic: 'diagnostic', primers: 'primers', practice: 'practice', test: 'test', constitution: 'constitution', institutions: 'institutions', liberties: 'liberties', parties: 'parties', beliefs: 'beliefs', reference: 'library', recall: 'library', missed: 'practice', progress: 'diagnostic', prepared: 'beliefs', exam: 'test', options: 'diagnostic' };
const OPENS = new Set(['practice', 'test', 'diagnostic']), isDay = (id) => id !== 'home' && id !== 'primers' && (!OPENS.has(id) || !!store.get().active[id]), named = (id) => id === 'home' || id === 'primers';
const narrow = matchMedia('(max-width: 60em)'), world = $('#world'), names = $('#names'), theme = $('meta[name=theme-color]'), ease = (k) => k * k * (3 - 2 * k);

let scene = null, site = null, trip = null, dayWanted = false, waiting = false, veil = 1, edge = null, lifted = 0, along = 0, away = false;
const sky = (day) => { root.dataset.sky = day ? 'day' : 'night'; theme.content = day ? '#fcf9f2' : '#0b1426'; };
// Without 3D, each place is a finished picture instead.
const picture = (id) => { if (root.classList.contains('flat')) root.style.setProperty('--place', `url("${new URL(`../stills/${PLACE[id]}-${dayWanted ? 'day' : 'night'}${narrow.matches ? '-phone' : ''}.webp`, import.meta.url)}")`); };
const flatFlag = (c) => {
  const d = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = c.clientHeight, h = H * 0.86, g = c.getContext('2d'); if (!g || !W) return; c.width = W * d; c.height = H * d; g.setTransform(h * d, 0, 0, h * d, 0, (H - h) / 2 * d);
  for (let k = 0; k < 13; k++) { g.fillStyle = k % 2 ? HEX.white : HEX.red; g.fillRect(0, k / 13, LENGTH, 1 / 13); } g.fillStyle = HEX.blue; g.fillRect(0, 0, UNION.width, UNION.height); g.fillStyle = HEX.white; for (const [x, y] of STARS) { g.beginPath(); for (const [a, b] of starCorners()) g.lineTo(x + a, y + b); g.fill(); }
};
const twice = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

/* The words on paper are uncovered by the same line of light that crosses the city. */
function light() {
  const d = Math.min(scene ? scene.dawn : 1, veil); if (root.dataset.sky !== 'day' || d >= 1) { if (edge !== null) { edge = null; root.classList.remove('dawning'); } return; }
  const at = Math.round((d * (world.clientHeight + 140) - 100 + scrollY) * 2) / 2; if (at === edge) return; edge = at; root.style.setProperty('--edge', `${at}px`); root.classList.add('dawning');
}

/* While you answer a question on a phone, the drawing shrinks so all five answers fit under it. */
const tight = (id) => scene?.tight?.(!!$('#' + id)?.classList.contains('tight'));

/* Names on posts over the real places. The post ends on the building, and the words sit at its top. On the front page they all stand in the sky, in rows, so nothing has to dim the city. */
const MASTS = $$('.name', names).map((el) => ({ el, id: el.dataset.place, side: el.classList.contains('l') ? 'l' : 'r', now: '', wide: 0, high: 0, h: '', k: 0, px: -99, x: -1, y: -1 }));
const SIDE = { home: { institutions: 'r' }, primers: { beliefs: 'r', constitution: 'l' } }, HEIGHT = { home: { test: 0.0867, beliefs: 0.1189, practice: 0.0744, institutions: 0.2189, constitution: 0.1233, parties: 0.06, liberties: 0.12 }, primers: { beliefs: 0.085, constitution: 0.08, parties: 0.13, institutions: 0.1, liberties: 0.1 }, phone: { test: 0.1285, beliefs: 0.152, practice: 0.111, institutions: 0.2175, constitution: 0.094, parties: 0.06, liberties: 0.08 } };
// Where there's little room, on phones and in short windows, the names stand in rows between the flag and the roofs, as far apart as the letters need. One that still doesn't fit steps out.
// On a phone they have no posts, which would all come down on top of the Monument. They stand in two columns on either side of it.
const ROW = { beliefs: 0, test: 0, practice: 1, institutions: 1, constitution: 2 }, cramped = () => names.dataset.for === 'home' && (narrow.matches || innerHeight < 800 || innerWidth < 1150);
function row(m, y) {
  if (!(m.id in ROW)) return 0; const b = $('b', m.el), i = $('i', m.el), words = m.high ||= i.offsetTop + i.offsetHeight - b.offsetTop, phone = narrow.matches, top = scene.hem + 10, space = (over) => scene.where(over).y - (phone ? 8 : 16) - words - top;
  let last = phone || scene.where('constitution').x + 160 > innerWidth ? 2 : 1, first = 0, room = space(last === 2 ? 'constitution' : 'practice'); const mine = Math.min(last, ROW[m.id]); // beside the others if it fits there, or in a row of its own
  if (last === 2 && room < 2 * (words + 1)) { last = 1; room = space('practice'); } if (room < words + 1) first = 1; if (mine < first || mine > last) return 0;
  const step = Math.min(words + (phone ? 6 : 14), room / last), spare = phone || first ? 0 : (room - step * last) / 2; return y - top - spare - (mine - first) * step;
}
function stand() {
  if (names.hidden || !scene) return; const middle = narrow.matches && names.dataset.for === 'home' ? scene.where('test').x : 0;
  for (const m of MASTS) {
    const p = scene.where(m.id); let on = !!p?.on && !(narrow.matches && names.dataset.for === 'primers'); m.k = (narrow.matches ? HEIGHT.phone : HEIGHT[names.dataset.for])?.[m.id] || 0.1; let h = `${(m.k * 100).toFixed(2)}svh`;
    if (on && cramped()) { const px = row(m, p.y); on = px > 0; if (Math.abs(px - m.px) > 4) m.px = Math.round(px); h = `${m.px}px`; } if (on && h !== m.h) { m.h = h; m.el.style.setProperty('--h', h); } if (on !== m.on) { m.on = on; m.el.classList.toggle('off', !on); } if (!on) continue;
    const x = Math.round((middle || p.x) * 2) / 2, y = Math.round(p.y * 2) / 2; if (x === m.x && y === m.y) continue; m.x = x; m.y = y; m.el.style.transform = `translate(${x}px, ${y}px)`;
    // A name goes on the other side of its post when it would run off the screen.
    m.wide ||= $('.mast', m.el).offsetWidth; const like = SIDE[names.dataset.for]?.[m.id] || m.side, gap = narrow.matches ? 6 : 24, side = like === 'r' && x + m.wide > innerWidth - gap ? 'l' : like === 'l' && x - m.wide < gap ? 'r' : like;
    if (side !== m.now) { m.now = side; m.el.classList.toggle('l', side === 'l'); m.el.classList.toggle('r', side === 'r'); }
  }
}
let sinking = 0; const raise = (up) => { clearTimeout(sinking); if (up && scene) { names.hidden = false; stand(); void names.offsetWidth; names.classList.add('up'); } else { names.classList.remove('up'); sinking = setTimeout(() => { names.hidden = true; }, 520); } };
for (const m of MASTS) { for (const [e, v] of [['pointerenter', m.id], ['focus', m.id], ['pointerleave', null], ['blur', null]]) m.el.addEventListener(e, () => scene?.light(v)); }

/* The city turns its lights down behind the words, so they can be read without putting a panel behind them. */
const WORDS = 'html[data-at="home"] :is(.top .links, .first > *, .contents, .why), .view.on:not(#home) > :not(.sr, .stage), .view.on > .stage > *, footer > *';
// New words come down from above the screen. Knowing how far lets the lights go down where they'll land before they get there.
const DROP = 1.1, landingSpot = (e, drop) => { const r = e.getBoundingClientRect(), d = drop && e.closest('.view') ? drop : 0; return { left: r.left, right: r.right, width: r.width, height: r.height, top: r.top + d, bottom: r.bottom + d }; };
// On the front page the words scroll with the page, so they're measured once and then moved with arithmetic. Measuring them again on every frame was too slow for a phone.
let spots = null, reach = 0; const forget = () => { spots = null; reach = 0; room(); };
// The flag hangs below whatever is over it: the start button on a phone, the links across the top on a laptop.
function room() { const over = innerWidth < innerHeight * 0.85 ? $('.go') : $('.top .links'); if (!scene?.under || !over.offsetParent) return; let y = over.offsetHeight + (over.matches('.go') ? 14 : 8); for (let e = over; e; e = e.offsetParent) y += e.offsetTop; scene.under(y, $('.first').offsetHeight); } document.fonts?.ready.then(forget);
function wordsAt(drop) {
  if (root.dataset.at !== 'home' || drop) return $$(WORDS).map((e) => landingSpot(e, drop)); const y = scrollY;
  spots ||= $$(WORDS).map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, height: r.height, top: r.top + y, bottom: r.bottom + y }; });
  return spots.map((r) => ({ left: r.left, right: r.right, width: r.width, height: r.height, top: r.top - y, bottom: r.bottom - y }));
}
function clearing(drop = 0) {
  if (!scene?.words) return; if (root.dataset.sky !== 'night' || trip) { patches = []; scene.words([]); return; }
  const o = root.dataset.at === 'home' ? { top: 0, bottom: innerHeight } : world.getBoundingClientRect(), out = [], boxes = wordsAt(drop).filter((r) => r.width > 4 && r.bottom > o.top && r.top < o.bottom).sort((a, b) => a.top - b.top);
  for (const r of boxes) { const l = out.at(-1); if (l && r.top - (l.y + l.h) < 60 && Math.abs(r.left - l.x) < 80) { l.w = Math.max(l.x + l.w, r.right) - Math.min(l.x, r.left); l.x = Math.min(l.x, r.left); l.h = Math.max(l.y + l.h, r.bottom) - l.y; } else out.push({ x: r.left, y: r.top, w: r.width, h: r.height }); }
  patches = out.slice(0, 7); for (const b of patches) b.y -= o.top; if (root.dataset.at === 'home') for (const b of patches) b.soft = narrow.matches ? 50 : 190; shade();
}
let patches = []; const shade = () => { if (!scene.words) return; const up = !names.hidden && !trip && names.dataset.for !== 'home' ? MASTS.filter((m) => m.on && m.x >= 0).map((m) => ({ x: m.now === 'l' ? m.x - m.wide : m.x, y: m.y - m.k * innerHeight, w: m.wide, h: 34, soft: 30 })) : []; scene.words([...patches, ...up]); };

/* On a phone the picture scrolls away with the page. When it's needed again it slides back in from where it went. */
let wasY = 0; const slide = (y) => { if (narrow.matches && y > 0 && !site.calm()) world.animate([{ transform: `translateY(${-Math.min(y, world.clientHeight)}px)` }, { transform: 'none' }], { duration: Math.min(480, 180 + y / 3), easing: 'cubic-bezier(.2, .7, .2, 1)' }); };

/* Going somewhere. By day the old words leave with the light, by night they go up with the sky. Then the city moves, and the new ones arrive the same way. */
function travel(t) {
  trip = t; dayWanted = isDay(t.to); waiting = false; names.dataset.for = t.to; tight(t.to); const place = PLACE[t.to], same = !!t.from && PLACE[t.from] === place, day = root.dataset.sky === 'day';
  if (t.first || t.calm || !scene) { scene?.go(place, { day: dayWanted, cut: true, along: t.to === 'home' && t.back ? along : 0 }); settle(); return; }
  if (!root.classList.contains('flying')) { if (getComputedStyle(world).position === 'absolute') slide(scrollY); root.classList.add('flying'); }
  clearTimeout(lifted); root.classList.remove('landing'); if (t.to === 'home' || root.dataset.at === 'home') root.classList.add('nobar'); if (!named(t.to) || !named(t.from)) raise(false); clearing();
  if (day && dayWanted && same) { turnOver(t); return; } if (!day) { root.classList.add('lifting'); lifted = setTimeout(leave, 400); }
  t.same = same; if (!(same && !day)) scene.go(place, { day: dayWanted, along: t.to === 'home' && t.back ? along : 0 });
}
function leave() { const t = trip; if (!t || t.gone) return; t.gone = true; root.classList.remove('lifting'); t.leave(); const day = root.dataset.sky === 'day'; sky(false); light(); if (t.same) { if (!day) scene.go(PLACE[t.to], { day: dayWanted }); land(); } }
function land() {
  const t = trip; if (!t) return; clearTimeout(lifted); if (!t.gone) { t.gone = true; root.classList.remove('lifting'); t.leave(); }
  trip = null; sky(dayWanted); root.dataset.at = t.to === 'home' ? 'home' : 'page'; root.classList.remove('nobar'); if (!dayWanted) { root.classList.add('landing'); twice(() => root.classList.remove('landing')); }
  t.arrive(); room(); root.classList.remove('flying'); light(); away = false; if (named(t.to)) raise(true); home(); if (!dayWanted) clearing(innerHeight * DROP); setTimeout(() => { forget(); clearing(); }, 700);
}
function settle() { const t = trip; trip = null; veil = 1; sky(dayWanted); root.dataset.at = t.to === 'home' ? 'home' : 'page'; root.classList.remove('lifting', 'landing', 'nobar', 'flying'); picture(t.to); t.leave(); t.arrive(); room(); light(); away = false; raise(named(t.to)); home(); setTimeout(() => { forget(); clearing(); }, 60); }
// Two pages at the same place by day share a drawing, so only the words change: the line goes back up the paper and comes down again on the new ones.
function turnOver(t) {
  const t0 = performance.now(); let over = false; const step = () => {
    if (!over && trip !== t) { veil = 1; return; } const k = performance.now() - t0; if (k < 220) veil = 1 - ease(k / 220); else { if (!over) { over = true; veil = 0; land(); } veil = ease(Math.min(1, (k - 220) / 380)); } light(); if (k < 600) requestAnimationFrame(step); else { veil = 1; light(); }
  }; step();
}
const frame = () => { light(); stand(); if (!names.hidden && root.dataset.sky === 'night') shade(); if (trip && !trip.gone && root.dataset.sky === 'day' && scene.dawn < 0.02) leave(); if (waiting && scene.dawn < 0.04) { waiting = false; sky(false); light(); clearing(innerHeight * DROP); twice(() => root.classList.remove('landing')); setTimeout(() => { forget(); clearing(); }, 700); } };

/* The front page: scrolling it flies you down the Mall. */
let asked = 0; function home() {
  asked = 0; wasY = scrollY; light(); if (!scene || trip) return; if (root.dataset.at !== 'home') { clearing(); return; }
  const far = reach ||= root.scrollHeight - innerHeight; along = far > 0 ? Math.min(1, Math.max(0, scrollY / far)) : 0; scene.along(along); clearing(); const off = scrollY > innerHeight * 0.12; if (off !== away) { away = off; raise(!off); }
}
addEventListener('scroll', () => { asked ||= requestAnimationFrame(home); }, { passive: true }); addEventListener('resize', () => { forget(); edge = null; for (const m of MASTS) { m.x = -1; m.wide = m.high = 0; } stand(); home(); });

/* The hidden thing: type 1776 at night, or tap the landmark three times, and it's the Fourth of July. On the real one it starts by itself. */
const HUES = [[1, 0.1, 0.09], [1, 0.93, 0.82], [0.2, 0.4, 1], [1, 0.66, 0.26]]; let works = null, typed = '', taps = [];
async function salute() {
  if (!scene?.mall || trip || root.dataset.sky !== 'night' || site.calm() || works?.on) return; const page = PLACE[root.dataset.page], mark = { home: [0, 0, 181], test: [0, 0, 181], practice: [-1296, -22, 60], diagnostic: [2272, 38, 116], primers: [1100, 0, 60] }[page]; if (!mark) return;
  if (!works) { works = { on: true }; await scene.flightSoon; const { createFireworks } = await import('./engine/fireworks.js'); works.sky = await createFireworks(scene.mall); } works.on = true; if (page === 'home') raise(false);
  const c = scene.mall.camera, tall = 2 * Math.tan(c.fov / 2) * Math.hypot(c.x - mark[0], c.y - mark[1]), side = [Math.sin(c.yaw), -Math.cos(c.yaw)], any = (a, b) => a + Math.random() * (b - a), here = root.dataset.page; let last = -1;
  for (let k = 0; k < 13; k++) { let hue; do hue = Math.floor(Math.random() * 4); while (hue === last); last = hue; const off = any(-0.2, 0.2) * tall, big = k > 9 ? 0.13 : any(0.075, 0.11); works.sky.launch([mark[0] + side[0] * off, mark[1] + side[1] * off, mark[2] + tall * any(0.1, 0.24)], tall * big, HUES[hue], HUES[(hue + 1 + Math.floor(Math.random() * 3)) % 4], k > 9 ? 5 + (k - 10) * 0.18 : k * 0.52 + any(0, 0.2)); }
  const go = () => { if (works.sky.busy()) { scene.wake?.(); requestAnimationFrame(go); return; } works.on = false; if (here === 'home' && root.dataset.page === 'home' && !trip) raise(!away); }; go();
}
addEventListener('keydown', (e) => { if (e.key.length !== 1 || e.target.closest?.('input:not([type=radio]), textarea')) return; typed = (typed + e.key).slice(-4); if (typed === '1776') salute(); });
world.addEventListener('pointerup', (e) => { const id = root.dataset.page === 'home' ? 'test' : PLACE[root.dataset.page], p = scene?.where(id), now = performance.now(); taps = p && Math.hypot(e.offsetX - p.x, e.offsetY - p.y) < innerHeight * 0.16 ? [...taps.filter((t) => now - t < 1500), now] : []; if (taps.length === 3) { taps = []; salute(); } });

/* The site */
site = window.site = startSite({ travel });
site.on('screen', ({ page, name, index, total }) => {
  const day = !name.endsWith('Start'); $('#' + page).classList.toggle('tight', name.endsWith('Question')); if (page === root.dataset.page) tight(page); if (scene && total) scene.step(index / total); if (page !== root.dataset.page || trip || day === dayWanted) return; dayWanted = day; if (wasY > scrollY && page !== 'primers') slide(wasY - scrollY); wasY = scrollY;
  if (!scene || site.calm()) { sky(day); picture(page); scene?.go(PLACE[page], { day, cut: true }); setTimeout(clearing, 60); return; }
  scene.words?.([]); scene.go(PLACE[page], { day }); waiting = !day; if (day) { sky(true); light(); } else root.classList.add('landing');
});
site.on('arrive', () => { if (trip) land(); }); // the page only waits so long for a slow flight, and its top bar has to come with it
site.on('setting', ({ key, value }) => { if (key === 'still') scene?.still(value); });

/* The city */
const flagSpot = () => { const old = $('#small-flag'), c = old.cloneNode(); old.replaceWith(c); return c; }; // a canvas only ever takes one kind of drawing, so each new drawing gets a new one
const flat = () => { root.classList.add('flat'); picture(root.dataset.page || 'home'); flatFlag(flagSpot()); performance.mark('first-picture'); };
// A phone that runs out of memory closes the page and opens it again, over and over if nothing changes. So an open page keeps a fresh mark, and a new page that finds one knows the last try ended badly.
// Then the city is drawn with WebGL2, and if that was already the case it's the finished pictures. The marks are only for this tab and go away with it.
let crashes = 0; try {
  const S = sessionStorage, mark = () => (document.hidden ? S.removeItem('city-open') : S.setItem('city-open', Date.now())); crashes = Number(S.getItem('city-crashes')) || 0; if (Date.now() - S.getItem('city-open') < 30e3) S.setItem('city-crashes', ++crashes);
  mark(); setInterval(mark, 2000); document.addEventListener('visibilitychange', mark); addEventListener('pagehide', () => S.removeItem('city-open'));
} catch { /* nothing can be kept here, so there's nothing to tell */ }
let lives = 3; async function build() { try {
  const { createScene, modern } = await import('./scene.js'), id = root.dataset.page || 'home'; if (crashes > (modern ? 1 : 0)) throw new Error('no 3D after that');
  const s = await createScene(world, { place: PLACE[id], day: isDay(id), still: site.calm(), simple: crashes > 0, seen: $('.first').offsetHeight }); if (!s) throw new Error('no 3D here');
  s.on('arrive', () => { if (trip && !trip.same) land(); }); s.on('frame', frame); s.small(flagSpot()); scene = window.site.scene = s; root.classList.remove('flat'); root.classList.add('ready'); forget(); s.mall.device.lost?.then(() => lost(s));
  const now = root.dataset.page; if (PLACE[now] !== PLACE[id] || isDay(now) !== isDay(id)) s.go(PLACE[now], { day: isDay(now), cut: true }); dayWanted = isDay(now); tight(now); sky(dayWanted); raise(named(now)); home(); clearing(); const day = new Date(); if (day.getMonth() === 6 && day.getDate() === 4) setTimeout(salute, 9000);
} catch (e) { if (!/no 3D/.test(e.message)) console.warn(e); flat(); } }
// A graphics card can restart while the page is open: after sleep, a driver update or a new monitor. The finished picture stands in while the city is built again.
function lost(s) {
  if (!s || scene !== s) return; s.hold(true); scene = window.site.scene = null; works = null; if (trip) land(); waiting = false; veil = 1; sky(dayWanted); root.classList.remove('lifting', 'landing', 'nobar', 'flying'); flat(); raise(false); light(); if (--lives > 0) build();
}
world.addEventListener('webglcontextlost', () => lost(scene)); await build();
