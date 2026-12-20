// meal-picker.js — The Week tab's meal picker: a pop-up listing the meals for one slot or snack, best fit first.
// Mains: meals ticked for that slot come first, then every other main meal (the slot names are a loose rule).

// What the picker is filling: { d, slot, idx } — slot is a main slot or 'snack'; idx is the snack being
// replaced (null adds one). View-only, so not in state.
let pickFor = null;
let pickQuery = '';

const slotLabel = slot => (slot === 'snack' ? 'Snack' : (MAIN_SLOTS.find(([s]) => s === slot) || [, slot])[1]);

function openMealPicker(d, slot, idx = null) {
  pickFor = { d, slot, idx };
  pickQuery = '';
  const box = $('meal-pick-modal');
  const replacing = slot === 'snack' ? idx != null : !!state.plan[d][slot];
  $('meal-pick-title').textContent = `${replacing ? 'Change' : 'Pick'} ${DAYS[d]}'s ${slotLabel(slot).toLowerCase()}`;
  $('meal-pick-search').value = '';
  renderMealPicker();
  box.showModal();
  $('meal-pick-search').focus();
}

// Every meal that could go here, with how the day would land if it did (portions re-fitted, as 🎲 does)
function pickerRows() {
  const { d, slot, idx } = pickFor;
  const day = state.plan[d];
  const target = state.daily.cals;
  const current = slot === 'snack' ? (idx != null ? day.snacks[idx] : null) : day[slot];
  const at = slot === 'snack' ? (idx != null ? idx : day.snacks.length) : 0;
  // Two people: a shared main is eaten by both, so both people's 👎 count
  const other = twoPeople() ? 1 - state.person : -1;
  const shared = slot !== 'snack' && other >= 0 && slotsOf(other).includes(slot) && !isSplit(d, slot);
  const eaters = slot === 'snack' ? snackEaters(d) : shared ? [state.person, other] : [state.person];
  const pool = state.meals.filter(m => suits(m, slot));
  return (pool.length ? pool : state.meals).map(m => {
    const trial = target ? trySwap(day, d, slot, at, m.id, target) : null;
    const no = eaters.filter(i => !eats(i, m)).map(i => `${twoPeople() ? `${personName(i)} doesn't eat` : "You don't eat"} ${wontEat(i, m)}`);
    return {
      m, current: m.id === current, typed: !typeOff(m, slot), no,
      miss: trial ? typedMiss(trial.miss, m, slot) * (1 + mealPull(m)) : 0,
      dayKcal: trial ? dayTotals(trial.day, d).cals : null, trial
    };
  });
}

function renderMealPicker() {
  if (!pickFor) return;
  const { d, slot } = pickFor;
  const target = state.daily.cals;
  const words = pickQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const rows = pickerRows().filter(r => words.every(w => r.m.name.toLowerCase().includes(w)));
  const order = (a, b) => (target ? a.miss - b.miss : a.m.name.localeCompare(b.m.name));
  // The few best fits (that everyone eats) get a badge
  const best = new Set(target ? rows.filter(r => !r.no.length && !r.current).sort(order).slice(0, 3).map(r => r.m.id) : []);
  const row = r => {
    const t = portionTotals(r.m);
    const cost = portionCost(r.m);
    const chips = [
      best.has(r.m.id) ? '<span class="chip chip-brand">★ Best fit</span>' : '',
      r.current ? '<span class="chip chip-sky">✓ Picked</span>' : '',
      !r.typed ? `<span class="chip chip-muted" title="Not ticked for ${slotLabel(slot).toLowerCase()} — it can still go here">usually ${esc(MEAL_TYPES[r.m.type] || 'a meal').toLowerCase()}</span>` : '',
      isBatchMeal(r.m) ? '<span class="chip chip-muted">🍲 batch</span>' : '',
      usesUpHome(r.m) ? '<span class="chip chip-brand" title="Uses fresh food you have at home">🥬 uses food at home</span>' : '',
      mealSeasonChip(r.m),
      cost != null ? `<span class="chip ${budgetOn() && budgetFit(r.m) > 0 ? 'chip-muted' : ''}">💷 ${money(cost)}</span>` : '',
      r.no.length ? `<span class="chip text-rose-300" title="${esc(r.no.join(' · '))}">👎 ${esc(r.no.join(' · '))}</span>` : ''
    ].join('');
    const lands = r.dayKcal != null ? `<span class="${statusColor(r.dayKcal, target)}">day → ${fmt(r.dayKcal)} kcal</span>` : '';
    return `
      <li>
        <button type="button" data-action="pick-meal" data-id="${esc(r.m.id)}"
          class="w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${r.current ? 'border-sky-700 bg-sky-950/30' : 'border-slate-700 bg-slate-900/50 hover:bg-slate-700/60 hover:border-slate-500'}">
          <span class="flex items-baseline justify-between gap-2">
            <b class="text-slate-100 truncate">${esc(r.m.name)}</b>
            <span class="text-xs text-slate-400 shrink-0">${fmt(t.cals)} kcal · ${macroLine(t)}</span>
          </span>
          <span class="mt-1 flex flex-wrap items-center gap-1 text-[11px]">${chips}${lands ? `<span class="ml-auto text-[11px]">${lands}</span>` : ''}</span>
        </button>
      </li>`;
  };
  const typed = rows.filter(r => r.typed).sort(order);
  const loose = rows.filter(r => !r.typed).sort(order);
  const section = (title, list) => list.length ? `
    <h3 class="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mt-3 mb-1.5">${title}</h3>
    <ul class="space-y-1.5">${list.map(row).join('')}</ul>` : '';
  $('meal-pick-list').innerHTML = rows.length
    ? section(slot === 'snack' ? 'Snacks' : `Ticked for ${slotLabel(slot).toLowerCase()}`, typed)
      + section(slot === 'snack' ? 'Other meals' : 'Other main meals — fine here too', loose)
    : emptyNote(state.meals.length ? 'No meals match.' : 'No meals yet — create your own meals in step 3.');
  $('meal-pick-hint').textContent = target
    ? 'Best fit first: how close the day lands to your calories and macros once portions are re-fitted.'
    : 'Set your daily calories in step 1 to see which meals fit the day best.';
  const current = slot === 'snack' ? pickFor.idx != null : !!state.plan[d][slot];
  $('meal-pick-clear').classList.toggle('hidden', !current);
  // Removing a snack asks twice, like its ✕ on the Week tab
  disarm($('meal-pick-clear'));
  if (slot === 'snack') $('meal-pick-clear').dataset.confirm = 'Click again to remove'; else delete $('meal-pick-clear').dataset.confirm;
  $('meal-pick-clear').textContent = slot === 'snack' ? 'Remove snack' : `Clear ${slotLabel(slot).toLowerCase()}`;
}

// Puts the meal in the slot (or adds/changes the snack) with the day's portions re-fitted around it
function pickMeal(id) {
  if (!pickFor || !mealById(id)) return;
  const { d, slot, idx } = pickFor;
  const day = state.plan[d];
  const target = state.daily.cals;
  const at = slot === 'snack' ? (idx != null ? idx : day.snacks.length) : 0;
  if (slot === 'snack' && idx == null && day.snacks.length >= MAX_SNACKS) { toast(`${MAX_SNACKS} snacks is the most for one day`); return; }
  if (target) state.plan[d] = trySwap(day, d, slot, at, id, target).day;
  else if (slot === 'snack') putSnack(day, at, id);
  else { day[slot] = id; delete day.sizes[slot]; delete day.flex[slot]; }
  $('meal-pick-modal').close();
  commit();
  toast(`${DAYS[d]} ${slotLabel(slot).toLowerCase()}: ${mealById(id).name}${target ? ' — portions re-fitted' : ''}`, { undoable: true });
}

// The footer's Clear / Remove snack
function clearPicked() {
  if (!pickFor) return;
  const { d, slot, idx } = pickFor;
  const day = state.plan[d];
  if (slot === 'snack') { if (idx != null) removeSnack(day, idx); }
  else {
    day[slot] = '';
    delete day.sizes[slot];
    delete day.flex[slot];
    delete state.locks[`${d}|${slot}`];
  }
  $('meal-pick-modal').close();
  commit();
}

$('meal-pick-search').addEventListener('input', e => { pickQuery = e.target.value; renderMealPicker(); });
// Enter picks the top meal in the list
$('meal-pick-search').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const first = $('meal-pick-list').querySelector('[data-action="pick-meal"]');
  if (first) pickMeal(first.dataset.id);
});
$('meal-pick-modal').addEventListener('close', () => { pickFor = null; });
