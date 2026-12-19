// storage.js — Prep and storage: boxes (fridge/freezer), freezer → fridge reminders.

// What goes on the plate for one slot: each ingredient's raw grams, plus cooked weight where it changes
function portionItems(meal, size = 1, flex = {}) {
  return slotItems(meal, size, flex).map(p => {
    const factor = cookedFactorOf(p.food);
    return { food: p.food, mode: p.mode, raw: p.grams, cooked: factor !== 1 ? p.grams * factor : null };
  }).filter(p => p.raw > 0);
}
const portionItemText = p => `${p.food.name} ${fmt(p.raw)}g${p.cooked != null ? ` raw (≈${fmt(p.cooked)}g cooked)` : ''}`;
// Batch meals: the 🔗 part is one box from the batch (`box` is its estimated weight, only used to tell whether there
// is a box — boxes are shown as a share of the batch, see setBatchShares), extras are added on the day
function portionParts(meal, size, flex) {
  const items = portionItems(meal, size, flex);
  // 🍱 make-ahead: the whole portion is in the box
  if (meal.prepAhead) return { box: items.reduce((s, p) => s + (p.cooked ?? p.raw), 0) || null, extras: [] };
  if (servingsOf(meal) === 1) return { box: null, extras: items };
  const ratio = items.filter(p => p.mode === 'ratio');
  return { box: ratio.length ? ratio.reduce((s, p) => s + (p.cooked ?? p.raw), 0) : null, extras: items.filter(p => p.mode !== 'ratio') };
}
// `box` (from storagePlan) adds where a batch box comes from when it isn't simply the fridge
const portionItemsHtml = (meal, size, flex, box = null) => {
  const { box: boxWeight, extras } = portionParts(meal, size, flex);
  const where = !box || box.place === 'fridge' ? ''
    : box.place === 'freezer' ? ' · 🧊 from the freezer (thawed overnight)'
    : ` · <span class="text-amber-400">⚠ ${box.after} days after prep</span>`;
  // What's already in the box, same raw amounts as on the Boxes & storage card
  const inBox = boxWeight ? boxContents({ meal, boxes: [{ size, flex }] })[0].items : [];
  const parts = [
    ...(boxWeight ? [`📦 One box${box && box.share != null ? `: <b class="text-slate-300">${boxShareText(box)}</b>` : ' from the batch'}${where}
      <ul class="ing-list pl-5 mt-1">${inBox.map(p => `<li>${ingPill(smallWeight(p.grams), p.food.name)}</li>`).join('')}</ul>`] : []),
    // The + sits in the box list's indent, so these pills line up with the ones above
    ...extras.map(p => {
      const pill = ingPill(`${fmt(p.raw)}g`, p.food.name, p.cooked != null ? ` · ≈${fmt(p.cooked)}g cooked` : '');
      return boxWeight ? `<span class="flex items-center"><span class="w-5 shrink-0">+</span>${pill}</span>` : pill;
    })
  ];
  // One per line, so each thing to weigh out is easy to pick off
  return parts.length ? `<ul class="ing-list mt-1 text-xs text-slate-400">${parts.map(p => `<li>${p}</li>`).join('')}</ul>` : '';
};

// --- Storage: prep sessions, batch boxes, fridge or freezer ---
// Prep 1 is the day before the plan starts (day -1, Sunday for a Monday start); "Two prep days" adds a session on the evening of state.prep.second.
// A box eaten on day d comes from the latest session before d, and has sat in the fridge d − (prep day) days by then.
const fridgeDaysOf = m => m.fridgeDays >= 1 ? Math.min(7, Math.round(m.fridgeDays)) : 3;
const freezesOf = m => m.freezes === true;
// Batch meals are cooked ahead (their 🔗 ratio part) and boxed; single portions are cooked fresh on the day
// Batch meals are cooked on a prep day and boxed: a multi-portion recipe with 🔗 ratio ingredients,
// or a 🍱 make-ahead meal (a one-portion recipe made for the whole week, each box holding everything)
const isBatchMeal = m => m.prepAhead === true || (servingsOf(m) > 1 && m.items.some(i => modeOf(i) === 'ratio'));
// The second session is the evening of one of the plan's days, never the last (nothing is left to cook for)
const lastSecondPrep = () => Math.max(0, DAYS.length - 2);
const twoPrepDays = () => state.prep.mode === 'two' && DAYS.length > 1;
const prepDays = () => twoPrepDays() ? [-1, Math.min(state.prep.second, lastSecondPrep())] : [-1];
const sessionFor = d => prepDays().reduce((best, day, i) => day < d ? i : best, 0);
const daysAfterPrep = d => d - prepDays()[sessionFor(d)];
const shortDay = d => d < 0 ? prepDayName().slice(0, 3) : dayShort(d);
const prepTitle = (i, preps) => preps.length > 1
  ? `Prep ${i + 1} — ${preps[i] < 0 ? `${prepDayName()}, before the week` : `${DAYS[preps[i]]} evening`}`
  : `Prep day — ${prepDayName()}, before the week`;
// There's no fridge emoji, and ❄️ reads as frozen, so the fridge is 🥛 and the freezer 🧊 (as everywhere else)
const STORAGE_PLACES = { fridge: '🥛 fridge', freezer: '🧊 freezer', over: "⚠ past fridge life, doesn't freeze" };

// Every batch box the week eats: which session cooks it, days from prep to plate, and where it waits:
// 'fridge' within its fridge life, 'freezer' after that if the meal freezes, otherwise 'over' (flagged, not blocked)
function storagePlan() {
  const preps = prepDays();
  const boxes = [];
  // One box per person per slot: `who` is whose box it is
  allPlans().forEach(({ who, plan, n }) => plan.forEach((day, d) => dayPortions(day, n).forEach(({ key, label, meal, size, flex }) => {
    if (!isBatchMeal(meal)) return;
    const session = sessionFor(d);
    const after = d - preps[session];
    const place = after <= fridgeDaysOf(meal) ? 'fridge' : freezesOf(meal) ? 'freezer' : 'over';
    boxes.push({ meal, d, key, label, size, flex, session, after, place, who });
  })));
  setBatchShares(boxes);
  return { preps, boxes };
}

// Cooked weights can't be predicted well, so a box is given as its share of the cooked batch (`b.share`, 0–1):
// weigh the whole batch once it's cooked and split it by these. A batch's share is its portions; a 🍱 make-ahead
// box (each made with its own ↕ amounts) goes by its estimated cooked weight, since that's what goes on the scale
// (by raw weight, a box with more rice would come out short: rice gains weight, meat loses it).
function setBatchShares(boxes) {
  boxGroups(boxes).forEach(g => {
    const amount = b => (g.meal.prepAhead ? portionItems(g.meal, b.size, b.flex).reduce((s, p) => s + (p.cooked ?? p.raw), 0) : b.size);
    const total = g.boxes.reduce((s, b) => s + amount(b), 0);
    g.boxes.forEach(b => { b.share = total > 0 ? amount(b) / total : 0; });
  });
}
// "23%" of the batch; under 10% gets a decimal so small boxes still read differently
const sharePct = share => `${share < 0.1 ? fmt1(share * 100) : fmt(share * 100)}%`;
// "1.2 portions · 23% of the batch" (or "the whole batch")
const boxShareText = b => `${+b.size.toFixed(2)} ${b.size === 1 ? 'portion' : 'portions'} · ${b.share >= 0.999 ? 'the whole batch' : `${sharePct(b.share)} of the batch`}`;
// The viewed person's boxes by day and slot (or person `who`'s)
const boxesBySlot = (boxes, who = state.person) => new Map(boxes.filter(b => b.who === who).map(b => [`${b.d}|${b.key}`, b]));
// " (Sam)" after a box when two people's boxes are listed together
const whoTag = b => (twoPeople() ? ` (${personName(b.who)})` : '');

// Boxes grouped by the session that cooks them and their meal → [{ session, meal, boxes }]
function boxGroups(boxes) {
  const groups = {};
  boxes.forEach(b => {
    const k = `${b.session}|${b.meal.id}`;
    (groups[k] = groups[k] || { session: b.session, meal: b.meal, boxes: [] }).boxes.push(b);
  });
  return Object.values(groups);
}

// What one session's batch of a meal is made from: [{ food, grams }] raw, biggest first. A batch cooks its 🔗 ratio
// ingredients for all its boxes; a 🍱 make-ahead meal cooks everything, box by box (each with its own ↕ amounts)
function batchIngredients({ meal, boxes }) {
  const parts = meal.prepAhead ? boxes.flatMap(b => slotItems(meal, b.size, b.flex))
    : slotItems(meal, boxes.reduce((n, b) => n + b.size, 0)).filter(p => p.mode === 'ratio');
  const byFood = new Map();
  parts.forEach(p => {
    if (!p.food || !(p.grams > 0)) return;
    const was = byFood.get(p.item.foodId);
    byFood.set(p.item.foodId, { food: p.food, grams: (was ? was.grams : 0) + p.grams });
  });
  return [...byFood.values()].sort((a, b) => b.grams - a.grams);
}
// What goes in each box of a batch: [{ boxes, items, extras }], each a list of { food, grams }. A box holds its share of the
// 🔗 ratio ingredients (its portion size); a 🍱 make-ahead box holds its whole portion. `extras` are the 📌 fixed and
// ↕ range sides added on the day (with that box's own amounts), so the list shows the whole plate.
// Boxes with the same contents and sides share an entry.
function boxContents({ meal, boxes }) {
  const out = new Map();
  const tidy = list => list.filter(p => p.food && p.grams > 0).map(p => ({ food: p.food, grams: p.grams })).sort((x, y) => y.grams - x.grams);
  const keyOf = list => list.map(p => `${p.food.name}:${smallWeight(p.grams)}`).join('|');
  boxes.forEach(b => {
    const items = tidy(meal.prepAhead ? slotItems(meal, b.size, b.flex) : slotItems(meal, b.size).filter(p => p.mode === 'ratio'));
    const extras = meal.prepAhead ? [] : tidy(slotItems(meal, b.size, b.flex).filter(p => p.mode !== 'ratio'));
    const key = `${keyOf(items)}+${keyOf(extras)}`;
    if (!out.has(key)) out.set(key, { boxes: [], items, extras });
    out.get(key).boxes.push(b);
  });
  return [...out.values()];
}
// A batch's 👩‍🍳 method, as numbered steps (folded away, so the card stays short until you're cooking).
// A meal without one gets a hint to add it in the meal editor.
function methodHtml(meal) {
  const steps = methodSteps(meal);
  if (!steps.length) return `<p class="no-print text-[11px] text-slate-500 bg-slate-950/50 border border-slate-700/50 rounded-md px-2.5 py-1.5">👩‍🍳 No method yet: add one with ✏️ Edit on the Meals tab.</p>`;
  return `
    <details class="micro-fold bg-slate-950/50 border border-slate-700/50 rounded-md px-2.5 py-1.5" open>
      <summary class="text-[11px] font-semibold uppercase tracking-wider text-slate-400 cursor-pointer">👩‍🍳 Method · ${plural(steps.length, 'step')}</summary>
      <ol class="mt-1 text-sm text-slate-200 list-decimal pl-5 space-y-1">${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    </details>`;
}

// "Wed (Eddie), 🥛 fridge": a box's day (plus its meal when that person has two boxes of it that day), whose, and where
const boxWhen = (b, all) => `${shortDay(b.d)}${all.filter(x => x.d === b.d && x.who === b.who).length > 1 ? ` ${b.label.toLowerCase()}` : ''}${whoTag(b)}`;
const boxWhere = (b, all) => `${boxWhen(b, all)}, ${STORAGE_PLACES[b.place]}`;
// The same for the page, with the place in a pill: blue for the freezer, amber for a box that won't keep
const PLACE_CHIPS = { fridge: '', freezer: 'chip-sky', over: 'chip-amber' };
const boxWhereHtml = (b, all) => `<span class="inline-flex flex-wrap items-center gap-1">${esc(boxWhen(b, all))} <span class="chip ${PLACE_CHIPS[b.place]}">${STORAGE_PLACES[b.place]}</span></span>`;
// Grams with a decimal under 10g, so a box's share of the spices doesn't read "0g"
const smallWeight = g => (g < 10 ? `${fmt1(g)}g` : fmtWeight(g));

// "≈ 1.2kg cooked" for foods that change weight when cooked (rice, pasta, meat), else ''
const cookedNote = (food, grams) => { const k = cookedFactorOf(food); return k !== 1 ? `≈ ${fmtWeight(grams * k)} cooked` : ''; };

// Evening reminders by the day they fall on: a frozen box moves to the fridge the night before it's eaten
function eveningReminders(boxes, { thaw = true } = {}) {
  const byDay = DAYS.map(() => []);
  const groups = {};
  boxes.filter(b => thaw && b.place === 'freezer').forEach(b => {
    const k = `${b.d}|${b.meal.id}`;
    (groups[k] = groups[k] || { d: b.d, meal: b.meal, n: 0 }).n++;
  });
  Object.values(groups).forEach(({ d, meal, n }) => byDay[d - 1].push(
    `Tonight: move ${DAYS[d]}'s ${n > 1 ? `${n} ${meal.name} boxes` : `${meal.name} box`} from freezer to fridge`));
  if (state.prep.mode === 'two' && boxes.some(b => b.session === 1)) byDay[state.prep.second].push('Tonight: prep session 2 — see 📦 Boxes');
  return byDay;
}
const remindersHtml = list => list.length
  ? `<div class="mt-2 text-xs text-sky-200 bg-sky-950/40 border border-sky-800/50 rounded-lg px-3 py-2 space-y-0.5">${list.map(r => `<div>🌙 ${esc(r)}</div>`).join('')}</div>` : '';

// Step 5, Day by day: tonight's freezer → fridge moves for the next day, one tick per meal
// (grouped by meal, listing the slots each box is for). Ticks live in state.checked['thaw:<day eaten>|<mealId>'].
function thawHtml(boxes, n) {
  const groups = {};
  boxes.filter(b => b.place === 'freezer' && b.d - 1 === n).forEach(b => {
    (groups[b.meal.id] = groups[b.meal.id] || { meal: b.meal, d: b.d, boxes: [] }).boxes.push(b);
  });
  const list = Object.values(groups);
  if (!list.length) return '';
  const tonight = n === todayIndex();
  return `
    <div class="mt-2 rounded-lg border px-3 py-2 space-y-2 ${tonight ? 'bg-sky-950/60 border-sky-500/70' : 'bg-sky-950/40 border-sky-800/50'}">
      <div class="text-xs font-semibold text-sky-200">🌙 ${DAYS[n]} night${tonight ? ' (tonight)' : ''}: 🧊 freezer → fridge for ${DAYS[n + 1]}</div>
      ${list.map(g => {
        const key = `thaw:${g.d}|${g.meal.id}`;
        const done = !!state.checked[key];
        const slots = g.boxes.map(b => `${b.label.toLowerCase()}${whoTag(b)}`).join(', ');
        return `<label class="flex items-start gap-2 text-sm cursor-pointer">
          <input type="checkbox" data-action="toggle-check" data-id="${esc(key)}" ${done ? 'checked' : ''} class="w-5 h-5 mt-0.5 accent-emerald-400 shrink-0" aria-label="Moved ${esc(g.meal.name)} to the fridge">
          <span class="${done ? 'line-through text-slate-400' : 'text-slate-100'}">Move <b>${plural(g.boxes.length, 'box', 'boxes')} of ${esc(g.meal.name)}</b> to the fridge
            <span class="block text-xs ${done ? 'text-slate-500' : 'text-sky-200/80'}">For ${DAYS[g.d]}'s ${slots}</span></span>
        </label>`;
      }).join('')}
    </div>`;
}

// Day by day, when there's nothing to thaw: say why, so the freezer → fridge reminders aren't a mystery
function noThawNote(boxes) {
  if (boxes.some(b => b.place === 'freezer')) return '';
  const planned = state.meals.filter(m => mealCounts()[m.id]);
  if (!planned.length) return '';
  const batches = planned.filter(isBatchMeal);
  const multi = planned.filter(m => servingsOf(m) > 1);
  const why = !batches.length && multi.length
    ? `${multi.map(m => esc(m.name)).join(', ')} ${multi.length > 1 ? 'make' : 'makes'} several portions but ${multi.length > 1 ? 'have' : 'has'} no 🔗 ratio ingredients, so there's nothing to batch cook`
    : !batches.length
    ? "every planned meal is cooked fresh on the day. Making a one-portion recipe in bulk (like burritos)? Edit it on the Meals tab and tick 🍱 Make ahead on prep day"
    : !batches.some(freezesOf)
      ? `none of your batch meals (${batches.map(m => esc(m.name)).join(', ')}) is set to 🧊 Freezes well — tick it in the meal editor`
      : state.prep.mode === 'two'
        ? 'with two prep days every box is eaten within its fridge life'
        : 'every box is eaten within its fridge life, so nothing needs the freezer';
  return `<p class="text-xs text-sky-200/80 bg-sky-950/30 border border-sky-800/40 rounded-lg px-3 py-2">🧊 No freezer → fridge moves this week: ${why}.</p>`;
}
