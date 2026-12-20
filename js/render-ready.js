// render-ready.js — Step 6, Ready: box labels, shopping list, boxes & storage (with the cost), day by day.

// Calendar date of a plan day (0 = the plan's first day; -1 = the prep day before it). The plan is the one
// running today, or, if today falls after it, the next one
function planDate(d) {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  const pos = todayPos();
  date.setDate(date.getDate() - (pos < DAYS.length ? pos : pos - 7) + d);
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

// One printable label per box: where it goes, what it is, when it's eaten, how much, when it was made
function labelsHtml() {
  const { preps, boxes } = storagePlan();
  return [...boxes].sort((a, b) => a.session - b.session || a.place.localeCompare(b.place) || a.d - b.d).map(b => `
    <div class="box-label">
      <span class="box-label-place">${b.place === 'freezer' ? 'FREEZER' : 'FRIDGE'}</span>
      <b class="box-label-name">${esc(b.meal.name)}</b>
      ${twoPeople() ? `<span><b>For ${esc(personName(b.who))}</b></span>` : ''}
      <span>${DAYS[b.d]} · ${b.label} · ${planDate(b.d)}</span>
      <span>${boxShareText(b)}</span>
      <span>Made ${planDate(preps[b.session])}${b.place === 'over' ? ' · ⚠ past its fridge life' : ''}</span>
    </div>`).join('');
}

// The biggest square label (whole mm, 50 at most, 25 at least) that puts all n labels on one page.
// The printable area is taken as 186 × 255 mm, which fits A4 and US Letter with 10 mm margins; 2 mm gaps.
const LABEL_PAGE = { w: 186, h: 255, gap: 2, max: 50, min: 25 };
function fitLabels(n) {
  const { w, h, gap, max, min } = LABEL_PAGE;
  const fits = s => Math.floor((w + gap) / (s + gap)) * Math.floor((h + gap) / (s + gap)) >= n;
  let size = max;
  while (size > min && !fits(size)) size--;
  const sheet = $('labels-sheet');
  sheet.style.setProperty('--label', `${size}mm`);
  sheet.style.setProperty('--k', String(size / max));
  return size;
}

// Box counts, the busiest night for fridge space, and boxes that break their shelf life
function storageCard() {
  const { preps, boxes } = storagePlan();
  const cost = costHtml();
  // Nothing boxed (every meal cooked fresh): the card still carries the cost
  if (!boxes.length) return cost && `
    <div class="bg-slate-800 p-5 rounded-xl border border-slate-700 shadow-md space-y-3">
      <h2 class="text-lg font-bold text-slate-100">📦 Boxes &amp; storage</h2>
      <p class="text-sm text-slate-400">No prep boxes this week: every meal is made fresh.</p>
      ${cost}
    </div>`;
  const count = place => boxes.filter(b => b.place === place).length;
  // A fridge box waits from its prep night until the night before it's eaten; a frozen one only that last night
  let peak = 0, peakNight = -1;
  for (let n = -1; n < DAYS.length - 1; n++) {
    const inFridge = boxes.filter(b => b.place === 'freezer' ? n === b.d - 1 : preps[b.session] <= n && n < b.d).length;
    if (inFridge > peak) { peak = inFridge; peakNight = n; }
  }
  const over = boxes.filter(b => b.place === 'over');
  const cell = (label, value, note) => `
    <div class="bg-slate-900/60 p-3 rounded-lg border border-slate-700/50">
      <span class="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">${label}</span>
      <span class="text-lg font-bold text-slate-100">${value}</span>
      ${note ? `<span class="block text-[11px] text-slate-400">${note}</span>` : ''}
    </div>`;
  return `
    <div class="bg-slate-800 p-5 rounded-xl border border-slate-700 shadow-md space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-lg font-bold text-slate-100">📦 Boxes &amp; storage</h2>
        <button data-action="print-labels" class="no-print text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold py-1.5 px-3 rounded border border-slate-600 transition-colors">🏷️ Print box labels <span class="font-normal text-slate-400">· all on one page</span></button>
      </div>
      <p class="text-xs text-slate-400">${state.prep.mode === 'two'
        ? `Two prep days: ${prepDayName()}, and ${DAYS[state.prep.second]} evening.`
        : `One prep day on ${prepDayName()}: boxes eaten after their fridge life go in the freezer.`}
        <button data-goto="target" class="no-print underline">Change prep style</button></p>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        ${cell('🥛 Fridge boxes', count('fridge') + over.length, 'from the prep session')}
        ${cell('🧊 Freezer boxes', count('freezer'), count('freezer') ? 'thaw in the fridge the night before' : '')}
        ${cell('🥛 Most in the fridge', `${peak} at once`, `${peakNight < 0 ? prepDayName() : DAYS[peakNight]} night`)}
      </div>
      ${prepMealsHtml(preps, boxes)}
      ${over.length ? `<div class="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">⚠ Past their fridge life and the meal doesn't freeze: ${over.map(b => `<b>${esc(b.meal.name)}</b> (${DAYS[b.d]} ${b.label.toLowerCase()}, ${b.after} days after prep)`).join(', ')}. Move them earlier in the week on the Week tab${state.prep.mode === 'two' ? '' : ', or switch to two prep days'}.</div>` : ''}
      ${cost}
    </div>`;
}

// Boxes & storage: each prep session's meals, what goes into each batch (raw weights) and where its boxes go
function prepMealsHtml(preps, boxes) {
  const groups = boxGroups(boxes);
  return preps.map((_, i) => {
    const mine = groups.filter(g => g.session === i);
    if (!mine.length) return '';
    return `
      <div class="space-y-2 pt-1">
        <h3 class="text-sm font-bold text-brand">🗓️ ${esc(prepTitle(i, preps))}</h3>
        <div class="space-y-2">
          ${mine.map(g => {
            const portions = g.boxes.reduce((n, b) => n + b.size, 0);
            const items = batchIngredients(g);
            // Where the boxes go stays visible while the meal is folded, so a box that won't keep is never hidden
            const places = ['fridge', 'freezer', 'over'].map(p => [p, g.boxes.filter(b => b.place === p).length]).filter(([, n]) => n);
            return `
            <details class="box-meal bg-slate-900/60 rounded-lg border border-slate-700/50" data-box-meal="${esc(dishKey(g))}" ${openBoxMeals.has(dishKey(g)) ? 'open' : ''}>
              <summary>
                <span class="fold-arrow text-slate-400" aria-hidden="true">▸</span>
                <b class="flex-1 min-w-0 text-slate-100">${esc(g.meal.name)}</b>
                <span class="box-meal-chips">
                  <span class="chip">${g.meal.prepAhead ? '🍱 ' : ''}${plural(+portions.toFixed(2), 'portion')}</span>
                  ${places.map(([p, n]) => `<span class="chip ${PLACE_CHIPS[p]}">${n} × ${p === 'over' ? "⚠ won't keep" : STORAGE_PLACES[p]}</span>`).join('')}
                </span>
              </summary>
              <div class="px-3 pb-3 space-y-1.5">
              <div class="box-cols">
              ${items.length ? `<ul class="ing-list text-sm">${items.map(p => {
                const cooked = cookedNote(p.food, p.grams);
                return `<li>${ingPill(fmtWeight(p.grams), p.food, cooked ? ` <span class="text-slate-400">(${cooked})</span>` : '')}</li>`;
              }).join('')}</ul>` : ''}
              ${methodHtml(g.meal)}
              </div>
              <div class="space-y-1.5 pt-1">
                <p class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">📦 In each box</p>
                ${g.boxes.length > 1 ? '<p class="text-[11px] text-slate-400">Weigh the whole batch once it\'s cooked and type it in the calculator below. Leave out anything added on the day.</p>' : ''}
                <div class="box-cols">${boxContents(g).map(c => `
                  <div class="text-xs bg-slate-950/50 border border-slate-700/50 rounded-md px-2.5 py-1.5">
                    <div class="font-semibold text-slate-200 flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">${c.boxes.length > 1 ? `${c.boxes.length} boxes: ` : ''}${c.boxes.map(b => boxWhereHtml(b, g.boxes)).join('')}
                      <span class="font-normal text-brand">— ${c.boxes.length > 1 ? 'each ' : ''}${esc(boxShareText(c.boxes[0]))}</span></div>
                    <ul class="ing-list mt-1.5">${c.items.map(p => `<li>${ingPill(smallWeight(p.grams), p.food)}</li>`).join('')}</ul>
                    ${c.extras.length ? `<div class="text-slate-400 leading-relaxed mt-1 pt-1 border-t border-slate-700/50"><span class="text-amber-300">➕ On the side, added on the day:</span>
                      <ul class="ing-list mt-1">${c.extras.map(p => {
                      const cooked = cookedNote(p.food, p.grams);
                      return `<li>${ingPill(smallWeight(p.grams), p.food, cooked ? ` (${cooked})` : '')}</li>`;
                    }).join('')}</ul></div>` : ''}
                  </div>`).join('')}</div>
              </div>
              ${g.boxes.length > 1 ? dishHtml(g) : ''}
              </div>
            </details>`;
          }).join('')}
        </div>
      </div>`;
  }).join('');
}

// What the week costs: a section inside the Boxes & storage card
function costHtml() {
  const shop = shopCost();
  const supp = suppWeekCost();
  if (!shop.priced && !supp.priced) return '';
  const used = plannedGrams();
  let eaten = 0, unpriced = 0;
  Object.entries(used).forEach(([id, grams]) => {
    const f = foodById(id);
    const ppg = f && pricePerGram(f);
    if (ppg == null) unpriced++; else eaten += ppg * grams;
  });
  const meals = allPlans().reduce((sumAll, { plan, n }) => sumAll + plan.reduce((count, day) => count + dayPortions(day, n).length, 0), 0);
  const cell = (label, value, note) => `
    <div class="bg-slate-900/60 p-3 rounded-lg border border-slate-700/50">
      <span class="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">${label}</span>
      <span class="text-lg font-bold text-slate-100">${value}</span>
      ${note ? `<span class="block text-[11px] text-slate-400">${note}</span>` : ''}
    </div>`;
  return `
    <div class="space-y-2 pt-3 border-t border-slate-700/60">
      <h3 class="text-sm font-bold text-brand">💷 Cost</h3>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        ${shop.priced ? `
        ${cell('This shop', money(shop.total), 'whole packs')}
        ${cell('Food eaten', money(eaten), 'this week')}
        ${cell('Per day', money(eaten / DAYS.length))}
        ${cell('Per meal', meals ? money(eaten / meals) : '—', meals ? `average of ${meals} meals & snacks` : 'plan your week first')}` : ''}
        ${supp.priced ? cell('💊 Supplements', money(supp.total), 'per week, on top of food') : ''}
        ${shop.priced && budgetOn() ? cell('💷 Budget', money(state.budget), shop.total > state.budget
          ? `<span class="text-rose-400 font-semibold">▲ ${money(shop.total - state.budget)} over</span>`
          : `<span class="text-emerald-400 font-semibold">✓ ${money(state.budget - shop.total)} to spare</span>`) : ''}
      </div>
      ${shop.priced && budgetOn() && shop.total > state.budget ? '<p class="text-xs text-rose-300">Over budget: Auto-fill on the Week tab swaps in cheaper meals where it can, or add what you already have on the At home tab.</p>' : ''}
      <p class="text-xs text-slate-400">Rough supermarket prices. The shop costs more than the food eaten because packs are whole — leftovers (oil, oats, peanut butter) carry into next week.${shop.priced < shop.items || unpriced ? ' Foods without a price are left out.' : ''}</p>
    </div>`;
}

// Ready-tab shopping list for some foods; `suffix` keeps the top-up's ticks apart from the main shop's
function shopListHtml(foods, suffix, used) {
  return byAisle(foods).map(([label, list]) => `
    <div>
      <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400 pt-1">${label}</h3>
      <ul class="divide-y divide-slate-700/60">
        ${list.map(f => {
          const key = f.id + suffix;
          const b = buyInfo(f);
          return `
          <li class="flex items-center gap-3 py-2">
            <input type="checkbox" data-action="toggle-check" data-id="${key}" ${state.checked[key] ? 'checked' : ''} class="w-5 h-5 accent-emerald-400 shrink-0" aria-label="Got ${esc(f.name)}">
            <span class="flex-1 ${state.checked[key] ? 'line-through text-slate-400' : 'text-slate-100'}">
              <b>${esc(f.name)}</b> — ${b.text ? `<b>${b.text}</b> <span class="text-xs text-slate-400">(${fmt(f.grams)}g)</span>` : `${fmt(f.grams)}g`}${f.have > 0 ? ` <span class="text-xs text-sky-300">· 🏠 ${countUnit(f) ? plural(Math.round(f.have / countUnit(f).grams * 10) / 10, countUnit(f).word) : fmtWeight(f.have)} at home</span>` : ''} ${seasonPill(f)}
            </span>
            <span class="text-xs text-slate-400 shrink-0 text-right">${b.cost != null ? `${money(b.cost)}<br>` : ''}${fmt(f.cals * f.grams / 100)} kcal</span>
          </li>`;
        }).join('')}
      </ul>
    </div>`).join('');
}

// Foods fully covered by what's at home, listed under the shopping list
function atHomeNote() {
  const got = state.foods.filter(f => f.grams > 0 && haveOf(f) >= f.grams);
  if (!got.length) return '';
  return `<p class="text-xs text-slate-400 pt-2 border-t border-slate-700/60"><span class="text-sky-300 font-semibold">🏠 Already at home (${got.length}):</span> ${got.sort((a, b) => a.name.localeCompare(b.name)).map(f => esc(f.name)).join(', ')}. <button data-goto="stock" class="underline hover:text-slate-200">Change</button></p>`;
}

// Day by day: what the person being worked on eats on day d, headed by the day, or by their name when both share a day
function personDayHtml(d, boxes, named = false) {
  const day = state.plan[d], dt = dayTotals(day, d), boxAt = boxesBySlot(boxes);
  const row = (label, m, size = 1, flex = {}, box = null, extra = '') => `
    <div class="${m ? 'bg-slate-950/50 border border-slate-700/50 rounded-lg px-3 py-2' : 'px-3'}">
      <span class="${m ? 'text-lg font-bold text-brand' : 'text-slate-400'}">${label}:</span> ${m ? `<b class="text-lg text-slate-100">${esc(m.name)}</b>${size !== 1 ? ` <span class="text-slate-400">(${plural(size, 'portion')})</span>` : ''} <span class="text-xs text-slate-400">· ${fmt(slotTotals(m, size, flex).cals)} kcal</span>${portionItemsHtml(m, size, flex, box)}` : '<span class="text-slate-500">—</span>'}${extra}
    </div>`;
  const kcal = `<span class="text-sm font-semibold ${statusColor(dt.cals, state.daily.cals)}">${statusMark(dt.cals, state.daily.cals)}${fmt(dt.cals)} kcal <span class="font-normal text-slate-400">· ${macroLine(dt)}</span></span>`;
  return `
    <div class="flex flex-wrap justify-between gap-x-2 ${named ? 'mt-2 pt-2 border-t border-slate-700/60' : ''}">${named ? `<b class="text-brand">👤 ${esc(personName(state.person))}</b>` : `<b>${DAYS[d]}</b>`}${kcal}</div>
    <div class="text-sm text-slate-300 grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2">
      ${mainSlots().map(([slot, label]) => row(label, mealById(day[slot]), sizeOf(day, slot), flexOf(day, slot), boxAt.get(`${d}|${slot}`), suppLine(suppsOn(d).filter(x => x.timing === slot)))).join('')}
      ${day.snacks.map((id, i) => [mealById(id), i]).filter(([m]) => m).map(([m, i]) => row('Snack', m, sizeOf(day, snackKey(i)), flexOf(day, snackKey(i)), boxAt.get(`${d}|${snackKey(i)}`))).join('') || row('Snacks', null)}
      ${otherSuppRows(d)}
    </div>`;
}

// Every day for the people in `who`: one person's page, or both together inside each day. Freezer moves and evening jobs are the household's, so each person's page lists them
// all, with the same tick behind both.
function dayListHtml(who, boxes, evenings) {
  const both = who.length > 1;
  return `<div class="space-y-2">
    ${DAYS.map((_, d) => `<div data-day-card="${d}" class="bg-slate-900/60 p-3 rounded-lg border border-slate-700/50">
        ${both ? `<b>${DAYS[d]}</b>` : ''}
        ${who.map(i => withPerson(i, () => personDayHtml(d, boxes, both))).join('')}
        ${thawHtml(boxes, d)}
        ${remindersHtml(evenings[d])}
      </div>`).join('')}
  </div>`;
}
// With two people, Day by day is one page each, side by side. The page showing is the person being viewed, so it
// and the 👥 Viewing switch always agree. 👥 Both (dayBoth) lists the two together instead. The other page is inert: off screen, it shouldn't take Tab or clicks.
function dayPagesHtml(boxes, evenings) {
  if (!twoPeople()) return dayListHtml([state.person], boxes, evenings);
  return `
    <div class="day-switch no-print" role="group" aria-label="Whose days to show">
      ${everyone().map(i => `<button type="button" data-action="day-person" data-person="${i}" aria-pressed="${!dayBoth && i === state.person}">👤 ${esc(personName(i))}</button>`).join('')}
      <button type="button" data-action="day-both" aria-pressed="${dayBoth}">👥 Both</button>
    </div>
    ${dayBoth ? dayListHtml(everyone(), boxes, evenings) : `
    <div class="day-pages">
      <div class="day-track" style="transform: translateX(${-100 * state.person}%)">
        ${everyone().map(i => `<section class="day-page" aria-label="${esc(personName(i))}'s days" ${i === state.person ? '' : 'inert'}>
          <h3 class="text-base font-bold text-brand mb-2">👤 ${esc(personName(i))}</h3>
          ${dayListHtml([i], boxes, evenings)}
        </section>`).join('')}
      </div>
    </div>`}`;
}
// Switching person rebuilds the tab, so the new track is put back where the old one was and then slid across
function slideToPerson(i) {
  if (dayBoth) { setDayBoth(false, i); return; }
  const from = state.person;
  if (i === from || !state.people[i]) return;
  viewPerson(i);
  const track = document.querySelector('.day-track');
  if (!track) return;
  track.style.transition = 'none';
  track.style.transform = `translateX(${-100 * from}%)`;
  track.getBoundingClientRect(); // makes the browser take the start position before it animates
  track.style.transition = '';
  track.style.transform = `translateX(${-100 * i}%)`;
  document.querySelector(`.day-switch [data-person="${i}"]`)?.focus({ preventScroll: true });
}

// To or from 👥 Both. The two layouts differ a lot in height, so the day being read is kept where it was on screen
function setDayBoth(on, person = state.person) {
  if (on === dayBoth) return;
  const top = document.querySelector('.day-switch').getBoundingClientRect().bottom;
  const cards = () => [...document.querySelectorAll('.day-page:not([inert]) [data-day-card], .day-switch + div > [data-day-card]')];
  const reading = cards().find(c => c.getBoundingClientRect().bottom > top + 24); // not a day with only its edge left showing
  const day = reading?.dataset.dayCard, was = reading?.getBoundingClientRect().top;
  dayBoth = on;
  try { localStorage.setItem('day_both', on ? '1' : '0'); } catch (e) {}
  if (person !== state.person) viewPerson(person); else renderSummary();
  const now = cards().find(c => c.dataset.dayCard === day);
  // Part-way through a day, its start goes just under the names: the same spot inside it means something else now
  if (now) window.scrollBy({ top: now.getBoundingClientRect().top - Math.max(was, top + 8), behavior: 'instant' });
  document.querySelector('.day-switch [aria-pressed="true"]')?.focus({ preventScroll: true });
}

// The Ready tab shows one card at a time, picked from a row of pills above them (or every card, with "All").
// Cards are built as before; this keys each top-level card in #summary-content by its heading and adds the pills.
// The pill you pick is remembered in this browser (readyPane). Printing shows every card (styles.css).
const READY_PILLS = { micro: '🥗 Micros', shoppinglist: '🛒 Shopping', boxesstorage: '📦 Boxes', daybyday: '📅 Day by day' };
// "📅 Day by day — what to eat" → daybyday
const readyKey = card => {
  if (card.id === 'micro-card') return 'micro';
  const h2 = card.querySelector('h2');
  return h2 ? h2.textContent.split(/[·—]/)[0].replace(/[^a-z]/gi, '').toLowerCase().slice(0, 24) : '';
};
function readyPanes() {
  const box = $('summary-content');
  const cards = [...box.children].filter(c => (c.dataset.pane = readyKey(c)));
  if (!cards.length) return;
  const keys = cards.map(c => c.dataset.pane);
  if (readyPane !== 'all' && !keys.includes(readyPane)) readyPane = 'shoppinglist'; // e.g. a card that no longer exists, remembered from before
  const pill = (key, label) => `<button type="button" role="tab" data-action="ready-pane" data-value="${key}"
    class="ready-pill shrink-0 px-3 py-1.5 rounded-full border text-sm font-semibold whitespace-nowrap transition-colors">${label}</button>`;
  const micro = $('micro-card');
  if (micro) micro.open = true; // shown on its own pill, so always open
  box.insertAdjacentHTML('afterbegin', `
    <nav id="ready-pills" role="tablist" aria-label="Ready sections" class="no-print flex gap-1.5 overflow-x-auto sm:flex-wrap pb-1 -mx-1 px-1">
      ${cards.map(c => pill(c.dataset.pane, READY_PILLS[c.dataset.pane] || esc(c.querySelector('h2')?.textContent || 'Card'))).join('')}
      ${pill('all', '☰ All')}
    </nav>`);
  showReadyPane(readyPane, { remember: false });
}
function showReadyPane(key, { remember = true } = {}) {
  readyPane = key;
  if (remember) try { localStorage.setItem('ready_pane', key); } catch (e) {}
  document.querySelectorAll('#summary-content > [data-pane]').forEach(c => { c.hidden = key !== 'all' && c.dataset.pane !== key; });
  document.querySelectorAll('#ready-pills .ready-pill').forEach(b => {
    const on = b.dataset.value === key;
    b.setAttribute('aria-selected', on);
    if (on && remember) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

// "Copy meal plan", or with two people one button each plus one for both
function renderCopyMeals() {
  const button = (label, person) => `<button data-action="copy-meals"${person == null ? '' : ` data-person="${person}"`}
    class="flex-1 min-w-0 break-words bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-100 font-semibold py-2 px-3 rounded-lg transition-colors">${label}</button>`;
  $('copy-meals-buttons').innerHTML = twoPeople()
    ? everyone().map(i => button(`Copy ${esc(personName(i))}'s meal plan`, i)).join('') + button('Copy both meal plans')
    : button('Copy meal plan');
}

function renderSummary() {
  renderCopyMeals();
  const { main, topUp } = shopLists();
  const { boxes } = storagePlan();
  const evenings = eveningReminders(boxes, { thaw: false }); // freezer moves get tick boxes instead (thawHtml)
  const card = 'bg-slate-800 p-5 rounded-xl border border-slate-700 shadow-md space-y-3';
  const used = plannedGrams();

  $('summary-content').innerHTML = `
    ${microCard()}

    <div class="${card}">
      <h2 class="text-lg font-bold text-slate-100">🛒 Shopping list</h2>
      ${topUp.length ? `<h3 class="text-sm font-bold text-brand">Main shop — before prep 1 (${prepDayName()})</h3>` : ''}
      ${main.length ? shopListHtml(main, '', used) : emptyNote('Nothing on your shopping list yet.')}
      ${topUp.length ? `
        <div class="pt-3 border-t border-slate-700/60 space-y-2">
          <h3 class="text-sm font-bold text-brand">🥬 Mid-week top-up — ${DAYS[state.prep.second]}, before prep 2</h3>
          <p class="text-xs text-slate-400">Short-life fresh food needed only for prep 2 or later fresh meals, so it's bought fresh.</p>
          ${shopListHtml(topUp, ':top', used)}
        </div>` : ''}
      ${atHomeNote()}
      ${suppShopHtml()}
    </div>

    ${storageCard()}

    <div class="${card}">
      <h2 class="text-lg font-bold text-slate-100">📅 Day by day — what to eat</h2>
      <p class="text-xs text-slate-400">${twoPeople() ? 'One page each: tap a name or swipe to switch, or 👥 Both to see them together. ' : ''}Fresh meals list what to weigh out. Batch meals are one pre-portioned box each, with what's in it listed underneath (raw weights); + is what you add on the day. 🌙 marks what to do that evening — tick off each 🧊 freezer → fridge move once it's done.</p>
      ${noThawNote(boxes)}
      ${dayPagesHtml(boxes, evenings)}
    </div>`;
  readyPanes();
}
