// dish.js — ⚖️ Dish-out calculator on each batch card (Ready tab, Boxes & storage): type what the cooked batch
// weighs and see the grams for each box, from its exact share of the batch (b.share).
// state.dish['<session>|<mealId>'] = { total, pot } in grams (pot = the empty pot, if it was on the scale too).
// "Served" ticks live in state.checked['dish:<session>|<mealId>|<who>|<day>|<slot>'].

const dishKey = g => `${g.session}|${g.meal.id}`;
const dishTick = (g, b) => `dish:${dishKey(g)}|${b.who}|${b.d}|${b.key}`;
// Keeps only real weights, so older or hand-written saves load
function cleanDish(x) {
  const out = {};
  Object.entries(x && typeof x === 'object' ? x : {}).forEach(([k, v]) => {
    const total = Number(v && v.total), pot = Number(v && v.pot);
    const d = { ...(total > 0 && isFinite(total) ? { total } : {}), ...(pot > 0 && isFinite(pot) ? { pot } : {}) };
    if (Object.keys(d).length) out[k] = d;
  });
  return out;
}

// Whole grams per box that add up to exactly `net`: round down, then the biggest remainders get the spare grams
function dishGrams(boxes, net) {
  const exact = boxes.map(b => b.share * net);
  const grams = exact.map(x => Math.floor(x + 1e-6));
  const spare = Math.round(net) - grams.reduce((s, g) => s + g, 0);
  exact.map((x, i) => [x - grams[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(0, spare)).forEach(([, i]) => { grams[i]++; });
  return grams;
}

// { net, grams, error } for a batch as typed; grams is null until there's a usable weight
function dishResult(g) {
  const { total = 0, pot = 0 } = state.dish[dishKey(g)] || {};
  const net = Math.round(total - pot);
  if (!total) return { net: 0, grams: null };
  if (net <= 0) return { net: 0, grams: null, error: 'The empty pot weighs as much as the total. Check both numbers.' };
  return { net, grams: dishGrams(g.boxes, net) };
}

function dishTotalsText(g) {
  const { net, grams, error } = dishResult(g);
  if (error) return `<span class="text-rose-300">⚠ ${error}</span>`;
  if (!grams) return 'Type the cooked weight to get grams for each box.';
  const left = g.boxes.reduce((s, b, i) => s + (state.checked[dishTick(g, b)] ? 0 : grams[i]), 0);
  const { pot = 0 } = state.dish[dishKey(g)];
  return `Food: <b class="text-slate-200">${fmt(net)}g</b> · left to dish out: <b class="text-slate-200">${fmt(left)}g</b>${pot ? ` (scale with pot: ${fmt(left + pot)}g)` : ''}`;
}

function dishHtml(g) {
  const key = esc(dishKey(g)), v = state.dish[dishKey(g)] || {}, { grams } = dishResult(g);
  const input = (field, label) => `
    <label class="text-[11px] text-slate-400 min-w-0">${label}
      <span class="relative block mt-0.5">
        <input type="number" min="0" step="any" inputmode="decimal" placeholder="–" value="${v[field] || ''}" data-dish="${key}" data-field="${field}"
          aria-label="${label}, ${esc(g.meal.name)}" class="w-full bg-slate-900 border border-slate-700 rounded-lg pl-2 pr-6 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-brand">
        <span class="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500">g</span>
      </span>
    </label>`;
  return `
    <div class="no-print space-y-2 pt-1" data-dish-card="${key}">
      <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">⚖️ Dish-out calculator</p>
      <div class="grid grid-cols-2 gap-2">${input('total', 'Cooked weight')}${input('pot', 'Empty pot (optional)')}</div>
      <p class="text-xs text-slate-400" data-dish-totals aria-live="polite">${dishTotalsText(g)}</p>
      <ul class="divide-y divide-slate-700/60">
        ${g.boxes.map((b, i) => {
          const tick = dishTick(g, b), done = !!state.checked[tick];
          return `
          <li><label class="flex items-center gap-2 py-1.5 text-sm cursor-pointer ${done ? 'opacity-50' : ''}">
            <input type="checkbox" data-action="toggle-check" data-id="${esc(tick)}" ${done ? 'checked' : ''} class="w-5 h-5 accent-emerald-400 shrink-0">
            <span class="flex-1 min-w-0 text-slate-200 ${done ? 'line-through' : ''}">${shortDay(b.d)} ${b.label.toLowerCase()}${esc(whoTag(b))}</span>
            <span class="text-xs text-slate-400">${sharePct(b.share)}</span>
            <b class="w-16 text-right text-brand" data-dish-grams>${grams ? `${fmt(grams[i])}g` : '–'}</b>
          </label></li>`;
        }).join('')}
      </ul>
    </div>`;
}

// While typing, only this batch's numbers redraw (a full redraw would lose the cursor)
function updateDish(el) {
  const key = el.dataset.dish, v = { ...(state.dish[key] || {}) }, n = parseFloat(el.value);
  if (n > 0) v[el.dataset.field] = n; else delete v[el.dataset.field];
  if (Object.keys(v).length) state.dish[key] = v; else delete state.dish[key];
  recordHistory(`dish-${key}-${el.dataset.field}`);
  save();
  renderHistory();
  const g = boxGroups(storagePlan().boxes).find(x => dishKey(x) === key);
  const card = el.closest('[data-dish-card]');
  if (!g || !card) return;
  const { grams } = dishResult(g);
  card.querySelector('[data-dish-totals]').innerHTML = dishTotalsText(g);
  card.querySelectorAll('[data-dish-grams]').forEach((x, i) => { x.textContent = grams ? `${fmt(grams[i])}g` : '–'; });
}
