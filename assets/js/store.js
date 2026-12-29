// Progress lives in this browser only. Every read and write is guarded, because
// storage can be full, blocked or empty. If it fails, progress stays in memory.

const KEY = 'clep-gov', OLD = 'hundred-seats', TRIAL = 'five', VERSION = 1, DAY = 864e5;
const fresh = () => ({ v: VERSION, answers: {}, tags: {}, missed: {}, tests: [], diagnostic: null, recall: {}, active: {}, settings: { size: 1, still: false, clock: true, contrast: false } });

let works = true;
let data = read();

function read() {
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(OLD); // OLD is the site's first name
    localStorage.setItem(KEY + '-check', '1'); localStorage.removeItem(KEY + '-check');
    return withTrial(raw ? migrate(JSON.parse(raw)) : fresh());
  } catch { works = tryStorage(); return fresh(); }
}
function tryStorage() { try { localStorage.setItem(KEY + '-check', '1'); localStorage.removeItem(KEY + '-check'); return true; } catch { return false; } }

// Brings older saved data up to the current version. Add a step here when VERSION changes.
function migrate(d) {
  if (!d || typeof d !== 'object' || !Number.isInteger(d.v) || d.v > VERSION) throw new Error('Unknown progress file');
  const base = fresh();
  return { ...base, ...d, v: VERSION, settings: { ...base.settings, ...d.settings } };
}

// While this design was being tried out, it saved under TRIAL. Anything answered there is added in once, and then that copy is removed.
function withTrial(d) {
  let t = null; try { t = JSON.parse(localStorage.getItem(TRIAL)); } catch { /* somebody else's */ }
  if (t?.v !== 1 || !t.answers || !t.own) return d;
  for (const [id, b] of Object.entries(t.answers)) { const a = d.answers[id]; d.answers[id] = a ? { tries: a.tries + b.tries, right: a.right + b.right, last: (b.at > a.at ? b : a).last, at: Math.max(a.at, b.at) } : b; }
  for (const [tag, b] of Object.entries(t.tags || {})) { const a = d.tags[tag]; d.tags[tag] = a ? { n: a.n + b.n, ids: [...new Set([...b.ids, ...a.ids])].slice(0, 6) } : b; }
  d.missed = { ...t.missed, ...d.missed }; d.recall = { ...d.recall, ...t.recall }; d.settings = { ...d.settings, ...t.settings };
  d.tests = [...d.tests, ...(t.tests || [])].sort((a, b) => a.at - b.at).slice(-20); if ((t.diagnostic?.at || 0) > (d.diagnostic?.at || 0)) d.diagnostic = t.diagnostic;
  for (const [k, v] of Object.entries(t.active || {})) d.active[k] ||= v;
  localStorage.setItem(KEY, JSON.stringify(d)); localStorage.removeItem(TRIAL); return d;
}

export const isSaved = () => works;
export const get = () => data;
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); works = true; } catch { works = false; } }
export function reset() { try { localStorage.removeItem(OLD); } catch { /* nothing saved */ } const { settings } = data; data = { ...fresh(), settings }; save(); }

// One answer, from any mode. `letter` is null when the question was left blank.
export function record(q, letter) {
  const now = Date.now(), right = letter === q.answer, a = data.answers[q.id] || { tries: 0, right: 0 };
  data.answers[q.id] = { tries: a.tries + 1, right: a.right + (right ? 1 : 0), last: right ? 1 : 0, at: now };
  const m = data.missed[q.id];
  if (right && m) {
    m.streak += 1;
    if (m.streak >= 2) delete data.missed[q.id];
    else m.due = now + (m.misses > 1 ? 7 : 3) * DAY;
  } else if (!right) {
    data.missed[q.id] = { misses: (m?.misses || 0) + 1, streak: 0, due: now };
    const tag = letter && q.options['ABCDE'.indexOf(letter)]?.tag;
    if (tag) { const t = data.tags[tag] || { n: 0, ids: [] }; data.tags[tag] = { n: t.n + 1, ids: [q.id, ...t.ids.filter((i) => i !== q.id)].slice(0, 6) }; }
  }
  return right;
}

export const missedIds = () => Object.keys(data.missed);
export const dueIds = (now = Date.now()) => missedIds().filter((id) => data.missed[id].due <= now);

export function exportText() { return JSON.stringify({ app: KEY, saved: new Date().toISOString(), data }, null, 1); }

// Checks an imported file piece by piece, so a damaged file can never break the site.
export function importText(text, known) {
  let file; try { file = JSON.parse(text); } catch { throw new Error('That is not a progress file. It should be the .json file you saved from here.'); }
  if (![KEY, OLD, TRIAL].includes(file?.app) || !file.data) throw new Error('That file did not come from this site.');
  const d = migrate(file.data), out = fresh(), num = (n) => (Number.isFinite(n) && n >= 0 ? n : 0);
  for (const [id, a] of Object.entries(d.answers || {})) if (known.has(id)) out.answers[id] = { tries: num(a.tries), right: num(a.right), last: a.last ? 1 : 0, at: num(a.at) };
  for (const [id, m] of Object.entries(d.missed || {})) if (known.has(id)) out.missed[id] = { misses: num(m.misses) || 1, streak: num(m.streak), due: num(m.due) };
  for (const [tag, t] of Object.entries(d.tags || {})) if (/^[A-Z]{2}$/.test(tag)) out.tags[tag] = { n: num(t.n), ids: (Array.isArray(t.ids) ? t.ids : []).filter((i) => known.has(i)).slice(0, 6) };
  out.tests = (Array.isArray(d.tests) ? d.tests : []).slice(-20).map((t) => ({ at: num(t.at), right: num(t.right), total: num(t.total) || 100, used: num(t.used), areas: Object.fromEntries(Object.entries(t.areas || {}).filter(([k]) => /^[a-z]+$/.test(k)).map(([k, v]) => [k, [num(v?.[0]), num(v?.[1])]])) }));
  out.settings = { size: [0, 1, 2].includes(d.settings.size) ? d.settings.size : 1, still: !!d.settings.still, clock: d.settings.clock !== false, contrast: !!d.settings.contrast };
  data = out; save();
  return Object.keys(out.answers).length;
}
