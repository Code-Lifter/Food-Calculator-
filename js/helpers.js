// helpers.js — Small helpers, loading/saving/migrating saved data, toasts, lookups, and meal/day/plan nutrition totals.

// --- Helpers ---
const $ = id => document.getElementById(id);
const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = n => Math.round(n).toLocaleString();
const fmt1 = n => (Math.round(n * 10) / 10).toLocaleString();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const macroLine = t => `P ${fmt(t.protein)}g · C ${fmt(t.carbs)}g · F ${fmt(t.fat)}g`;

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) applyState(JSON.parse(raw));
  } catch (e) {}
}
// One person's own data, from a saved person (or from the top level of a session saved before two-person mode)
function normalisePerson(p, fallbackMeals) {
  const base = defaultState();
  // Sessions saved before the meals-a-day setting had three; before it was per person, everyone shared one
  const mpd = Number(p.mealsPerDay ?? fallbackMeals);
  const stats = { ...base.stats, ...p.stats };
  migrateStats(stats, p.stats || {});
  // Sessions saved before the macro sliders aim straight at the targets
  const lean = p.macroLean || {};
  const macroLean = Object.fromEntries(['protein', 'carbs', 'fat'].map(k => {
    const v = Number(lean[k]);
    return [k, Number.isFinite(v) ? Math.min(0.2, Math.max(-0.2, Math.round(v * 20) / 20)) : 0];
  }));
  // A plan saved with a different number of days keeps the days that still fit; new ones start empty
  const plan = DAYS.map((_, d) => Array.isArray(p.plan) && p.plan[d] && typeof p.plan[d] === 'object' ? p.plan[d] : emptyDay());
  const daily = { ...base.daily, ...p.daily };
  // Saves from before live targets: live if the saved targets are empty or match the stats; hand-typed ones are kept
  if (typeof (p.stats || {}).autoTargets !== 'boolean') {
    const { body } = bodyFromStats(stats);
    const t = body && targetsFor(body);
    stats.autoTargets = !daily.cals || !!(t && Math.abs(t.target - daily.cals) <= 2 && Math.abs(t.macros.protein - daily.protein) <= 2);
  }
  return {
    name: String(p.name || '').slice(0, 20), stats, macroLean,
    // Two people: foods and meals this person won't eat (dislikes.js); saves from before have none
    dislikes: Object.fromEntries(['foods', 'meals'].map(k => [k, [...new Set((Array.isArray((p.dislikes || {})[k]) ? p.dislikes[k] : []).map(String))]])),
    mealsPerDay: Number.isInteger(mpd) && mpd >= MEALS_MIN && mpd <= MEALS_MAX ? mpd : base.mealsPerDay,
    // Saved daily targets load as they are; while live (stats.autoTargets) the next change re-works them
    daily,
    // Sessions saved before supplements have none
    supplements: (Array.isArray(p.supplements) ? p.supplements : []).filter(x => x && typeof x === 'object').map(normaliseSupplement),
    plan: plan.map(d => {
      const day = { ...emptyDay(), ...d, snacks: Array.isArray(d.snacks) ? d.snacks : [], sizes: { ...d.sizes }, flex: { ...d.flex }, locks: { ...d.locks } };
      if (day.override !== true) delete day.override;
      return day;
    })
  };
}
function applyState(data) {
  const base = defaultState();
  state = { ...base, ...data };
  // Two-person sessions keep each person in `people`; older ones are a single person at the top level
  // Sessions saved before the week setting run Monday to Sunday. Set first: the plans below are sized to it
  const wk = data.week && typeof data.week === 'object' ? data.week : {};
  const start = Number(wk.start), days = Number(wk.days);
  state.week = {
    start: Number.isInteger(start) && start >= 0 && start <= 6 ? start : 0,
    days: Number.isInteger(days) && days >= WEEK_DAYS_MIN && days <= WEEK_DAYS_MAX ? days : 7
  };
  setWeekShape(state.week.start, state.week.days);
  const saved = Array.isArray(data.people) && data.people.length ? data.people.slice(0, MAX_PEOPLE) : [data];
  state.people = saved.map(p => normalisePerson(p && typeof p === 'object' ? p : {}, data.mealsPerDay));
  loadPerson(Number.isInteger(data.person) && state.people[data.person] ? data.person : 0);
  state.energyUnit = ['kJ', 'kcal'].includes(data.energyUnit) ? data.energyUnit : base.energyUnit;
  state.currency = CURRENCIES[data.currency] ? data.currency : base.currency;
  // Sessions saved before step 5 have nothing at home
  state.stock = Object.fromEntries(Object.entries(data.stock && typeof data.stock === 'object' ? data.stock : {})
    .map(([id, g]) => [id, Math.round(Number(g))]).filter(([, g]) => g > 0));
  const dayFlags = x => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, v]) => v === true && /^\d+\|\w+$/.test(k) && Number(k.split('|')[0]) < DAYS.length));
  state.dish = cleanDish(data.dish);
  // Sessions saved before the budget have no cap
  state.budget = Math.max(0, Math.round((Number(data.budget) || 0) * 100) / 100);
  state.split = dayFlags(data.split);
  state.locks = dayFlags(data.locks); // saves from before 🔒 have none
  state.snackShare = dayFlags(data.snackShare); // older saves: snacks are each person's own
  state.viewDay = Number.isInteger(data.viewDay) && data.viewDay >= 0 && data.viewDay < DAYS.length ? data.viewDay : Math.max(0, todayIndex());
  // Food lists written by hand or by other tools are read too: duplicate ids keep the first one
  const seen = new Set();
  state.foods = (Array.isArray(data.foods) ? data.foods : [])
    .filter(f => f && f.id != null && !seen.has(f.id) && seen.add(f.id))
    .map(f => normaliseFood({ ...f }));
  // Meals saved before batch cooking were a single portion; before storage planning they get the
  // defaults (3 days, doesn't freeze)
  state.meals = (Array.isArray(data.meals) ? data.meals : []).map(m => {
    return {
      ...m, servings: m.servings > 0 ? m.servings : 1,
      fridgeDays: m.fridgeDays >= 1 ? Math.min(7, Math.round(m.fridgeDays)) : 3,
      freezes: typeof m.freezes === 'boolean' ? m.freezes : false,
      prepAhead: m.prepAhead === true,
      method: methodText(m.method) // older saves have none
    };
  });
  // Each ingredient's snapshot is refreshed from its basket food (meals saved before snapshots get one)
  state.meals.forEach(m => m.items.forEach(i => {
    const f = state.foods.find(f => f.id === i.foodId);
    if (f) i.snap = snapOf(f);
  }));
  // Sessions saved before weekly rules get the defaults; bad values fall back one by one
  state.rules = { ...DEFAULT_RULES };
  RULE_DEFS.forEach(({ key }) => {
    const n = Number(data.rules && data.rules[key]);
    if (Number.isFinite(n) && n >= 0) state.rules[key] = Math.round(n);
  });
  // Sessions saved before prep styles use one prep day; a bad second day falls back to the third day
  const prep = data.prep || {};
  const second = Number(prep.second);
  state.prep = { mode: prep.mode === 'two' ? 'two' : 'freezer', second: Number.isInteger(second) && second >= 0 && second <= lastSecondPrep() ? second : Math.min(2, lastSecondPrep()) };
}
// Other names for food fields (kcal, pack, price, unitWeight, simple aisle names) map onto this planner's
const ALT_AISLES = { protein: 'meat & fish', meat: 'meat & fish', fish: 'meat & fish', carbs: 'dry goods', fats: 'dry goods',
  pantry: 'dry goods', fruit: 'produce', veg: 'produce', vegetables: 'produce', extras: 'other' };
const toNum = v => typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : null);
// Keeps known nutrient keys holding real, non-negative numbers; anything else is dropped (unknown, not 0)
function cleanMicros(m) {
  const out = {};
  if (m && typeof m === 'object') Object.entries(m).forEach(([k, v]) => {
    const n = toNum(v);
    if (NUTRIENT_KEYS.has(k) && n != null && n >= 0) out[k] = n;
  });
  return out;
}
// Supplements typed in by hand or saved by an older version: every field falls back to a safe default
function normaliseSupplement(x) {
  const num = (v, fallback) => { const n = toNum(v); return n != null && n >= 0 ? n : fallback; };
  return {
    id: x.id != null ? String(x.id) : uid(), name: String(x.name || 'Supplement'),
    dose: num(x.dose, 1) || 1, doseUnit: DOSE_UNITS.includes(x.doseUnit) ? x.doseUnit : 'g',
    timing: TIMINGS.some(([t]) => t === x.timing) ? x.timing : 'any',
    days: Array.isArray(x.days) ? [...new Set(x.days.map(Number))].filter(d => ALL_DAYS.includes(d)).sort((a, b) => a - b) : [...ALL_DAYS],
    servingsPerPack: num(x.servingsPerPack, 0) || null, pricePerPack: num(x.pricePerPack, null),
    kcal: num(x.kcal, 0), protein: num(x.protein, 0), carbs: num(x.carbs, 0), fat: num(x.fat, 0),
    micros: cleanMicros(x.micros)
  };
}
function normaliseFood(f) {
  const num = toNum;
  MACROS.forEach(([k]) => { if (k !== 'cals') f[k] = num(f[k]) ?? 0; });
  // Energy: cals, else kcal, else worked out from the macros
  f.cals = num(f.cals) ?? num(f.kcal) ?? 4 * f.protein + 4 * f.carbs + 9 * f.fat;
  delete f.kcal;
  if (f.packGrams == null && num(f.pack) > 0) f.packGrams = num(f.pack);
  if (f.pricePerPack == null && num(f.price) != null) f.pricePerPack = num(f.price);
  if (f.unitGrams == null && num(f.unitWeight) > 0) { f.unitGrams = num(f.unitWeight); f.unit = 'item'; }
  delete f.pack; delete f.price; delete f.unitWeight;
  if (['g', 'ml', 'kg', 'l'].includes(String(f.unit).toLowerCase())) delete f.unit; // a weight, not a count
  if (ALT_AISLES[f.category]) f.category = ALT_AISLES[f.category];
  // Micronutrients: only real numbers are kept, so a blank stays "unknown" rather than becoming 0
  if (f.fibre != null) { const n = num(f.fibre); if (n == null || n < 0) delete f.fibre; else f.fibre = n; }
  const micros = cleanMicros(f.micros);
  if (micros.fibre != null && f.fibre == null) f.fibre = micros.fibre;
  delete micros.fibre;
  if (Object.keys(micros).length) f.micros = micros; else delete f.micros;
  f.grams = num(f.grams) ?? 0;
  // Old saves had 🔒 fixed buy amounts; amounts now always come from the week plan
  delete f.locked;
  return f;
}
// Sessions saved before the job/training split and goal speeds: the old activity level maps to the
// nearest job + training hours, and an old Cut/Bulk becomes the standard speed
const OLD_ACTIVITY = { '1.2': ['desk', 0], '1.375': ['desk', 2], '1.55': ['onFeet', 3], '1.725': ['onFeet', 6], '1.9': ['manual', 5] };
function migrateStats(st, saved) {
  if (!JOB_PAL[saved.job]) {
    const [job, hrs] = OLD_ACTIVITY[String(parseFloat(saved.activity))] || ['desk', 0];
    st.job = job;
    if (saved.trainingHrs == null) st.trainingHrs = String(hrs);
  }
  delete st.activity;
  if (!['cut', 'maintain', 'bulk'].includes(st.goal)) st.goal = 'maintain';
  Object.keys(SPEEDS).forEach(g => { if (!SPEEDS[g].some(([v]) => v === st[`${g}Speed`])) st[`${g}Speed`] = 'standard'; });
  if (st.bfPct == null) st.bfPct = '';
  if (st.fatPct == null || st.fatPct === '') st.fatPct = '25';
}

function save() {
  stashPerson();
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

// `undoable` adds an Undo button that reverses the change this toast is about
let toastUndoDepth = -1;
function toast(msg, { undoable = false } = {}) {
  const t = $('toast');
  // An open modal sits above the page, so the toast moves inside it to stay visible
  const host = document.querySelector('dialog[open]') || document.body;
  if (t.parentNode !== host) host.appendChild(t);
  toastUndoDepth = undoable ? undoStack.length : -1;
  t.innerHTML = `<span>${esc(msg)}</span>${undoable ? '<button data-action="toast-undo" class="underline font-bold shrink-0">Undo</button>' : ''}`;
  t.classList.toggle('pointer-events-none', !undoable);
  t.classList.remove('opacity-0');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add('opacity-0', 'pointer-events-none'), undoable ? 6000 : 1800);
}

const foodById = id => state.foods.find(f => f.id === id);
const mealById = id => state.meals.find(m => m.id === id);

function sum(a, b) {
  const t = zero();
  MACROS.forEach(([k]) => { t[k] = a[k] + b[k]; });
  return t;
}
function weekly() {
  const t = zero();
  MACROS.forEach(([k]) => { t[k] = state.daily[k] * DAYS.length; });
  return t;
}
// An ingredient's data: the basket food, or the snapshot kept on the meal if that food was removed
const itemFood = i => foodById(i.foodId) || i.snap || null;
// A meal's method: kept as text, one step per line. Accepts a list of steps too (from JSON)
const methodText = x => (Array.isArray(x) ? x.join('\n') : typeof x === 'string' ? x : '').trim();
// The method as steps, without any numbers or bullets people typed ("1. Roast…" → "Roast…")
const methodSteps = m => methodText(m && m.method).split('\n').map(s => s.replace(/^\s*(?:\d+\s*[.)]|[-*•])\s*/, '').trim()).filter(Boolean);
const snapOf = f => ({
  name: f.name, ...Object.fromEntries(MACROS.map(([k]) => [k, f[k] || 0])),
  ...(f.fibre != null ? { fibre: f.fibre } : {}),
  ...(f.micros && Object.keys(f.micros).length ? { micros: { ...f.micros } } : {})
});
const mealsUsing = foodId => state.meals.filter(m => m.items.some(i => i.foodId === foodId));

// Keeps every meal's snapshot in step with its basket food
function refreshSnapshots() {
  [...state.meals, draft].forEach(m => m.items.forEach(i => {
    const f = foodById(i.foodId);
    if (f) i.snap = snapOf(f);
  }));
}

// Removed foods that meals still use: { foodId: snapshot }
function missingFoods(meals = state.meals) {
  const missing = {};
  meals.forEach(m => m.items.forEach(i => { if (!foodById(i.foodId) && i.snap) missing[i.foodId] = i.snap; }));
  return missing;
}

// Puts removed foods back in the pantry under their old id, so meals link up again
function reAddFoods(missing) {
  Object.entries(missing).forEach(([id, snap]) => {
    const food = { id, name: snap.name, grams: 0 };
    MACROS.forEach(([k]) => { food[k] = snap[k] || 0; });
    if (snap.fibre != null) food.fibre = snap.fibre;
    if (snap.micros) food.micros = { ...snap.micros };
    state.foods.push(food);
  });
}

// A new food reuses the id of a removed one with the same name, relinking meals that kept it
function idForNewFood(name) {
  const key = String(name).toLowerCase();
  const match = Object.entries(missingFoods([...state.meals, draft])).find(([, snap]) => snap.name.toLowerCase() === key);
  return match ? match[0] : uid();
}

// How an ingredient behaves in its meal:
//  ratio — grams are for the whole batch; scales with the portion, always in step with the other ratio ingredients
//  fixed — grams per portion, the same however big the portion is (1 banana)
//  range — grams per portion, the planner picks anything from min to max (peanut butter 0–30g); grams is the default
const ITEM_MODES = {
  ratio: { icon: '🔗', label: 'Ratio', help: 'Locked to the other 🔗 ingredients; scales with the portion. Weight is for the whole batch.' },
  fixed: { icon: '📌', label: 'Fixed', help: 'Same amount every portion, whatever its size.' },
  range: { icon: '↕', label: 'Range', help: 'The planner picks an amount between min and max per portion to hit your targets.' }
};
const modeOf = i => ITEM_MODES[i.mode] ? i.mode : 'ratio';
const rangeOf = i => {
  const lo = Math.max(0, Number(i.min) || 0);
  const hi = Number(i.max) >= lo ? Number(i.max) : Math.max(lo, i.grams * 2);
  return [lo, hi];
};
const clampRange = (i, g) => { const [lo, hi] = rangeOf(i); return Math.min(hi, Math.max(lo, g)); };

// An ingredient as a pill, "300g | Frozen mixed vegetables". `weight` is ready-made text; `extra` is HTML after the
// name (↕, cooked weight); fresh fruit and veg also say whether they're in season (seasons.js). Put them in a .ing-list: one per line, or side by side with .ing-wrap
const ingPill = (weight, food, extra = '') => `<span class="ing"><b>${weight}</b><span>${esc(food.name)}${extra}${seasonPill(food, 'ing-season')}</span></span>`;

function ingredientPill(i) {
  const f = itemFood(i);
  if (!f) return '';
  const mode = modeOf(i);
  const amount = mode === 'range'
    ? `${fmt(shownGrams(f, rangeOf(i)[0]))}–${fmt(shownGrams(f, rangeOf(i)[1]))}g`
    : gramsText(f, i.grams);
  const tag = mode === 'ratio' ? '' : ` <span class="text-slate-500">${ITEM_MODES[mode].icon}${mode === 'fixed' ? ' each' : ''}</span>`;
  return ingPill(amount, f, `${tag}${!i.foodId || foodById(i.foodId) ? '' : ' <span class="text-amber-400">(not in pantry)</span>'}`);
}

function totalsOf(items) {
  return items.reduce((t, i) => {
    const f = itemFood(i);
    if (f) MACROS.forEach(([k]) => { t[k] += (f[k] || 0) * i.grams / 100; });
    return t;
  }, zero());
}
const scaled = (t, factor) => Object.fromEntries(MACROS.map(([k]) => [k, t[k] * factor]));
const servingsOf = meal => meal.servings > 0 ? meal.servings : 1;
// What one slot eats, ingredient by ingredient (raw grams): 🔗 ratio items scale with `size`,
// 📌 fixed items don't, ↕ range items use the planner's pick from `flex` ({ foodId: grams }) or their default.
// ⚡ Override days (fitMains) also put 📌 amounts in `flex`, and 🔗 amounts too for a meal cooked fresh (never a batch's)
function slotItems(meal, size = 1, flex = {}) {
  const fresh = !isBatchMeal(meal);
  return meal.items.map(i => {
    const food = itemFood(i);
    if (!food) return null;
    const mode = modeOf(i);
    const own = flex[i.foodId];
    const grams = mode === 'range' ? clampRange(i, own ?? i.grams)
      : own != null && (mode === 'fixed' || fresh) ? Math.max(0, own)
      : mode === 'ratio' ? i.grams / servingsOf(meal) * size
      : i.grams;
    return { item: i, food, mode, grams };
  }).filter(Boolean);
}
const totalsOfSlot = parts => parts.reduce((t, p) => {
  MACROS.forEach(([k]) => { t[k] += (p.food[k] || 0) * p.grams / 100; });
  return t;
}, zero());
const slotTotals = (meal, size = 1, flex = {}) => totalsOfSlot(slotItems(meal, size, flex));
const portionTotals = meal => slotTotals(meal); // one standard portion
const mealTotals = meal => scaled(portionTotals(meal), servingsOf(meal)); // whole batch, extras included
const sizeOf = (day, slot) => day.sizes && day.sizes[slot] > 0 ? day.sizes[slot] : 1;
const flexOf = (day, slot) => (day.flex && day.flex[slot]) || {};
// The meal under a key of `sizes` / `flex`: a main slot, or a snack by its place ("snack0")
const mealAt = (day, key) => mealById(/^snack\d/.test(key) ? day.snacks[Number(key.slice(5))] : day[key]);
// Every filled slot of a day, with its portion size and planner-picked amounts
// `key` names the slot within the day (snacks by position), so storage can find each box
const dayPortions = (day, n = state.mealsPerDay) => [
  ...mainSlots(n).map(([slot, label]) => ({ slot, key: slot, label, meal: mealById(day[slot]), size: sizeOf(day, slot), flex: flexOf(day, slot) })),
  ...day.snacks.map((id, i) => ({ slot: 'snack', key: snackKey(i), label: 'Snack', meal: mealById(id), size: sizeOf(day, snackKey(i)), flex: flexOf(day, snackKey(i)) }))
].filter(p => p.meal);
// Supplements taken on day d (Mon = 0) add their kcal and macros. d is the day's index; without it only food counts.
const suppsOn = d => d == null ? [] : state.supplements.filter(x => x.days.includes(d));
const suppTotals = d => suppsOn(d).reduce((t, x) => ({ cals: t.cals + x.kcal, protein: t.protein + x.protein, carbs: t.carbs + x.carbs, fat: t.fat + x.fat }), zero());
const dayTotals = (day, d) => sum(dayPortions(day).map(p => slotTotals(p.meal, p.size, p.flex)).reduce(sum, zero()), suppTotals(d));
const planTotals = () => state.plan.map(dayTotals).reduce(sum, zero());
