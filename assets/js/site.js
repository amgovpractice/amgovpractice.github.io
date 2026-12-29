// Everything the site does apart from the city: pages, menu, practice, diagnostic, full test, missed questions, progress, flashcards, search and options.
// main.js starts it and hands it travel(trip), which is called when somebody goes to another page. trip = { from, to, back, first, spot, calm, leave(), arrive() }.
// Call trip.leave() when the old page should go and trip.arrive() when the new one should be there. Both are safe to call twice, and do nothing if somebody has
// already gone somewhere else. If that takes longer than `patience` ms the page arrives by itself, because nobody should wait on scenery to read.
// trip.calm means no motion is wanted. site.on(name, fn) hears about: question, answer, choose, finish, tick, menu, setting, arrive, card, screen, section.
import { AREAS, areaById } from './areas.js';
import { questionHtml, esc, ICON, stemText } from './question.js';
import * as store from './store.js';

export { AREAS, areaById, questionHtml, esc, ICON, stemText, store };
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)], root = document.documentElement;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, percent = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const TEST_SECONDS = 5400;
const QUOTA = Object.fromEntries(AREAS.map((a) => [a.id, a.count])), DIAG = { institutions: 8, liberties: 3, parties: 5, beliefs: 5, constitution: 4 }, LIVE = ['practice', 'test', 'diagnostic', 'missed', 'progress'];
const RULE = '80% and up is solid, 60 to 79 is getting there, and anything under 60 needs work. You need at least five answers in an area before it gives you a label.';
const word = ([right, n]) => { if (n < 5) return 'Not enough yet'; const p = percent(right, n); return p >= 80 ? 'Solid' : p >= 60 ? 'Getting there' : 'Needs work'; };

export function startSite({ travel = null, templates = {}, patience = 2600, dataUrl = new URL('../../data/', import.meta.url) } = {}) {
  /* Events */
  const ears = {}, on = (name, fn) => { (ears[name] ||= []).push(fn); return () => { ears[name] = ears[name].filter((f) => f !== fn); }; }, tell = (name, detail) => { for (const f of ears[name] || []) try { f(detail); } catch (e) { console.error(e); } };
  const say = (text) => { const l = $('#live'); if (!l) return; l.textContent = ''; setTimeout(() => { l.textContent = text; }, 60); };
  const wantsLess = matchMedia('(prefers-reduced-motion: reduce)'), calm = () => store.get().settings.still || wantsLess.matches;
  wantsLess.addEventListener?.('change', () => tell('setting', { key: 'still', value: calm() }));

  /* Data, loaded once and only when a page needs it */
  let bank = null, byId = {}, tags = {}, sources = {}, loading = null;
  const load = () => (loading ||= Promise.all(['questions', 'tags', 'sources'].map((f) => fetch(new URL(`${f}.json`, dataUrl)).then((r) => { if (!r.ok) throw new Error(f); return r.json(); }))).then(([q, t, s]) => { byId = Object.fromEntries(q.map((x) => [x.id, x])); tags = t; sources = s; return (bank = q); }).catch((e) => { loading = null; throw e; }));
  const inArea = (id) => bank.filter((q) => q.area === id);

  /* Settings and scores */
  function applySettings() { const { size, still, contrast } = store.get().settings; root.dataset.size = size; root.classList.toggle('still', still); root.classList.toggle('contrast', contrast); }
  function areaScores(pairs) { const out = Object.fromEntries(AREAS.map((a) => [a.id, [0, 0]])); for (const [area, right] of pairs) { out[area][1]++; if (right) out[area][0]++; } return out; }
  const latestScores = () => areaScores(bank.filter((q) => store.get().answers[q.id]).map((q) => [q.area, store.get().answers[q.id].last === 1]));
  const weakest = (scores) => [...AREAS].filter((a) => scores[a.id][1]).sort((a, b) => scores[a.id][0] / scores[a.id][1] - scores[b.id][0] / scores[b.id][1] || b.count - a.count)[0];

  /* The HTML. Any of these can be replaced through `templates`. */
  const meter = (done, total) => `<div class="meter" role="img" aria-label="${done} of ${total} done"><i style="width:${percent(done, total)}%"></i></div>`;
  const reviewHtml = (ids, picked) => `<div class="review">${ids.map((id, i) => { const q = byId[id], ok = picked[id] === q.answer; return `<details data-review="${id}" data-pick="${picked[id] || ''}"><summary class="${ok ? 'r' : 'w'}">${ok ? ICON.yes : ICON.no}<span class="num">${i + 1}</span><span><span class="sr">${ok ? 'Right: ' : picked[id] ? 'Missed: ' : 'Blank: '}</span>${stemText(q.stem)}</span></summary></details>`; }).join('')}</div>`;
  const scoresHtml = (scores) => `<dl class="scores">${AREAS.map((a) => { const [r, n] = scores[a.id]; return `<div><dt><a href="#${a.id}">${a.name}</a></dt><dd class="pc num">${n ? percent(r, n) + '%' : '–'}</dd><dd class="track" aria-hidden="true"><i style="width:${percent(r, n)}%"></i></dd><dd class="word">${n ? `${word([r, n])}, ${r} of ${n} right.` : 'Nothing yet.'}</dd></div>`; }).join('')}</dl>`;
  const TEMPLATES = {
    meter, review: reviewHtml, scores: scoresHtml, question: questionHtml,
    practiceStart: ({ rows, counts }) => `<p class="lede">Pick a topic and go. You can’t change an answer once it’s in, but you’ll see why each choice is right or wrong.</p><form id="pick-form"><fieldset class="topics"><legend class="sr">Topic</legend><ul class="pick">${rows.map((r) => `<li><label><input type="radio" name="area" value="${r.id}"${r.on ? ' checked' : ''}><b>${r.name}</b><span class="num">${r.seen ? `${r.seen} of ${r.total} answered` : plural(r.total, 'question')}</span></label></li>`).join('')}</ul></fieldset><div class="actions"><fieldset class="choice"><legend class="legend">Questions</legend>${counts.map((n, i) => `<label><input type="radio" name="count" value="${n}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('')}</fieldset><button class="button">Start</button></div></form>`,
    practiceQuestion: ({ label, q, i, n, open, choice, picked }) => `<div class="session"><p class="count num">${esc(label)}, ${i + 1} of ${n}</p><button class="link push" type="button" data-act="end">End Session</button>${T.meter(i + (open ? 1 : 0), n)}</div>${T.question(q, { chosen: open ? picked : choice, open, sources, bar: `<div class="bar dock">${open ? `<button class="button" type="button" data-act="next">${i + 1 < n ? 'Next Question' : 'See How You Did'}</button><p class="keys">Press N for next.</p>` : `<button class="button" type="button" data-act="confirm"${choice ? '' : ' disabled'}>${choice ? 'Confirm Answer' : 'Choose an Answer'}</button><p class="keys">Press A to E to choose and Enter to confirm.</p>`}</div>` })}`,
    practiceEnd: ({ label, right, done, wrong, waiting, picked }) => `<div class="score"><p class="figure num">${right}<small> of ${done.length}</small></p><div><h2 tabindex="-1">${esc(label)}</h2><p class="lede">${wrong ? `The ${wrong === 1 ? 'one' : wrong} you missed ${wrong === 1 ? 'is' : 'are'} saved so you can try ${wrong === 1 ? 'it' : 'them'} again later.` : 'Perfect score, nice.'}</p><div class="actions"><button class="button" type="button" data-act="again">Practice More</button>${waiting ? '<a href="#missed">Go to Missed Questions</a>' : ''}</div></div></div>${T.review(done, picked)}`,
    testStart: ({ last }) => `<p class="lede">100 questions in 90 minutes, with about the same topic mix as the real exam. You can skip around and mark questions to come back to.</p><p class="small">Blanks count as wrong, so guess if you have to. The timer pauses if you close the page.</p><div class="actions"><button class="button" type="button" data-act="test-go">Start the Test</button>${last ? '<button class="link" type="button" data-act="test-last">See Your Last Result</button>' : ''}</div>`,
    testQuestion: ({ q, i, n, clock, left, marked, choice }) => `<div class="test-top"><p class="clock" role="timer" aria-label="Time left"${clock ? '' : ' hidden'}>${clockText(left)}</p><button class="toggle" type="button" data-act="clock">${clock ? 'Hide Timer' : 'Show Timer'}</button><button class="toggle" type="button" data-act="mark" aria-pressed="${marked}">${marked ? 'Marked' : 'Mark'}</button><button class="toggle push" type="button" data-act="questions">All Questions</button></div><p class="where num">Question ${i + 1} of ${n}</p>${T.question(q, { chosen: choice, name: 'test', where: false, bar: `<div class="bar dock"><button class="button plain" type="button" data-act="back"${i ? '' : ' disabled'}>Back</button><button class="button" type="button" data-act="forward">${i + 1 < n ? 'Next' : 'Finish'}</button><p class="keys">Press A to E to choose, N and P to move, and M to mark.</p></div>` })}`,
    testEnd: ({ p, right, n, used, blank, low, high, timeUp, scores, weak, ids, picked }) => `<div class="score"><p class="figure num">${Math.round(p * 100)}<small>%</small></p><div><h2 tabindex="-1">${timeUp ? 'Time’s up' : 'Your Result'}</h2><p class="lede">${right} of ${n} right in ${plural(Math.max(1, Math.round(used / 60)), 'minute')}.${blank ? ` You left ${blank} blank.` : ''}</p><p>If you took another test like this you’d probably get somewhere between ${low}% and ${high}%. This isn’t a CLEP score. College Board doesn’t say how many right answers you need for a 50.</p></div></div><section class="block"><h2>By Topic</h2>${T.scores(scores)}<p class="small">${RULE}</p><div class="actions"><a class="button" href="#${weak.id}">Read the ${weak.short} Primer</a><button class="link" type="button" data-act="test-new">Take Another Test</button></div></section><section class="block"><h2>All Your Answers</h2>${T.review(ids, picked)}</section>`,
    diagStart: ({ last }) => `<p class="lede">25 questions, no timer. Don’t study for it, it’s just to see where you’re at. At the end it tells you which topic to work on first.</p><div class="actions"><button class="button" type="button" data-act="diag-go">${last ? 'Take It Again' : 'Start the Diagnostic'}</button>${last ? '<button class="link" type="button" data-act="diag-last">See Your Last Result</button>' : ''}</div>`,
    diagQuestion: ({ q, i, n, choice }) => `<div class="session"><p class="count num">Question ${i + 1} of ${n}</p>${T.meter(i, n)}</div>${T.question(q, { chosen: choice, name: 'diag', where: false, bar: `<div class="bar dock">${i ? '<button class="button plain" type="button" data-act="diag-back">Back</button>' : ''}<button class="button" type="button" data-act="diag-next">${i + 1 === n ? 'See Your Result' : choice ? 'Next' : 'Skip'}</button><p class="keys">Press A to E to choose and N for next.</p></div>` })}`,
    diagEnd: ({ right, weak, scores, ids, picked }) => `<div class="score"><p class="figure num">${right}<small> of 25</small></p><div><h2 tabindex="-1">Start With ${weak.name}</h2><p class="lede">That was your weakest topic, ${scores[weak.id][0]} out of ${scores[weak.id][1]}, and it’s ${weak.weight} of the exam. I’d read the primer and then do some practice questions on it.</p><div class="actions"><a class="button" href="#${weak.id}">Read the Primer</a><button class="link" type="button" data-area="${weak.id}">Practice This Topic</button></div></div></div><section class="block"><h2>By Topic</h2><p>It’s only 25 questions, so don’t read too much into any one of these.</p>${T.scores(scores)}</section><section class="block"><h2>All Your Answers</h2>${T.review(ids, picked)}</section>`,
    sound: null // give { on, set } here if the option has sound, and Options shows a switch for it
  };
  const T = { ...TEMPLATES, ...templates };
  // Says which screen a live page is about to show, so the world can tell an opening from a question. name is the template: practiceStart, testQuestion, diagEnd...
  for (const [page, names] of Object.entries({ practice: ['practiceStart', 'practiceQuestion', 'practiceEnd'], test: ['testStart', 'testQuestion', 'testEnd'], diagnostic: ['diagStart', 'diagQuestion', 'diagEnd'] })) for (const name of names) { const html = T[name]; T[name] = (d) => { tell('screen', { page, name, index: d.i ?? null, total: d.n ?? null }); return html(d); }; }

  /* Practice: one question, one locked answer, then the notes */
  let session = null, test = null, diag = null, recall = null, ticker = null, lastTick = 0;
  const saveSession = () => { store.get().active.practice = session; store.save(); }, hush = (id, quiet) => $(`#${id} h1`)?.classList.toggle('sr', quiet), stage = (id) => $(`#${id} .stage`);
  const top = () => { if (here) scrollTo(0, 0); };
  function startSession(ids, label) { session = { ids, label, i: 0, picked: {}, open: false, choice: null }; saveSession(); if (location.hash !== '#practice') location.hash = 'practice'; else load().then(() => drawSession('stem')); }
  function drawSession(focus) {
    const el = stage('practice'), q = byId[session.ids[session.i]], n = session.ids.length; hush('practice', true);
    el.innerHTML = T.practiceQuestion({ label: session.label, q, i: session.i, n, open: session.open, choice: session.choice, picked: session.picked[q.id] || null }); tell('question', { mode: 'practice', q, index: session.i, total: n, open: session.open });
    if (focus === 'verdict') { const h = $('.verdict h3', el); h?.focus({ preventScroll: true }); const box = h?.getBoundingClientRect(); if (box && (innerWidth < 752 || box.top < 0 || box.bottom > innerHeight - 120)) $('.verdict', el).scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); }
    else if (focus === 'stem') { $('.stem', el)?.focus({ preventScroll: true }); top(); }
  }
  function confirmAnswer() {
    if (!session?.choice || session.open) return; const q = byId[session.ids[session.i]], letter = session.choice; session.picked[q.id] = letter; session.open = true;
    const right = store.record(q, letter); saveSession(); badge(); drawSession('verdict'); say(right ? 'Right.' : `Not right. The answer is ${q.answer}.`); tell('answer', { mode: 'practice', q, letter, right, index: session.i, total: session.ids.length });
  }
  function nextQuestion() { if (!session?.open) return; if (session.i + 1 >= session.ids.length) return endSession(); session.i++; session.open = false; session.choice = null; saveSession(); drawSession('stem'); }
  function endSession() {
    const done = session.ids.filter((id) => session.picked[id]), { picked, label } = session; session = null; saveSession(); if (!done.length) return draw('practice');
    const right = done.filter((id) => picked[id] === byId[id].answer).length, el = stage('practice'); hush('practice', true);
    el.innerHTML = T.practiceEnd({ label, right, done, wrong: done.length - right, waiting: store.dueIds().length, picked }); $('h2', el)?.focus({ preventScroll: true }); top(); tell('finish', { mode: 'practice', right, total: done.length });
  }
  function practiceStart() {
    const a = store.get().answers, seen = (l) => l.filter((q) => a[q.id]).length, row = (id, name, l, on) => ({ id, name, seen: seen(l), total: l.length, on }); hush('practice', false);
    stage('practice').innerHTML = T.practiceStart({ rows: [row('mixed', 'Mix of Everything', bank, true), ...AREAS.map((x) => row(x.id, x.name, inArea(x.id)))], counts: [10, 20, 40] });
  }
  const pickQuestions = (area, count) => { const a = store.get().answers; return shuffle(area === 'mixed' ? bank : inArea(area)).sort((x, y) => (a[x.id]?.at || 0) - (a[y.id]?.at || 0)).slice(0, count).map((q) => q.id); };

  /* Full test */
  const saveTest = () => { store.get().active.test = test; store.save(); };
  const drawWeighted = (quota, avoid = []) => { const skip = new Set(avoid); return shuffle(AREAS.flatMap((a) => shuffle(inArea(a.id)).sort((x, y) => skip.has(x.id) - skip.has(y.id)).slice(0, quota[a.id]))).map((q) => q.id); };
  function testStart() { hush('test', false); stage('test').innerHTML = T.testStart({ last: !!store.get().active.lastTest }); }
  function drawTest(focus) {
    const el = stage('test'), q = byId[test.ids[test.i]], n = test.ids.length; hush('test', true);
    el.innerHTML = T.testQuestion({ q, i: test.i, n, clock: store.get().settings.clock, left: test.left, marked: test.flags.includes(q.id), choice: test.picked[q.id] || null }); tint(); tell('question', { mode: 'test', q, index: test.i, total: n }); if (focus) { $('.stem', el)?.focus({ preventScroll: true }); top(); }
  }
  function tint() { const c = $('#test .clock'); if (c) { c.textContent = clockText(test.left); c.classList.toggle('low', test.left <= 300); } tell('tick', { left: test.left, total: TEST_SECONDS }); }
  function runClock() {
    clearInterval(ticker); lastTick = Date.now();
    ticker = setInterval(() => { const now = Date.now(), before = test.left; test.left = Math.max(0, test.left - (now - lastTick) / 1000); lastTick = now; tint(); for (const m of [30, 10, 5, 1]) if (before > m * 60 && test.left <= m * 60) say(`${plural(m, 'minute')} left.`); if (Math.floor(before / 5) !== Math.floor(test.left / 5)) saveTest(); if (test.left <= 0) finishTest(true); }, 500);
  }
  function allQuestions() {
    const done = test.ids.filter((id) => test.picked[id]).length;
    openDialog(`<h2>${done} of ${test.ids.length} Answered</h2>${T.meter(done, test.ids.length)}<ol class="grid">${test.ids.map((id, i) => `<li><button type="button" data-go="${i}" class="${test.picked[id] ? 'done' : ''}${test.flags.includes(id) ? ' flag' : ''}${i === test.i ? ' here' : ''}" aria-label="Question ${i + 1}, ${test.picked[id] ? 'answered' : 'blank'}${test.flags.includes(id) ? ', marked' : ''}"${i === test.i ? ' aria-current="true"' : ''}>${i + 1}</button></li>`).join('')}</ol><p class="small">Black means answered. A folded corner means you marked it.</p><div class="actions"><button class="button" type="button" data-act="close">Back to the Test</button><button class="button plain" type="button" data-act="finish">Finish</button></div>`); $('#dialog .here')?.focus();
  }
  function askFinish() { const blank = test.ids.filter((id) => !test.picked[id]).length, marked = test.flags.length; openDialog(`<h2>Finish the Test?</h2><p class="lede">${blank ? `You still have ${blank} blank, and blanks count as wrong.` : 'You answered everything.'}${marked ? ` You also marked ${marked} to come back to.` : ''}</p><div class="actions"><button class="button" type="button" data-act="close">Keep Going</button><button class="button plain" type="button" data-act="finish-now">Finish</button></div>`); }
  function finishTest(timeUp) {
    clearInterval(ticker); $('#dialog').close(); const { ids, picked } = test, used = Math.round(TEST_SECONDS - test.left); ids.forEach((id) => store.record(byId[id], picked[id] || null));
    const areas = areaScores(ids.map((id) => [byId[id].area, picked[id] === byId[id].answer])), right = Object.values(areas).reduce((n, [r]) => n + r, 0), at = Date.now(), d = store.get();
    d.tests = [...d.tests, { at, right, total: ids.length, used, areas }].slice(-20); d.active.lastTest = { ids, picked, used, at }; d.active.test = null; test = null; store.save(); badge(); drawResult(timeUp); tell('finish', { mode: 'test', right, total: ids.length });
  }
  function drawResult(timeUp) {
    const { ids, picked, used } = store.get().active.lastTest, el = stage('test'), n = ids.length, right = ids.filter((id) => picked[id] === byId[id].answer).length, p = right / n, z = 1.96, mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n), half = (z / (1 + (z * z) / n)) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n)), scores = areaScores(ids.map((id) => [byId[id].area, picked[id] === byId[id].answer])); hush('test', true);
    el.innerHTML = T.testEnd({ p, right, n, used, blank: ids.filter((id) => !picked[id]).length, low: Math.round((mid - half) * 100), high: Math.round((mid + half) * 100), timeUp, scores, weak: weakest(scores), ids, picked }); $('h2', el)?.focus({ preventScroll: true }); top(); if (timeUp) say('Time’s up. Your result is ready.');
  }

  /* Diagnostic */
  const saveDiag = () => { store.get().active.diagnostic = diag; store.save(); };
  function diagStart() { hush('diagnostic', false); stage('diagnostic').innerHTML = T.diagStart({ last: !!store.get().diagnostic }); }
  function drawDiag(focus) { const el = stage('diagnostic'), q = byId[diag.ids[diag.i]], n = diag.ids.length; hush('diagnostic', true); el.innerHTML = T.diagQuestion({ q, i: diag.i, n, choice: diag.picked[q.id] || null }); tell('question', { mode: 'diagnostic', q, index: diag.i, total: n }); if (focus) { $('.stem', el)?.focus({ preventScroll: true }); top(); } }
  function finishDiag() { diag.ids.forEach((id) => store.record(byId[id], diag.picked[id] || null)); store.get().diagnostic = { ids: diag.ids, picked: diag.picked, at: Date.now() }; diag = null; saveDiag(); badge(); drawDiagResult(); }
  function drawDiagResult() { const { ids, picked } = store.get().diagnostic, el = stage('diagnostic'), scores = areaScores(ids.map((id) => [byId[id].area, picked[id] === byId[id].answer])), right = Object.values(scores).reduce((n, [r]) => n + r, 0); hush('diagnostic', true); el.innerHTML = T.diagEnd({ right, weak: weakest(scores), scores, ids, picked }); $('h2', el)?.focus({ preventScroll: true }); top(); tell('finish', { mode: 'diagnostic', right, total: ids.length, scores }); }

  /* Missed questions and progress */
  function drawMissed() {
    const all = store.missedIds().filter((id) => byId[id]), due = store.dueIds().filter((id) => byId[id]), el = stage('missed');
    if (!all.length) { el.innerHTML = '<p class="empty">Nothing here yet. Any question you miss gets saved here so you can try it again.</p><div class="actions"><a class="button" href="#practice">Go Practice</a></div>'; return; }
    const next = Math.min(...all.filter((id) => !due.includes(id)).map((id) => store.get().missed[id].due)), day = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    el.innerHTML = `<p class="lede">${due.length ? `You have ${plural(due.length, 'question')} to redo.` : `Nothing to redo right now. The next one comes back ${day.format(next)}.`} Once you get one right it comes back a few days later, and if you get it right again it’s gone for good.</p><div class="actions">${due.length ? `<button class="button" type="button" data-act="redo">Redo ${due.length > 20 ? '20 of Them' : due.length === 1 ? 'It' : 'Them'}</button>` : '<button class="button plain" type="button" data-act="redo-early">Redo Them Now Anyway</button>'}</div><section class="block"><h2>Saved Questions</h2><ul class="saved">${all.map((id) => { const m = store.get().missed[id]; return `<li><p>${stemText(byId[id].stem)}</p><p class="small">${areaById[byId[id].area].name}. Missed ${m.misses === 1 ? 'once' : m.misses === 2 ? 'twice' : m.misses + ' times'}${m.streak ? ', right once since' : ''}.</p></li>`; }).join('')}</ul></section>`;
  }
  function drawProgress() {
    const d = store.get(), scores = latestScores(), seen = Object.keys(d.answers).length, right = Object.values(scores).reduce((n, [r]) => n + r, 0), top4 = Object.entries(d.tags).filter(([t]) => tags[t]).sort((a, b) => b[1].n - a[1].n).slice(0, 4), date = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }), where = (t) => (t === 'reference' ? 'Look It Up in the Reference' : `Read the ${areaById[t].short} Primer`);
    stage('progress').innerHTML = `${seen ? `<div class="score"><p class="figure num">${percent(right, seen)}<small>%</small></p><div><p class="lede">You’ve answered ${seen} of the ${bank.length} questions and got ${right} right.</p>${T.meter(seen, bank.length)}</div></div>` : '<p class="empty">You haven’t answered anything yet. Take the diagnostic and your scores will show up here.</p><div class="actions"><a class="button" href="#diagnostic">Take the Diagnostic</a></div>'}<section class="block"><h2>By Topic</h2><p>This uses your most recent answer to each question. ${RULE}</p>${T.scores(scores)}</section><section class="block"><h2>Mistakes You Keep Making</h2>${top4.length ? `<ul class="patterns">${top4.map(([t, v]) => `<li><div><h3>${tags[t][0]}</h3><p class="small">${plural(v.n, 'time')}</p></div><div><p>${tags[t][1]}</p><p class="links"><a href="#${tags[t][2]}">${where(tags[t][2])}</a><button class="link" type="button" data-tag="${t}">Redo ${v.ids.length === 1 ? 'That Question' : `Those ${v.ids.length} Questions`}</button></p></div></li>`).join('')}</ul>` : '<p>Nothing yet. After you miss a few questions, this shows what they have in common.</p>'}</section>${d.tests.length ? `<section class="block"><h2>Full Tests</h2><div class="scroll" tabindex="0" role="region" aria-label="Full tests"><table><thead><tr><th scope="col">Date</th><th scope="col">Score</th><th scope="col">Time Used</th></tr></thead><tbody>${[...d.tests].reverse().map((t) => `<tr><td>${date.format(t.at)}</td><td>${percent(t.right, t.total)}%</td><td>${plural(Math.max(1, Math.round(t.used / 60)), 'minute')}</td></tr>`).join('')}</tbody></table></div></section>` : ''}<section class="block"><h2>Saving Your Progress</h2><p>There’s no account, so your progress is only saved in this browser. If you clear your browser data or switch devices it won’t be there, unless you save a copy first.</p><div class="actions"><button class="button" type="button" data-act="export">Save a Copy</button><button class="button plain" type="button" data-act="import">Load a Copy</button><button class="link" type="button" data-act="reset">Erase Everything</button></div><p class="message" role="status"></p></section>`;
  }
  const openExport = () => openDialog(`<h2>Save a Copy</h2><p>Save the file or copy the text. You can load either one later.</p><textarea id="export-text" readonly aria-label="Your progress as text">${esc(store.exportText())}</textarea><p class="message" role="status"></p><div class="actions"><button class="button" type="button" data-act="download">Save as a File</button><button class="button plain" type="button" data-act="copy">Copy the Text</button><button class="link" type="button" data-act="close">Close</button></div>`);
  const openImport = () => openDialog('<h2>Load a Copy</h2><p>This replaces whatever progress is saved here now.</p><p><label for="import-file">Choose the file you saved</label><br><input type="file" id="import-file" accept=".json,application/json"></p><p><label for="import-text">Or paste the text</label></p><textarea id="import-text" spellcheck="false"></textarea><p class="message" role="alert"></p><div class="actions"><button class="button" type="button" data-act="import-go">Load It</button><button class="link" type="button" data-act="close">Cancel</button></div>');
  function runImport(text) { try { const n = store.importText(text, new Set(bank.map((q) => q.id))); $('#dialog').close(); session = test = diag = null; applySettings(); badge(); drawProgress(); $('#progress .message').textContent = `Loaded. ${plural(n, 'answered question')} restored.`; } catch (e) { $('#dialog .message').textContent = e.message; } }

  /* Reference search and flashcards */
  const entries = () => $$('#reference .entries > div').map((d) => ({ kind: d.parentElement.dataset.kind, name: d.dataset.name, meta: d.dataset.meta, what: $('dd', d).textContent, why: $$('dd', d)[1].textContent }));
  function search(v) { const words = v.toLowerCase().split(/\s+/).filter(Boolean); let n = 0; $$('#reference .entries').forEach((l) => { let some = 0; $$(':scope > div', l).forEach((d) => { const hit = words.every((w) => d.textContent.toLowerCase().includes(w)); d.hidden = !hit; if (hit) some++; }); n += some; l.closest('section').hidden = !some; }); $('#found').textContent = !words.length ? '' : n ? `${plural(n, 'match', 'matches')}` : 'No match. Try a shorter word, or part of a name.'; }
  const ASK = { cases: 'What did the Court decide?', acts: 'What did this law do?', amendments: 'What does it protect or change?', clauses: 'What does it do?' };
  function recallStart(kind) { recall = { kind, list: shuffle(entries().filter((e) => kind === 'all' || e.kind === kind)).sort((a, b) => (store.get().recall[a.name] || 0) - (store.get().recall[b.name] || 0)), i: 0, open: false }; drawRecall(true); }
  function drawRecall(focus) {
    const el = stage('recall'), e = recall.list[recall.i], known = entries().filter((x) => store.get().recall[x.name] === 1).length, sets = `<fieldset class="choice" id="recall-sets"><legend class="sr">Which list?</legend>${[['all', 'Everything'], ['cases', 'Cases'], ['acts', 'Laws'], ['amendments', 'Amendments'], ['clauses', 'Clauses']].map(([v, t]) => `<label><input type="radio" name="set" value="${v}"${recall.kind === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`;
    if (!e) { el.innerHTML = `${sets}<p class="empty" tabindex="-1">That’s all of them. You know ${known} out of ${entries().length}.</p><div class="actions"><button class="button" type="button" data-act="recall-again">Go Again</button><a href="#reference">Back to the Reference</a></div>`; $('.empty', el).focus(); return; }
    el.innerHTML = `${sets}<div class="card"><p class="where num">${recall.i + 1} of ${recall.list.length}. ${ASK[e.kind]}</p><h2 tabindex="-1">${esc(e.name)}</h2>${recall.open ? `<div class="answer"><p>${esc(e.what)}</p><p class="more">${esc(e.why)}</p><p class="small">${esc(e.meta)}</p></div>` : ''}</div><div class="bar dock">${recall.open ? '<button class="button" type="button" data-act="knew">I Knew It</button><button class="button plain" type="button" data-act="not-yet">Not Yet</button>' : '<button class="button" type="button" data-act="reveal">Show the Answer</button>'}<p class="keys">This doesn’t affect your scores.</p></div>`; tell('card', { entry: e, open: recall.open, index: recall.i, total: recall.list.length }); if (focus && here === 'recall') $('h2', el).focus({ preventScroll: true });
  }
  function mark(knew) { const e = recall.list[recall.i]; store.get().recall[e.name] = knew ? 1 : 0; store.save(); if (!knew && !e.again) recall.list.push({ ...e, again: true }); recall.i++; recall.open = false; drawRecall(true); }

  /* Options */
  function drawOptions() {
    const s = store.get().settings, yes = (k, on, label) => `<button class="button plain" type="button" role="switch" aria-checked="${on}" aria-label="${label}" data-set="${k}">${on ? 'On' : 'Off'}</button>`, row = (title, note, control) => `<div class="setting"><div><h2>${title}</h2><p>${note}</p></div>${control}</div>`;
    stage('options').innerHTML = `<div class="settings">${row('Text Size', 'For the whole site.', `<fieldset class="choice" id="sizes"><legend class="sr">Text Size</legend>${['Small', 'Medium', 'Large'].map((t, i) => `<label><input type="radio" name="size" value="${i}"${s.size === i ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`)}${row('Show the Timer on the Full Test', 'You can hide it during the test too.', yes('clock', s.clock, 'Show the Timer on the Full Test'))}${row('Higher Contrast', 'Darker text and lines.', yes('contrast', s.contrast, 'Higher Contrast'))}${row('Turn Off Animations', 'Stops the flag and everything else that moves.', yes('still', s.still, 'Turn Off Animations'))}${T.sound ? row('Sound', 'It starts off.', yes('sound', T.sound.on, 'Sound')) : ''}</div>`;
  }

  /* Dialog, menu, badge, front page */
  function openDialog(html) { const d = $('#dialog'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
  const openMenu = (open) => { const m = $('#menu'); if (!m || m.hidden === !open) return; m.hidden = !open; const b = $('.menu-button'); b?.setAttribute('aria-expanded', open); if (b) b.textContent = open ? 'Close' : 'Menu'; tell('menu', { open }); };
  function badge() { const n = store.dueIds().length; $$('[data-missed]').forEach((e) => { const b = $('b', e) || e; b.textContent = n ? `Missed Questions (${n})` : 'Missed Questions'; }); }
  function drawHome() { const d = store.get(), go = $('#start'), next = d.active.test ? ['#test', 'Finish Your Test'] : d.active.diagnostic ? ['#diagnostic', 'Finish the Diagnostic'] : d.active.practice ? ['#practice', 'Keep Practicing'] : d.diagnostic ? ['#practice', 'Practice'] : ['#diagnostic', 'Take the Diagnostic Now']; if (go) { go.href = next[0]; const t = $('[data-start]', go) || go; t.textContent = next[1]; } }

  /* Pages */
  const places = {}; let here = null, showing = null, trip = null, turn = 0, step = 0;
  // Every entry in the browser's history gets a number, because clicking a link and pressing Back look the same to the page otherwise.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const direction = () => { const n = history.state?.nth; if (n == null) { history.replaceState({ ...history.state, nth: ++step }, ''); return 'new'; } const way = n < step ? 'back' : n > step ? 'forward' : 'new'; step = n; return way; };
  async function draw(id) {
    if (LIVE.includes(id) && !bank) { const el = stage(id); el.innerHTML = '<p class="lede">Loading the questions…</p>'; try { await load(); } catch { el.innerHTML = '<p class="empty">The questions didn’t load. Check your connection and try again.</p><div class="actions"><button class="button" type="button" data-act="retry">Try Again</button></div>'; return; } }
    const a = store.get().active, whole = (s) => (s && s.ids.every((i) => byId[i]) ? s : null);
    if (id === 'home') drawHome(); if (id === 'practice') { session = whole(session || a.practice); session ? drawSession() : practiceStart(); } if (id === 'test') { test = whole(test || a.test); if (test) { drawTest(); runClock(); } else testStart(); }
    if (id === 'diagnostic') { diag = whole(diag || a.diagnostic); diag ? drawDiag() : diagStart(); } if (id === 'missed') drawMissed(); if (id === 'progress') drawProgress(); if (id === 'recall') recall ? drawRecall() : recallStart('all'); if (id === 'options') drawOptions();
  }
  const locate = () => { const hash = decodeURIComponent(location.hash.slice(1)) || 'home', spot = document.getElementById(hash); return { spot, id: spot?.closest('.view')?.id || 'home' }; };
  async function show() {
    const { spot, id } = locate(), first = here === null, way = direction(), back = way === 'back'; if (showing) places[showing] = scrollY;
    if (!first && id === here) { if (!trip && spot && spot.id !== id) spot.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); return; }
    const from = here, mine = ++turn, late = () => mine !== turn; here = id; if (id !== 'test') clearInterval(ticker); if ($('#dialog')?.open) $('#dialog').close(); openMenu(false);
    $$('a[href^="#"]').forEach((l) => { if (l.closest('.links, .menu')) l.hash === '#' + id ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current'); });
    const name = $(`#${id}`).dataset.title; document.title = name ? `${name} | CLEP American Government` : root.dataset.title; root.dataset.page = id; if (from) root.dataset.from = from;
    const ready = draw(id).catch((e) => console.error(e)); let left = false, arrived = false, timer = 0;
    const leave = () => { if (left || late()) return; left = true; $$('.view.on').forEach((v) => { if (v.id !== id) v.classList.remove('on'); }); showing = null; };
    const arrive = async () => {
      if (arrived || late()) return; arrived = true; clearTimeout(timer); leave(); const v = $(`#${id}`); v.inert = false; v.classList.add('on'); showing = id; trip = null; root.removeAttribute('data-moving');
      if (!first) { scrollTo(0, way === 'new' ? 0 : places[id] || 0); (id === 'home' ? $('#home h1') : $('h1', v))?.focus({ preventScroll: true }); } if (spot && spot.id !== id) spot.scrollIntoView(); spy(); await ready; if (!late()) tell('arrive', { id, from, back, first });
    };
    $$('.view.on').forEach((v) => { v.inert = v.id !== id; }); if (first || !travel) { if (travel) { trip = { from, to: id, back, first, spot, calm: calm(), leave, arrive }; travel(trip); } await arrive(); return; }
    root.dataset.moving = ''; trip = { from, to: id, back, first, spot, calm: calm(), leave, arrive }; timer = setTimeout(arrive, calm() ? 50 : patience); try { travel(trip); } catch (e) { console.error(e); arrive(); }
  }
  addEventListener('hashchange', show);

  /* Mark the section being read in the side list */
  let spying = 0;
  function spy() {
    spying = 0; const page = $('.view.on .read'); if (!page || !$('.aside', page)) return; const heads = $$('.prose h2', page); if (!heads.length) return; const end = innerHeight + scrollY >= root.scrollHeight - 4, now = end ? heads.at(-1) : heads.filter((h) => h.getBoundingClientRect().top < Math.max(140, innerHeight * 0.2)).at(-1) || heads[0];
    $$('.aside a', page).forEach((l) => { const is = l.hash === '#' + now.id; if (is === l.hasAttribute('aria-current')) return; if (!is) { l.removeAttribute('aria-current'); return; } l.setAttribute('aria-current', 'true'); tell('section', { id: now.id }); const nav = l.parentElement; if (l.offsetTop < nav.scrollTop || l.offsetTop + l.offsetHeight > nav.scrollTop + nav.clientHeight) nav.scrollTop = l.offsetTop - nav.clientHeight / 2; });
  }
  addEventListener('scroll', () => { spying ||= requestAnimationFrame(spy); }, { passive: true }); addEventListener('resize', spy);

  /* Clicks, keys and forms */
  const ACT = {
    confirm: confirmAnswer, next: nextQuestion, end: endSession, again: () => draw('practice').then(top), retry: () => draw(here),
    'test-go': () => { test = { ids: drawWeighted(QUOTA, store.get().active.lastTest?.ids), i: 0, picked: {}, flags: [], left: TEST_SECONDS }; saveTest(); drawTest(true); runClock(); }, 'test-last': () => drawResult(false), 'test-new': () => { testStart(); top(); },
    clock: () => { const s = store.get().settings; s.clock = !s.clock; store.save(); drawTest(); $('[data-act=clock]').focus(); }, mark: () => { const id = test.ids[test.i]; test.flags = test.flags.includes(id) ? test.flags.filter((x) => x !== id) : [...test.flags, id]; saveTest(); drawTest(); $('[data-act=mark]').focus(); },
    questions: allQuestions, back: () => { if (test.i) { test.i--; saveTest(); drawTest(true); } }, forward: () => { if (test.i + 1 < test.ids.length) { test.i++; saveTest(); drawTest(true); } else askFinish(); }, finish: askFinish, 'finish-now': () => finishTest(false), close: () => $('#dialog').close(),
    'diag-go': () => { diag = { ids: drawWeighted(DIAG), i: 0, picked: {} }; saveDiag(); drawDiag(true); }, 'diag-last': drawDiagResult, 'diag-back': () => { diag.i--; saveDiag(); drawDiag(true); }, 'diag-next': () => { const q = byId[diag.ids[diag.i]]; tell('answer', { mode: 'diagnostic', q, letter: diag.picked[q.id] || null, right: null, index: diag.i, total: diag.ids.length }); if (diag.i + 1 < diag.ids.length) { diag.i++; saveDiag(); drawDiag(true); } else finishDiag(); },
    redo: () => startSession(shuffle(store.dueIds()).slice(0, 20), 'Missed Questions'), 'redo-early': () => startSession(shuffle(store.missedIds()).slice(0, 20), 'Missed Questions'), export: openExport, import: openImport, 'import-go': async () => { const f = $('#import-file').files[0]; runImport(f ? await f.text() : $('#import-text').value); },
    copy: async () => { const t = $('#export-text'); try { await navigator.clipboard.writeText(t.value); } catch { t.select(); document.execCommand?.('copy'); } $('#dialog .message').textContent = 'Copied.'; }, download: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' })); a.download = 'clep-gov-progress.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); $('#dialog .message').textContent = 'If no file appeared, copy the text instead.'; },
    reset: () => openDialog('<h2>Erase Everything?</h2><p class="lede">This deletes all your answers and scores, and you can’t get them back.</p><div class="actions"><button class="button" type="button" data-act="close">Keep My Progress</button><button class="button plain" type="button" data-act="reset-now">Erase It</button></div>'), 'reset-now': () => { store.reset(); session = test = diag = recall = null; $('#dialog').close(); badge(); drawProgress(); top(); say('Everything was erased.'); },
    reveal: () => { recall.open = true; drawRecall(); $('[data-act=knew]').focus(); }, knew: () => mark(true), 'not-yet': () => mark(false), 'recall-again': () => recallStart(recall.kind), menu: () => { const open = $('#menu').hidden; openMenu(open); if (open) $('#menu a').focus({ preventScroll: true }); }
  };
  document.addEventListener('toggle', (e) => { const d = e.target; if (!d.matches?.('details[data-review]') || !d.open || d.children.length > 1) return; d.insertAdjacentHTML('beforeend', T.question(byId[d.dataset.review], { open: true, chosen: d.dataset.pick || null, name: 'r-' + d.dataset.review, sources })); }, true);
  document.addEventListener('click', (e) => {
    if ($('#menu') && !$('#menu').hidden && (e.target.closest('#menu a') || !e.target.closest('#menu, .menu-button'))) openMenu(false);
    const jump = e.target.closest('a[data-jump], a[data-skip]'); if (jump) { e.preventDefault(); const t = $(jump.hash === '#main' && showing ? `#${showing} h1` : jump.hash) || $(jump.hash); t.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); if (jump.matches('[data-skip]')) { t.tabIndex = -1; t.focus({ preventScroll: true }); } return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act) ACT[b.dataset.act]?.(); else if (b.dataset.go) { test.i = Number(b.dataset.go); saveTest(); $('#dialog').close(); drawTest(true); } else if (b.dataset.area) load().then(() => startSession(pickQuestions(b.dataset.area, 10), areaById[b.dataset.area].name)); else if (b.dataset.tag) startSession([...store.get().tags[b.dataset.tag].ids], tags[b.dataset.tag][0]);
    else if (b.dataset.set === 'sound') { T.sound?.set(!T.sound.on); drawOptions(); $('[data-set=sound]').focus(); } else if (b.dataset.set) { const s = store.get().settings, k = b.dataset.set; s[k] = !s[k]; store.save(); applySettings(); drawOptions(); $(`[data-set=${k}]`).focus(); tell('setting', { key: k, value: k === 'still' ? calm() : s[k] }); }
  });
  document.addEventListener('submit', (e) => { if (e.target.id !== 'pick-form') return; e.preventDefault(); const f = new FormData(e.target), area = f.get('area'); startSession(pickQuestions(area, Number(f.get('count'))), area === 'mixed' ? 'Mixed Practice' : areaById[area].name); });
  function choose(letter) {
    if (here === 'practice' && session && !session.open) { session.choice = letter; const b = $('#practice [data-act=confirm]'); if (b) { b.disabled = false; b.textContent = 'Confirm Answer'; } tell('choose', { mode: 'practice', q: byId[session.ids[session.i]], letter }); }
    if (here === 'test' && test) { const id = test.ids[test.i]; test.picked[id] = letter; saveTest(); tell('choose', { mode: 'test', q: byId[id], letter }); }
    if (here === 'diagnostic' && diag) { const id = diag.ids[diag.i]; diag.picked[id] = letter; saveDiag(); const b = $('#diagnostic [data-act=diag-next]'); if (b?.textContent === 'Skip') b.textContent = 'Next'; tell('choose', { mode: 'diagnostic', q: byId[id], letter }); }
  }
  document.addEventListener('change', (e) => { const t = e.target; if (['answer', 'test', 'diag'].includes(t.name)) choose(t.value); if (t.name === 'set') { recallStart(t.value); $(`#recall-sets input[value=${t.value}]`)?.focus({ preventScroll: true }); } if (t.name === 'size') { store.get().settings.size = Number(t.value); store.save(); applySettings(); tell('setting', { key: 'size', value: Number(t.value) }); } });
  document.addEventListener('input', (e) => { if (e.target.id === 'search') search(e.target.value); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#menu') && !$('#menu').hidden) { openMenu(false); $('.menu-button').focus(); }
    if (e.ctrlKey || e.metaKey || e.altKey || $('#dialog')?.open || (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'radio')) return;
    const key = e.key.toUpperCase(), onButton = e.target.closest?.('button, a, summary'), v = $(`#${here}`), pick = key.length === 1 && 'ABCDE'.includes(key) && here !== 'home' && $(`.options input[value=${key}]`, v);
    if (pick) { pick.checked = true; pick.focus({ preventScroll: true }); choose(key); return e.preventDefault(); }
    if (here === 'practice' && session) { if (key === 'ENTER' && !onButton) { session.open ? nextQuestion() : confirmAnswer(); e.preventDefault(); } else if (key === 'N') nextQuestion(); }
    if (here === 'test' && test) { if (key === 'N') ACT.forward(); if (key === 'M') ACT.mark(); if (key === 'P') ACT.back(); } if (here === 'diagnostic' && diag && (key === 'N' || (key === 'ENTER' && !onButton))) ACT['diag-next']();
  });
  addEventListener('pagehide', () => { if (test) saveTest(); });

  // Report a Mistake only shows when there's somewhere to send it: the address in the report-url tag, or this site's own page on GitHub.
  function reportLinks() {
    const set = $('meta[name=report-url]')?.content, m = location.hostname.match(/^(.+)\.github\.io$/), repo = location.pathname.split('/')[1];
    const url = set || (m ? `https://github.com/${m[1]}/${repo && !repo.includes('.') ? repo : location.hostname}/issues/new` : ''); if (url) $$('[data-report]').forEach((a) => { a.href = url; a.hidden = false; });
  }

  applySettings(); badge(); reportLinks(); if (!store.isSaved() && $('#storage-warning')) $('#storage-warning').hidden = false;
  const site = { on, load, calm, say, store, areas: AREAS, go: (id) => { location.hash = id === 'home' ? '' : id; }, get here() { return here; }, get moving() { return !!trip; }, get bank() { return bank; }, get counts() { return bank && Object.fromEntries(AREAS.map((a) => [a.id, inArea(a.id).length])); }, get test() { return test; }, get session() { return session; }, get diagnostic() { return diag; }, openMenu, redraw: () => draw(here) };
  site.started = show(); return site;
}
