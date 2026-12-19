// snacks.js — Snacks on the Week tab: portion sizes, 🔒 locks, 👥 Same / 👤 Own, and the Snacks box in each day.

// A day's snacks are a list (day.snacks), so what belongs to one is kept under its place in the list:
// day.sizes.snack0, day.flex.snack0 (↕ and ⚡ amounts) and day.locks.snack0. Main meals' locks are shared by the
// household (state.locks); a snack's lock lives in the day because snacks are usually each person's own.
const snackKey = idx => `snack${idx}`;
const isSnackLocked = (day, idx) => !!(day.locks && day.locks[snackKey(idx)]);

// Takes a snack out, moving the size, amounts and lock of the ones after it along with them
function removeSnack(day, idx) {
  const n = day.snacks.length;
  day.snacks.splice(idx, 1);
  [day.sizes, day.flex, day.locks].forEach(map => {
    if (!map) return;
    for (let i = idx; i < n; i++) {
      if (map[snackKey(i + 1)] != null) map[snackKey(i)] = map[snackKey(i + 1)];
      else delete map[snackKey(i)];
    }
  });
}
// Takes out every snack that `gone(id)` is true for
function dropSnacks(day, gone) {
  for (let i = day.snacks.length - 1; i >= 0; i--) if (gone(day.snacks[i])) removeSnack(day, i);
}
// Puts a snack in place `idx`: a usual portion until the day is fitted. A lock stays, as it does on a main meal
function putSnack(day, idx, id) {
  day.snacks[idx] = id;
  delete day.sizes[snackKey(idx)];
  delete day.flex[snackKey(idx)];
}
// Copies a day's 🔒 snacks (with their portions) into a new one: what Auto-fill and 🎲 Shuffle week start from
function keepLockedSnacks(from, day) {
  if (!from) return;
  from.snacks.forEach((id, i) => {
    if (!isSnackLocked(from, i) || !mealById(id)) return;
    const key = snackKey(day.snacks.length);
    day.snacks.push(id);
    day.locks[key] = true;
    if (sizeOf(from, snackKey(i)) !== 1) day.sizes[key] = sizeOf(from, snackKey(i));
  });
}
const lockedSnackCount = () => allPlans().reduce((n, { plan }) => n + plan.reduce((s, day) =>
  s + day.snacks.filter((id, i) => isSnackLocked(day, i) && mealById(id)).length, 0), 0);

// Two people: snacks are each person's own unless that day is marked 👥 Same (the opposite of main meals)
const snacksShared = d => twoPeople() && state.snackShare[`${d}|snacks`] === true;
// Who a snack picked on day d has to suit
const snackEaters = d => (snacksShared(d) ? everyone() : [state.person]);

// On a 👥 Same day person i gets the viewed person's snacks and locks (portions stay their own). If they won't eat
// one (👎) the day goes back to 👤 Own instead. Returns true when their snacks changed. Called by syncPartners
function syncSnacks(i, d, mine, theirs) {
  if (!snacksShared(d)) return false;
  if (mine.snacks.some(id => !eats(i, mealById(id)))) { delete state.snackShare[`${d}|snacks`]; return false; }
  const changed = mine.snacks.join('|') !== theirs.snacks.join('|');
  if (changed) {
    // A snack they already had keeps the portion they set
    const sizes = new Map(theirs.snacks.map((id, n) => [id, sizeOf(theirs, snackKey(n))]));
    dropSnacks(theirs, () => true);
    mine.snacks.forEach((id, n) => {
      putSnack(theirs, n, id);
      if ((sizes.get(id) || 1) !== 1) theirs.sizes[snackKey(n)] = sizes.get(id);
    });
  }
  theirs.locks = { ...mine.locks };
  return changed;
}

// --- Buttons ---
function toggleSnackLock(d, idx) {
  const day = state.plan[d], m = mealById(day.snacks[idx]);
  if (!m) return;
  const lock = !isSnackLocked(day, idx);
  day.locks = day.locks || {};
  if (lock) day.locks[snackKey(idx)] = true; else delete day.locks[snackKey(idx)];
  commit();
  toast(lock ? `🔒 ${m.name} stays on ${DAYS[d]} when you shuffle or auto-fill` : `🔓 ${DAYS[d]}'s ${m.name} unlocked`, { undoable: true });
}
function toggleSnackShare(d) {
  const key = `${d}|snacks`, other = personName(1 - state.person);
  const same = !state.snackShare[key];
  if (same) state.snackShare[key] = true; else delete state.snackShare[key];
  commit();
  // syncSnacks turns it back off when the other person won't eat one of them
  if (same && !state.snackShare[key]) { toast(`${other} doesn't eat one of these snacks (👎), so they stay separate`); return; }
  toast(same ? `${DAYS[d]} snacks: ${other} now gets the same as ${personName(state.person)}` : `${DAYS[d]} snacks: each of you has your own again`, { undoable: true });
}

// --- Rendering ---
// Under a snack: everything in it (many are a single food), with ↕ / ⚡ on the amounts the planner picked
function snackAmounts(day, idx) {
  const fx = flexOf(day, snackKey(idx));
  return amountsList(slotItems(mealById(day.snacks[idx]), sizeOf(day, snackKey(idx)), fx)
    .filter(p => p.grams > 0 || p.mode === 'range').map(p => [p, amountMark(p, fx)]));
}

// The Snacks box in a day: the same controls as a main meal on every snack. `pickBtn` opens the meal picker
function snacksBoxHtml(day, d, boxAt, pickBtn) {
  const same = snacksShared(d);
  const other = twoPeople() ? 1 - state.person : -1;
  const theirs = other >= 0 && !same ? planOf(other)[d].snacks.map(mealById).filter(Boolean) : [];
  const share = other < 0 ? '' : `<button data-action="toggle-snack-share" data-day="${d}" aria-pressed="${same}"
      title="${same ? 'You both get the same snacks today. Press to go back to your own.' : `Your snacks are your own. Press to give ${esc(personName(other))} the same ones today.`}"
      class="normal-case font-semibold px-1.5 py-0.5 rounded border transition-colors ${same ? 'border-emerald-700 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/40' : 'border-slate-700 text-slate-400 hover:text-slate-200'}">${same ? '👥 Same' : '👤 Own'}</button>`;
  const btn = 'shrink-0 rounded-lg px-2 py-1.5 text-sm border transition-colors';
  const row = (id, s) => {
    const m = mealById(id);
    if (!m) return '';
    const size = sizeOf(day, snackKey(s)), locked = isSnackLocked(day, s), name = esc(m.name);
    const no = snackEaters(d).filter(i => !eats(i, m));
    return `
      <div class="pt-2 border-t border-slate-700/60">
        <div class="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 mb-1">
          <span>Snack ${s + 1}${size !== 1 ? ` <span class="text-brand">· ${plural(size, 'portion')}</span>` : ''}</span>
          <button data-action="remove-snack" data-day="${d}" data-idx="${s}" data-confirm="Click again to remove" title="Remove this snack"
            class="px-1.5 py-0.5 rounded border border-slate-700 hover:border-rose-500 hover:text-rose-300 transition-colors"><span class="sr-only">Remove snack ${name}</span><span aria-hidden="true">✕</span></button>
        </div>
        ${no.length ? `<div class="mb-1 text-[11px] font-semibold text-rose-300">👎 ${no.map(i => `${esc(personName(i))} doesn't eat ${esc(wontEat(i, m))}`).join(' · ')}</div>` : ''}
        <div class="flex gap-2 items-center">
          ${pickBtn(d, 'snack', m, '', s)}
          <input type="number" min="0.25" max="3" step="0.05" value="${size}" data-action="set-size" data-day="${d}" data-slot="${snackKey(s)}"
            aria-label="${name} portions" title="Portions eaten. Fitting the day leaves this as you set it"
            class="w-16 shrink-0 bg-slate-900 border border-slate-700 rounded-lg px-1 py-1.5 text-sm text-slate-100 text-center focus:outline-none focus:border-brand">
          ${locked ? '' : `<button data-action="reroll" data-day="${d}" data-slot="snack" data-idx="${s}" title="Re-roll: swap in a different snack that fits the day" aria-label="Re-roll snack ${name}"
            class="${btn} bg-slate-700 hover:bg-slate-600 border-slate-600">🎲</button>`}
          <button data-action="toggle-snack-lock" data-day="${d}" data-idx="${s}" aria-pressed="${locked}" aria-label="Lock snack ${name}"
            title="${locked ? 'Locked: Auto-fill and 🎲 Shuffle week keep this snack and its portion. Press to unlock.' : 'Lock this snack so Auto-fill and 🎲 Shuffle week keep it.'}"
            class="${btn} ${locked ? 'bg-emerald-950/50 border-brand' : 'bg-slate-700 hover:bg-slate-600 border-slate-600 opacity-60 hover:opacity-100'}">${locked ? '🔒' : '🔓'}</button>
        </div>
        ${snackAmounts(day, s)}
        ${boxPlaceNote(boxAt.get(`${d}|${snackKey(s)}`))}
      </div>`;
  };
  return `
    <div class="week-box space-y-2">
      <div class="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wide"><span>Snacks <span class="normal-case font-normal">· ${day.snacks.length}/${MAX_SNACKS}</span></span>${share}</div>
      ${theirs.length ? `<div class="text-[11px] text-slate-400">${esc(personName(other))} has: <b>${theirs.map(m => esc(m.name)).join(', ')}</b></div>` : ''}
      ${day.snacks.map(row).join('')}
      ${day.snacks.length < MAX_SNACKS
        ? `<div class="flex">${pickBtn(d, 'snack', null, '+ Add a snack')}</div>`
        : `<p class="text-[11px] text-slate-400">${MAX_SNACKS} snacks is the most for one day</p>`}
    </div>`;
}
