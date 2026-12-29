// Draws one question: the stem, any table or chart, the options, and the notes after an answer.
import { areaById } from './areas.js';

export const ICON = {
  yes: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8.8l4 4.2L14 3.4"/></svg>',
  no: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>'
};
const LETTERS = 'ABCDE';
const BLANK = '<span class="blank"><span class="sr">blank</span></span>';
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// A stem with ____ in it is a fill-in-the-blank question.
export const stemText = (s) => (s.includes('____') ? '<span class="fill">Fill in the blank:</span> ' : '') + esc(s).replace('____', BLANK);

function lineChart(s) {
  const W = 430, H = 232, L = 24, R = 24, T = 34, B = 46, max = Math.ceil(Math.max(...s.points.map((p) => p.value)) / 20) * 20;
  const x = (i) => L + (i * (W - L - R)) / (s.points.length - 1), y = (v) => T + (H - T - B) * (1 - v / max);
  const v = s.points.map((p) => p.value), dips = (i) => (v[i - 1] ?? 999) > v[i] && (v[i + 1] ?? 999) > v[i]; // label sits below a low point
  const split = s.points.map((p) => p.label.match(/^(\S+)\s*\((.+)\)$/));
  return `<svg class="lines" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join('')}"/>${s.points.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4.5"/><text x="${x(i).toFixed(1)}" y="${(y(p.value) + (dips(i) ? 23 : -12)).toFixed(1)}">${p.value}${s.unit}</text><text class="axis" x="${x(i).toFixed(1)}" y="${H - 24}">${esc(split[i] ? split[i][1] : p.label)}</text>${split[i] ? `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 7}">${esc(split[i][2])}</text>` : ''}`).join('')}</svg>`
    + `<table class="sr"><caption>${esc(s.caption)}</caption><tbody>${s.points.map((p) => `<tr><th scope="row">${esc(p.label)}</th><td>${p.value}${s.unit}</td></tr>`).join('')}</tbody></table>`;
}

function figure(s) {
  if (!s) return '';
  if (s.type === 'passage') return `<blockquote class="fig passage"><p>${esc(s.text)}</p><cite>${esc(s.source)}</cite></blockquote>`;
  if (s.type === 'table') return `<figure class="fig"><div class="scroll"><table><caption>${esc(s.caption)}</caption><thead><tr>${s.head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div></figure>`;
  if (s.type === 'line') return `<figure class="fig"><figcaption>${esc(s.caption)}</figcaption>${lineChart(s)}</figure>`;
  const max = Math.max(...s.points.map((p) => p.value)), unit = s.unit === '%' ? '%' : '';
  return `<figure class="fig"><figcaption>${esc(s.caption)}</figcaption><div class="bars num">${s.points.map((p) => `<div><span>${esc(p.label)}</span><b>${p.value.toLocaleString('en-US')}${unit}</b><i style="width:${(p.value / max) * 100}%"></i></div>`).join('')}</div></figure>`;
}

function verdict(q, chosen, sources) {
  const right = chosen === q.answer;
  const head = right ? `${ICON.yes}Correct.` : chosen ? `${ICON.no}Not quite. The answer is ${q.answer}.` : `${ICON.no}You left this blank. The answer is ${q.answer}.`;
  const list = q.sources.map((k) => sources?.[k]).filter(Boolean);
  const note = q.sources.includes('illustrative') ? '<li>The figures were made up for this question.</li>' : '';
  return `<div class="verdict ${right ? 'right' : 'wrong'}"><h3 tabindex="-1">${head}</h3><p>${esc(q.explanation)}</p><p class="remember">${esc(q.remember)}</p>`
    + `<details class="sources"><summary>Sources and Outline</summary><ul><li>College Board Outline: ${esc(q.outline)}</li>${note}${list.map(([t, u]) => `<li><a href="${u}">${esc(t)}</a></li>`).join('')}</ul></details></div>`;
}

export function questionHtml(q, { chosen = null, open = false, name = 'answer', sources = null, where = true, bar = '' } = {}) {
  const options = q.options.map((o, i) => {
    const L = LETTERS[i];
    if (!open) return `<li role="presentation"><label class="opt"><input type="radio" name="${name}" value="${L}"${chosen === L ? ' checked' : ''}><span class="letter">${L}</span><span class="words">${esc(o.text)}</span></label></li>`;
    const isRight = L === q.answer, isMine = L === chosen;
    const tag = isRight ? `<span class="tag mark-line">${ICON.yes}${isMine ? 'Your Answer' : 'Correct Answer'}</span>` : isMine ? `<span class="tag mark-line">${ICON.no}Your Answer</span>` : '';
    return `<li><div class="opt${isRight ? ' is-right' : isMine ? ' is-wrong' : ''}"><span class="letter">${L}</span><span><span class="words">${esc(o.text)}</span></span>${tag}${o.why ? `<p class="note">${esc(o.why)}</p>` : ''}</div></li>`;
  }).join('');
  return `<div class="q${open ? ' is-open' : ''}"><div class="ask">${where ? `<p class="where">${areaById[q.area].name}</p>` : ''}<h2 class="stem" tabindex="-1" id="${name}-stem">${stemText(q.stem)}</h2>${figure(q.stimulus)}${open ? verdict(q, chosen, sources) : ''}</div>`
    + `<div><ol class="options" ${open ? '' : `role="radiogroup" aria-labelledby="${name}-stem"`}>${options}</ol></div>${bar}</div>`;
}
