// render-stock.js — Step 5, At home: how much of each food on the shopping list is already in the house.
// Stored in state.stock as { foodId: grams } and taken off the shopping list (shopLists in text-export.js).

// Counted foods (eggs, apples) are entered as a count; everything else in grams
const countUnit = f => { const m = meta(f); return m.unitGrams > 0 ? { grams: m.unitGrams, word: m.unit || 'item' } : null; };
// "≈ 27 bananas": what the week needs, rounded up to whole ones
function unitHint(f, grams) {
  const u = countUnit(f);
  return u && grams > 0 ? `≈ ${plural(Math.ceil(grams / u.grams - 0.05), u.word)}` : '';
}

// The right-hand status for one food: covered, partly covered, or the whole amount still to buy
function stockStatus(f) {
  const have = haveOf(f), left = Math.max(0, f.grams - have);
  if (!left) return '<span class="text-emerald-400 font-semibold">✓ Got enough</span>';
  const b = buyInfo({ ...f, grams: left });
  return `<span class="${have ? 'text-amber-300' : 'text-slate-300'}">Buy <b>${fmtWeight(left)}</b>${b.text ? ` <span class="text-slate-400">· ${b.text}</span>` : ''}</span>`;
}

function renderStockSummary() {
  const need = state.foods.filter(f => f.grams > 0);
  const covered = need.filter(f => haveOf(f) >= f.grams).length;
  const partly = need.filter(f => haveOf(f) > 0 && haveOf(f) < f.grams).length;
  const shop = shopCost();
  $('stock-summary').innerHTML = need.length ? `
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="p-2 rounded-lg bg-emerald-950/30 border border-emerald-800/50"><div class="text-lg font-bold text-emerald-400">${covered}</div><div class="text-[11px] text-slate-400">got enough</div></div>
      <div class="p-2 rounded-lg bg-amber-950/30 border border-amber-800/50"><div class="text-lg font-bold text-amber-300">${partly}</div><div class="text-[11px] text-slate-400">got some</div></div>
      <div class="p-2 rounded-lg bg-slate-900/60 border border-slate-700/50"><div class="text-lg font-bold text-slate-100">${need.length - covered}</div><div class="text-[11px] text-slate-400">to buy${shop.priced ? ` · ≈ ${money(shop.total)}` : ''}</div></div>
    </div>` : '';
}

function renderStock() {
  renderUseUp();
  renderStockSummary();
  const need = state.foods.filter(f => f.grams > 0);
  if (!need.length) {
    $('stock-list').innerHTML = `<div class="bg-slate-800 p-5 rounded-xl border border-slate-700">${emptyNote('Plan your week in step 4 first. The foods it needs show up here.')}</div>`;
    return;
  }
  $('stock-list').innerHTML = byAisle(need).map(([label, foods]) => `
    <div class="bg-slate-800 p-4 rounded-xl border border-slate-700 shadow-md">
      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">${label}</h3>
      <ul class="divide-y divide-slate-700/60">
        ${foods.map(f => {
          const have = haveOf(f), u = countUnit(f);
          const shown = have ? (u ? Math.round(have / u.grams * 10) / 10 : have) : '';
          return `
          <li class="py-2.5 grid grid-cols-1 sm:grid-cols-[1fr_auto_12rem] items-center gap-x-4 gap-y-1.5">
            <div class="min-w-0">
              <b class="text-slate-100">${esc(f.name)}</b> ${seasonPill(f)}
              <span class="block text-xs text-slate-400">Week needs ${fmtWeight(f.grams)}${unitHint(f, f.grams) ? ` (${unitHint(f, f.grams)})` : ''}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <label class="text-xs text-slate-400" for="stock-${f.id}">Have</label>
              <input id="stock-${f.id}" type="number" min="0" step="${u ? 'any' : 1}" inputmode="decimal" value="${shown}" placeholder="–" data-stock="${f.id}"${u ? ` data-unit-grams="${u.grams}"` : ''}
                class="w-20 bg-slate-900 border ${have >= f.grams ? 'border-emerald-700' : have ? 'border-amber-700' : 'border-slate-700'} rounded-lg px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-brand">
              <span class="w-16 text-xs text-slate-400 truncate" title="${u ? esc(u.word) + 's' : 'grams'}">${u ? esc(pluralLabel(u.word)) : 'g'}</span>
              <button data-action="stock-all" data-id="${f.id}" title="I've got at least ${fmtWeight(f.grams)}" class="text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 py-1.5 px-2.5 rounded-lg border border-slate-600 transition-colors">All</button>
            </div>
            <div class="text-xs sm:text-right" data-stock-status="${f.id}">${stockStatus(f)}</div>
          </li>`;
        }).join('')}
      </ul>
    </div>`).join('');
}

// Food ids from data attributes are strings; imported foods may have number ids
const stockFood = id => state.foods.find(f => String(f.id) === String(id));

// While typing, only this row and the totals redraw (a full redraw would lose the cursor)
function updateStockRow(id) {
  const f = stockFood(id);
  if (!f) return;
  const status = document.querySelector(`[data-stock-status="${id}"]`);
  if (status) status.innerHTML = stockStatus(f);
  const useUp = document.querySelector(`[data-useup-status="${id}"]`);
  if (useUp) useUp.innerHTML = useUpStatus(f);
  const input = $(`stock-${id}`);
  if (input) {
    input.classList.remove('border-emerald-700', 'border-amber-700', 'border-slate-700');
    input.classList.add(haveOf(f) >= f.grams ? 'border-emerald-700' : haveOf(f) ? 'border-amber-700' : 'border-slate-700');
  }
  renderStockSummary();
}

// --- 🥬 Use it up: fresh food already in the house, which Auto-fill favours meals for (budget.js, useUpBonus) ---
let useUpPicked = null; // food id picked in the search box, waiting for Add

// How much of it the plan uses
function useUpStatus(f) {
  const have = haveOf(f), used = Math.min(have, f.grams);
  if (!f.grams) return '<span class="text-amber-300">Not in the plan yet — press Auto-fill on the Week tab</span>';
  if (used >= have) return '<span class="text-emerald-400 font-semibold">✓ All used this week</span>';
  return `<span class="text-amber-300">Plan uses ${fmtWeight(used)} · <b>${fmtWeight(have - used)}</b> left over</span>`;
}

function renderUseUp() {
  const foods = useUpFoods();
  const fresh = state.foods.filter(isPerishable);
  $('use-up').innerHTML = `
    <div class="bg-slate-800 p-4 rounded-xl border border-emerald-800/50 shadow-md space-y-3">
      <div>
        <h3 class="text-sm font-bold uppercase tracking-wider text-slate-400">🥬 Use it up <span class="normal-case font-normal">· fresh food you already have</span></h3>
        <p class="text-xs text-slate-400 mt-1">Got veg, meat, fish or dairy that needs eating? Add it here and Auto-fill, 🎲 and the meal picker favour meals that use it, so it doesn't go to waste. Only perishable foods are listed (produce, meat &amp; fish, dairy, or anything marked short-life).</p>
      </div>
      ${fresh.length ? `
      <div class="flex flex-wrap gap-2 items-center">
        <div class="relative flex-1 min-w-[12rem]">
          <input type="search" id="use-up-search" autocomplete="off" spellcheck="false" placeholder="🔍 Find a fresh food" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="use-up-results"
            aria-label="Fresh food to use up" class="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand">
          <ul id="use-up-results" role="listbox" class="hidden absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-slate-900 border border-slate-600 rounded-lg shadow-xl"></ul>
        </div>
        <label class="flex items-center gap-1.5 text-xs text-slate-400">
          <input type="number" id="use-up-grams" min="0" step="any" inputmode="decimal" placeholder="300" aria-label="How much you have"
            class="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-sm text-slate-100 focus:outline-none focus:border-brand">
          <span id="use-up-unit" class="w-14 truncate">g</span>
        </label>
        <button data-action="use-up-add" class="text-xs bg-brand hover:bg-emerald-300 text-slate-950 font-bold py-2 px-3 rounded-lg transition-colors">+ Add</button>
      </div>` : emptyNote('No fresh foods in your pantry yet. Give foods an aisle of produce, meat &amp; fish or dairy in step 2.')}
      ${foods.length ? `
      <ul class="divide-y divide-slate-700/60">
        ${foods.map(f => {
          const have = haveOf(f), u = countUnit(f);
          return `
          <li class="py-2 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_14rem] items-center gap-x-3 gap-y-1">
            <div class="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1"><b class="text-slate-100 min-w-0 max-w-full truncate">${esc(f.name)}</b>${seasonPill(f)}</div>
            <div class="flex items-center gap-1.5">
              <input type="number" min="0" step="${u ? 'any' : 1}" inputmode="decimal" value="${u ? Math.round(have / u.grams * 10) / 10 : have}" data-stock="${f.id}"${u ? ` data-unit-grams="${u.grams}"` : ''}
                aria-label="${esc(f.name)} at home" class="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-sm text-slate-100 focus:outline-none focus:border-brand">
              <span class="w-12 text-xs text-slate-400 truncate">${u ? esc(pluralLabel(u.word)) : 'g'}</span>
              <button data-action="use-up-remove" data-id="${f.id}" aria-label="Remove ${esc(f.name)}" class="text-slate-400 hover:text-rose-400 px-1">✕</button>
            </div>
            <div class="col-span-2 sm:col-span-1 text-xs sm:text-right" data-useup-status="${f.id}">${useUpStatus(f)}</div>
          </li>`;
        }).join('')}
      </ul>
      <button data-action="autofill" class="text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold py-1.5 px-3 rounded border border-slate-600 transition-colors">Auto-fill the week around it</button>` : ''}
    </div>`;
  if (!fresh.length) return;
  searchPicker({
    input: $('use-up-search'),
    list: $('use-up-results'),
    showAllOnEmpty: true,
    items: () => state.foods.filter(isPerishable).map(f => ({ name: f.name, cals: f.cals, tag: haveOf(f) ? 'at home' : '', pill: seasonPill(f), value: f.id })),
    emptyText: 'No fresh foods match.',
    onPick: ({ value }) => {
      useUpPicked = value;
      const u = countUnit(foodById(value));
      // Counted foods (eggs, peppers) are typed as a count
      $('use-up-unit').textContent = u ? pluralLabel(u.word) : 'g';
      $('use-up-grams').dataset.count = u ? '1' : '';
      $('use-up-grams').placeholder = u ? '3' : '300';
      $('use-up-grams').focus();
    }
  });
  $('use-up-search').addEventListener('input', () => { useUpPicked = null; });
  $('use-up-grams').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions['use-up-add'](); } });
}
