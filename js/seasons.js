// seasons.js — 🌱 "In season" / "Not in season" pills on fresh fruit and veg wherever they're listed, for the place picked on step 2.

const SEASON_REGIONS = { au: 'Australia', nz: 'New Zealand', uk: 'UK & Ireland', med: 'Spain & the Mediterranean', us: 'United States' };
// Each row: what the food's name has to match, then its months in each region, in SEASON_REGIONS order.
// '9-2' = September to February, 'all' = all year, 'x' = hardly grown there, so it's imported.
// The first match wins, so narrower names come first (sweet potato before potato, tomatoes before cherries).
// Based on: NSW Health's seasonal guide, the 5+ A Day NZ availability chart ("plentiful" months), the British
// Dietetic Association's month list, a Spanish month-by-month table and the USDA SNAP-Ed seasonal guide. Crops a
// guide leaves out use that area's usual growing season. They're national guides: local seasons can be weeks off.
const SEASONS = [
  [/sweet potato|k[uū]mara|\byams?\b/, '3-8', 'all', 'x', '9-2', '9-2'],
  [/potato/, 'all', 'all', 'all', 'all', '9-2'],
  [/spring onion|green onion|scallion|shallot/, 'all', 'all', '1-10', 'all', '3-5'],
  [/onion/, 'all', 'all', '7-2', '4-12', '9-5'],
  [/tomato/, '9-5', '10-5', '7-10', '5-12', '6-8'],
  [/snow peas?|mange ?tout|sugar ?snap/, 'all', '10-3', '8-9', '2-5', '3-5'],
  [/\bpeas?\b/, '6-2', '11-2', '5-10', '2-5', '3-5,9-11'],
  [/(green|french|runner|string) beans?/, '9-2', '12-4', '6-10', '5-12', '6-11'],
  [/broccoli/, '3-11', 'all', '6-10', '9-4', '3-5,9-11'],
  [/brussels? sprout/, '6-8', '6-7', '9-2', '10-2', '9-2'],
  [/cauliflower/, '3-8', 'all', '6-11', '9-3', '9-2'],
  [/bok choy|pak choi|choy sum|wombok|chinese cabbage|asian greens/, '3-11', 'all', '6-10', '10-4', '12-2'],
  [/cabbage/, '3-11', 'all', '11-4', '10-3', '9-5'],
  [/\bkale\b|cavolo nero/, '4-9', 'all', '9-4', '10-3', '9-5'],
  [/rocket|arugula/, 'all', '9-5', '4-10', '4-9', '3-5,9-11'],
  [/lettuce|salad|baby spinach|mesclun/, 'all', 'all', '5-10', '4-9', '3-5,9-11'],
  [/spinach/, '6-8', 'all', '4-5,9-10', '10-5', '3-5,9-11'],
  [/silver ?beet|\bchard\b/, 'all', 'all', '6-12', '9-7', '9-5'],
  [/celery/, 'all', 'all', '9-1', '11-4', 'all'],
  [/chill?i|jalape/, '12-5', '1-5', '5-10', '6-10', '6-8'],
  [/capsicum|\bpeppers?\b/, '12-5', '11-4', '5-9', '4-9', '6-11'],
  [/cucumber/, '12-5', '10-4', '6-10', '4-9', '6-8'],
  [/eggplant|aubergine/, '12-5', '1-4', '5-10', '5-12', '6-8'],
  [/zucchini|courgette/, '9-2', '10-5', '6-10', '3-12', '6-8'],
  [/\bcorn\b|sweetcorn/, '12-5', '1-3', '8-10', '7-9', '6-8'],
  [/butternut/, 'all', '1-6', '9-2', '10-1', '9-2'],
  [/pumpkin|squash/, 'all', 'all', '8-2', '10-1', '9-2'],
  [/carrot/, '6-11', 'all', '7-4', 'all', 'all'],
  [/parsnip/, '4-9', '2-12', '8-4', '10-3', '9-2'],
  [/beetroot|\bbeets?\b/, '3-8', '11-4', 'all', '6-12', '6-2'],
  [/turnip|swede|rutabaga/, '4-9', '3-7', '6-2', '11-3', '9-5'],
  [/radish/, '6-8', 'all', '3-10', '3-5', '3-5,9-11'],
  [/\bleeks?\b/, '6-11', '1-9', '8-3', '9-7', '12-5'],
  [/asparagus/, '9-2', '10-12', '5-6', '3-6', '3-5'],
  [/artichoke/, '9-11', '10-12', '3-5', '10-5', '3-5'],
  [/fennel/, '4-9', '4-8', '7-8', '11-3', '9-2'],
  [/rhubarb/, 'all', '4-10', '3-9', '3-5', '3-5'],
  [/mushroom/, 'all', 'all', 'all', 'all', 'all'],
  [/garlic/, '11-2', 'all', '7-9', '3-8', '3-11'],
  [/ginger/, '2-9', 'x', 'x', 'x', '9-11'],
  [/okra/, '12-2', 'x', 'x', 'x', '6-8'],
  [/basil/, '11-4', '11-4', '6-9', '5-10', '6-8'],
  [/coriander|cilantro|parsley|\bmint\b|chives?|\bdill\b|thyme|rosemary|\bsage\b|oregano/, 'all', 'all', '5-10', 'all', 'all'],
  [/avocado/, '3-11', '9-3', 'x', '10-4', '12-8'],
  [/grapefruit/, 'all', '5-1', 'x', '11-3', '12-2'],
  [/\bgrapes?\b/, '12-5', '2-3', 'x', '8-12', '9-11'],
  [/mandarin|clementine|tangerine|satsuma|tangelo/, '6-11', '5-8,10-3', 'x', '9-3', '12-2'],
  [/\boranges?\b/, '6-2', '8-2', 'x', '10-5', '12-2'],
  [/\blemons?\b/, '6-8', 'all', 'x', '10-6', 'all'],
  [/\blimes?\b/, '1-6', '3-5', 'x', 'x', 'all'],
  [/pineapple/, '9-2', 'x', 'x', 'x', 'x'],
  [/\bapples?\b/, '3-11', '2-12', '10-2', '9-4', 'all'],
  [/\bpears?\b|nashi/, '3-11', '2-11', '9-2', '6-4', '9-2'],
  [/banana/, 'all', 'x', 'x', 'all', 'x'],
  [/papaya|paw ?paw/, 'all', 'x', 'x', 'x', 'x'],
  [/mango/, '12-2', 'x', 'x', '7-11', '6-11'],
  [/strawberr/, '9-2', '10-3', '5-9', '2-5', '3-8'],
  [/blueberr/, '12-2', '12-2', '7-8', '6-8', '6-8'],
  [/raspberr/, '12-2', '12-3', '6-9', '5-8', '6-11'],
  [/blackberr/, '12-2', '12-3', '7-10', '6-8', '6-8'],
  [/kiwi/, '3-8', '5-11', 'x', '9-4', '9-5'],
  [/watermelon/, '9-5', '1-3', 'x', '5-9', '6-8'],
  [/melon|cantaloupe/, '12-5', '1-3', 'x', '5-9', '6-8'],
  [/peach|nectarine/, '12-2', '1-3', 'x', '4-9', '6-8'],
  [/\bplums?\b/, '12-5', '1-3', '8-9', '5-9', '6-8'],
  [/apricot/, '12-2', '12-2', 'x', '4-7', '3-8'],
  [/cherr(y|ies)/, '12-2', '12-1', '6-8', '4-6', '6-8'],
  [/passion ?fruit/, 'all', '3-5', 'x', 'x', 'x'],
  [/persimmon/, '3-8', '5-6', 'x', '9-1', '9-11'],
  [/pomegranate/, '3-5', 'x', 'x', '9-11', '9-11'],
  [/\bfigs?\b/, '2-4', '2-4', 'x', '6-9', '6-8'],
  [/lychee/, '12-2', 'x', 'x', 'x', 'x'],
  [/feijoa/, '3-5', '4-6', 'x', 'x', 'x']
];
// Processed food sitting in the Produce aisle keeps all year, so it gets no pill
const NOT_FRESH = /frozen|canned|tinned|dried|juice|paste|powder|pickled/;

// Where you are, kept in this browser rather than the session: a shared plan or the example shouldn't move you.
// Until one is picked it's guessed from the device's time zone ('' = somewhere the table doesn't cover).
function guessRegion() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  if (/^Australia\//.test(tz)) return 'au';
  if (/^Pacific\/(Auckland|Chatham)$/.test(tz)) return 'nz';
  if (/^Europe\/(London|Belfast|Dublin|Jersey|Guernsey|Isle_of_Man)$/.test(tz)) return 'uk';
  if (/^(Europe\/(Madrid|Lisbon|Rome|Athens|Malta|San_Marino|Vatican|Gibraltar)|Africa\/Ceuta|Asia\/Nicosia)$/.test(tz)) return 'med';
  if (/^America\/(New_York|Detroit|Chicago|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Indiana\/.+|Kentucky\/.+|North_Dakota\/.+)$/.test(tz)) return 'us';
  return '';
}
let seasonRegion = (() => {
  let saved = null;
  try { saved = localStorage.getItem('season_region'); } catch (e) {}
  return saved === '' || SEASON_REGIONS[saved] ? saved : guessRegion();
})();
function setSeasonRegion(region) {
  seasonRegion = SEASON_REGIONS[region] ? region : '';
  try { localStorage.setItem('season_region', seasonRegion); } catch (e) {}
  renderAll();
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthRanges = text => text.split(',').map(r => r.split('-').map(Number));
// '9-2' runs over New Year, so it's September onwards or up to February
const monthIn = (text, month) => text === 'all' || (text !== 'x' && monthRanges(text).some(([a, b]) => (a <= b ? month >= a && month <= b : month >= a || month <= b)));
const monthsText = text => monthRanges(text).map(([a, b]) => `${MONTHS[a - 1]} to ${MONTHS[b - 1]}`).join(' and ');

// A food's season here: 'in', 'out' or 'imported', with its months; null when it isn't fresh produce or isn't in the table
function seasonOf(f, month = new Date().getMonth() + 1) {
  const name = String(f.name).toLowerCase();
  if (!seasonRegion || meta(f).category !== 'produce' || NOT_FRESH.test(name)) return null;
  const row = SEASONS.find(([match]) => match.test(name));
  if (!row) return null;
  const months = row[1 + Object.keys(SEASON_REGIONS).indexOf(seasonRegion)];
  return { status: months === 'x' ? 'imported' : monthIn(months, month) ? 'in' : 'out', months };
}

// `extraClass`: 'ing-season' is the smaller one that sits inside an ingredient pill
function seasonPill(f, extraClass = '') {
  const s = seasonOf(f);
  if (!s) return '';
  const place = SEASON_REGIONS[seasonRegion];
  const [cls, label, why] = {
    in: ['chip-brand', '🌱 In season', s.months === 'all' ? `All year in ${place}` : s.status === 'in' ? `${place}: ${monthsText(s.months)}` : ''],
    out: ['chip-amber', 'Not in season', s.status === 'out' ? `${place}: ${monthsText(s.months)}` : ''],
    imported: ['', '🌍 Imported', `Hardly grown in ${place}, so it has no local season`]
  }[s.status];
  return `<span class="chip ${cls} ${extraClass}" title="${esc(why)}">${label}</span>`;
}

// A whole meal: how many of its fresh fruit and veg are in season now ('' when it has none we know)
function mealSeasonChip(m) {
  const fresh = m.items.map(itemFood).filter(Boolean).map(f => [f, seasonOf(f)]).filter(([, s]) => s);
  if (!fresh.length) return '';
  const off = fresh.filter(([, s]) => s.status !== 'in').map(([f]) => f.name);
  return off.length
    ? `<span class="chip chip-amber" title="Not in season here: ${esc(off.join(', '))}">${fresh.length - off.length} of ${fresh.length} fruit &amp; veg in season</span>`
    : '<span class="chip chip-brand" title="All of its fresh fruit and veg">🌱 All in season</span>';
}

// Step 2, under the search box: the month, the place and how much of the pantry's fruit and veg is in season
function seasonNote() {
  if (!seasonRegion) return '🌱 Pick where you live to see which fruit and veg are in season.';
  const known = state.foods.map(f => seasonOf(f)).filter(Boolean);
  if (!known.length) return '';
  return `🌱 ${MONTHS[new Date().getMonth()]} in ${SEASON_REGIONS[seasonRegion]}: ${known.filter(s => s.status === 'in').length} of your ${known.length} fresh fruit and veg are in season. A national guide, so your area can differ by a few weeks.`;
}
function renderSeasons() {
  $('season-region').innerHTML = Object.entries(SEASON_REGIONS).map(([k, label]) => `<option value="${k}">📍 ${esc(label)}</option>`).join('') + '<option value="">📍 Somewhere else (no seasons)</option>';
  $('season-region').value = seasonRegion;
  $('season-note').textContent = seasonNote();
}
