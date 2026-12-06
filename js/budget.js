// budget.js — 💷 Budget cap (state.budget, the most to spend on the shop) and 🥬 use-it-up (perishable food already at
// home). Both steer Auto-fill, 🎲 and the meal picker; neither is a hard rule, so a week can still come out over budget.

// --- Budget ---
const budgetOn = () => state.budget > 0;
// The shop as it stands: whole packs, less what's at home (as on the Ready tab). f.grams must be up to date.
const budgetLeft = () => state.budget - shopCost().total;
// What one portion can cost on average and still fit the cap: the cap shared over every meal and a snack a day
function budgetPerPortion() {
  const portions = allPlans().reduce((s, { n }) => s + DAYS.length * (n + 1), 0);
  return state.budget / Math.max(1, portions);
}
// What a portion costs to buy: like portionCost, but food already at home is free (it's paid for). null if a food
// that has to be bought has no price.
function buyCost(m) {
  let cost = 0;
  for (const { item, food, grams } of slotItems(m)) {
    if (haveOf(foodById(item.foodId) || {}) > 0) continue;
    const ppg = pricePerGram(food);
    if (ppg == null) return null;
    cost += ppg * grams;
  }
  return cost;
}
// How much a meal's price counts against it when choosing (0 without a budget, or for a meal with an unpriced food).
// Meals well under the average a portion can cost aren't held back; dearer ones are, more the dearer they are.
const BUDGET_WEIGHT = 0.6;
function budgetFit(m) {
  if (!budgetOn() || !m) return 0;
  const cost = buyCost(m);
  return cost == null ? 0 : BUDGET_WEIGHT * Math.max(0, cost / budgetPerPortion() - 0.7);
}

// After Auto-fill: while the shop is over the cap, swaps the main meal that saves the most money for the least
// loss of fit to a cheaper one. Shared meals are swapped for everyone eating them. 🔒 locked meals stay.
// Returns how many swaps it made.
const BUDGET_SWAPS = 15;
function trimToBudget() {
  if (!budgetOn()) return 0;
  const refresh = () => { stashPerson(); syncDerivedGrams(); };
  refresh();
  let swaps = 0;
  while (swaps < BUDGET_SWAPS && budgetLeft() < 0) {
    let best = null;
    DAYS.forEach((_, d) => MAIN_SLOTS.forEach(([slot]) => {
      if (isLocked(d, slot)) return;
      const holders = everyone().filter(i => slotsOf(i).includes(slot) && planOf(i)[d][slot]);
      if (!holders.length) return;
      const together = !isSplit(d, slot) && holders.every(i => planOf(i)[d][slot] === planOf(holders[0])[d][slot]);
      (together ? [holders] : holders.map(i => [i])).forEach(group => {
        const held = mealById(planOf(group[0])[d][slot]);
        const was = held && buyCost(held);
        if (was == null) return;
        const now = group.reduce((s, i) => s + withPerson(i, () => (state.daily.cals ? dayMiss(state.plan[d], d, state.daily.cals) : 0)), 0);
        const uses = withPerson(group[0], () => mainUses());
        state.meals
          .filter(m => suits(m, slot) && m.id !== held.id && keepsUntil(m, d) && group.every(i => eats(i, m))
            && (uses[m.id] || 0) < repeatCap() && buyCost(m) != null && buyCost(m) < was * 0.9)
          .sort((a, b) => buyCost(a) - buyCost(b)).slice(0, 3)
          .forEach(m => {
            const trial = group.map(i => withPerson(i, () => trySwap(state.plan[d], d, slot, 0, m.id, state.daily.cals)));
            const miss = trial.reduce((s, t) => s + t.miss, 0);
            if (miss > now * 1.5 + 0.02) return; // too far off the targets to be worth the saving
            const saving = (was - buyCost(m)) * group.length;
            const score = saving / (Math.max(0, typedMiss(miss, m, slot) - now) + 0.002);
            if (!best || score > best.score) best = { score, d, group, trial };
          });
      });
    }));
    if (!best) break;
    best.group.forEach((i, n) => withPerson(i, () => { state.plan[best.d] = best.trial[n].day; }));
    swaps++;
    refresh();
  }
  return swaps;
}
// The end of Auto-fill's toast
function budgetNote(swaps) {
  if (!budgetOn()) return '';
  const left = budgetLeft();
  if (left >= 0) return swaps ? ` — swapped ${plural(swaps, 'meal')} for cheaper ones to stay in budget` : '';
  return ` — still ${money(-left)} over your ${money(state.budget)} budget`;
}

// The budget box (Week tab, beside the food rule) and how the shop stands against it
function budgetCardHtml() {
  const shop = shopCost();
  const left = state.budget - shop.total;
  const t = !budgetOn() ? TONES.none : !shop.priced ? TONES.none : left < 0 ? TONES.over : left <= state.budget * 0.1 ? TONES.close : TONES.room;
  const words = !budgetOn() ? 'no cap set' : !shop.priced ? 'add prices to foods' : left < 0 ? `${money(-left)} over` : `${money(left)} left`;
  return `
    <div class="p-2.5 rounded-lg border transition-colors duration-300 ${t.card}">
      <span class="block text-[11px] font-semibold text-slate-300/80 uppercase tracking-wider">💷 Budget</span>
      <div class="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5">
        <span class="text-lg font-bold ${t.text}">${shop.priced ? money(shop.total) : '—'}<span class="sr-only"> — ${words}</span></span>
        <label class="flex items-center gap-1 text-[10px] text-slate-400">cap ${currencySymbol()}
          <input type="number" min="0" step="1" inputmode="decimal" value="${budgetOn() ? state.budget : ''}" placeholder="none" data-action="set-budget"
            aria-label="Most to spend on the shop" class="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-xs text-slate-100 text-center focus:outline-none focus:border-brand placeholder-slate-600">
        </label>
      </div>
      <span class="block text-[10px] ${budgetOn() ? t.text : 'text-slate-400'}">${budgetOn() ? words : 'the shop, whole packs'}</span>
    </div>`;
}

// --- 🥬 Use it up: fresh food already at home ---
// Produce, meat & fish and dairy go off; so does anything marked short-life. Dry, frozen and other foods keep.
const PERISHABLE_AISLES = ['produce', 'meat & fish', 'dairy'];
const isPerishable = f => !!f && (isShortLife(f) || PERISHABLE_AISLES.includes(meta(f).category));
const useUpFoods = () => state.foods.filter(f => isPerishable(f) && haveOf(f) > 0);
// How much a meal is favoured for using fresh food that's at home: more for each such food, and less when there's
// only a little of it (under ~3 portions' worth)
const USE_UP_WEIGHT = 0.35;
function useUpBonus(m) {
  if (!m || !Object.keys(state.stock).length) return 0;
  let b = 0;
  slotItems(m).forEach(({ item, grams }) => {
    const f = foodById(item.foodId);
    if (!isPerishable(f) || !(grams > 0)) return;
    const have = haveOf(f);
    if (have > 0) b += Math.min(1, have / (grams * 3));
  });
  return USE_UP_WEIGHT * Math.min(2, b);
}
const usesUpHome = m => useUpBonus(m) > 0;
// Price and use-it-up together, as a factor on how well a meal fits (kept from ever reaching zero)
const mealPull = m => Math.max(-0.4, budgetFit(m) - useUpBonus(m));
