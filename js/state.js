// state.js — Aisles, tags, rules, the default state, and the live app variables (state, draft, undo stacks, view-only toggles).

// Supermarket aisles in walking order; frozen last so it stays cold
const CATEGORIES = [
  ['produce', '🥦 Produce'], ['meat & fish', '🥩 Meat & fish'], ['dairy', '🥛 Dairy & eggs'],
  ['dry goods', '🥫 Dry goods'], ['frozen', '🧊 Frozen'], ['other', '🛒 Other']
];
// Shown before prices; picked on the shopping list
const CURRENCIES = { AUD: '$', GBP: '£' };
const currencySymbol = () => CURRENCIES[state.currency] || '£';

// Meal tags: one vocabulary for the weekly rules and the UI
const TAGS = {
  legume: 'Legume', fish: 'Fish', 'oily-fish': 'Oily fish', 'red-meat': 'Red meat', poultry: 'Poultry',
  egg: 'Egg', dairy: 'Dairy', 'veg-forward': 'Veg-forward', quick: 'Quick (under 15 min)', batch: 'Batch', treat: 'Treat'
};

// Weekly food rules. They count breakfasts, lunches and dinners (not snacks); `tag` rules count meals carrying that tag.
// When a week can't meet them all, they're relaxed in this order.
const RULE_DEFS = [
  { key: 'maxRepeats', kind: 'max', label: 'Same meal repeats', unit: 'at most', limit: WEEK_DAYS_MAX * MEALS_MAX }
];
const DEFAULT_RULES = { maxRepeats: 2 };

// `sizes` holds portions eaten per main slot when it isn't 1 (e.g. { dinner: 1.1 })
// Where today falls in the plan: days since the plan's start weekday (0–6), or -1 when today is past the plan
const todayPos = () => ((new Date().getDay() + 6) % 7 - state.week.start + 7) % 7;
const todayIndex = () => todayPos() < DAYS.length ? todayPos() : -1;
const cloneDay = day => JSON.parse(JSON.stringify(day));

// `override: true` (⚡) lets the fitter change ingredient amounts that day, not just portion sizes (fitMains)
const emptyDay = () => ({ breakfast: '', lunch: '', dinner: '', meal4: '', meal5: '', meal6: '', snacks: [], sizes: {}, flex: {}, locks: {} });
const emptyPlan = () => DAYS.map(emptyDay);
const emptyDraft = () => ({ id: null, items: [] });
const zero = () => ({ cals: 0, protein: 0, carbs: 0, fat: 0 });
const defaultState = () => withPeople({
  stats: {
    gender: 'male', unit: 'kg', weight: '', height: '', age: '', job: 'desk', trainingHrs: '0',
    bfPct: '', fatPct: '25', goal: 'maintain', cutSpeed: 'standard', bulkSpeed: 'standard', autoTargets: true
  },
  daily: zero(),
  foods: [],   // { id, name, grams, cals, protein, carbs, fat, … } — the pantry library; macros per 100g; grams = what the week plan uses
  meals: [],   // { id, name, type, types, servings, fridgeDays, freezes, items: [{ foodId, grams }] } — grams are for the whole batch
  plan: emptyPlan(),
  mealsPerDay: 3,
  supplements: [], // { id, name, dose, doseUnit, timing, days, servingsPerPack, pricePerPack, kcal, protein, carbs, fat, micros } — nutrition per dose
  checked: {},
  weightMode: 'raw', // how meal weights are shown and typed: 'raw' or 'cooked'
  energyUnit: 'kJ', // how the food form takes energy: 'kJ' (AU labels) or 'kcal'; foods always store kcal
  currency: 'GBP',
  viewDay: 0, // the day shown on phones in the week grid (set to today at start-up)
  rules: { ...DEFAULT_RULES },
  split: {}, // two people: { 'day|slot': true } where each eats their own main meal instead of the same one
  locks: {}, // { 'day|slot': true } — 🔒 main meals Auto-fill and 🎲 Shuffle week keep (portions still re-fitted)
  snackShare: {}, // two people: { 'day|snacks': true } on days they both get the same snacks (snacks.js)
  stock: {}, // { foodId: grams already at home } — taken off the shopping list; fresh food here is 🥬 used up first
  budget: 0, // 💷 the most to spend on the shop (0 = no cap); Auto-fill leans to cheaper meals to stay under it
  dish: {}, // { 'session|mealId': { total, pot } } — cooked batch weights typed into the dish-out calculator (dish.js)
  macroLean: { protein: 0, carbs: 0, fat: 0 }, // how far auto-fill aims each macro off its target (−0.2 … +0.2)
  week: { start: 0, days: 7 }, // the plan starts on weekday `start` (Monday = 0) and runs `days` days (1–10)
  prep: { mode: 'freezer', second: 2 }, // 'freezer' = one prep day (the day before the plan) + freezer; 'two' = that and the evening of day `second`
  tab: 'target'
});
// One or two people share the household (people.js). The fields above — stats, daily, plan, macroLean,
// supplements — are the person being viewed; `people` holds each person's own copy of them.
function withPeople(s) {
  s.people = [{ name: '', stats: s.stats, daily: s.daily, plan: s.plan, macroLean: s.macroLean, supplements: s.supplements, mealsPerDay: s.mealsPerDay, dislikes: { foods: [], meals: [] } }];
  s.person = 0;
  return s;
}

let state = defaultState();
let draft = emptyDraft();
let mbPicked = null;
let pendingDelete = null; // basket food id waiting for "Remove anyway"
let eraseArmed = false; // first click on Erase everything arms it for 4 seconds
let eraseTimer = null;
let pantryQuery = ''; // view-only: the pantry search box
let mealQuery = ''; // view-only: the Meals tab search box
let editingFoodId = null; // the food modal edits this food in place instead of adding one
let editingSuppId = null;
// view-only: the Ready tab's pill showing (a card's key, or 'all'), remembered in this browser
let readyPane = (() => { try { return localStorage.getItem('ready_pane') || 'shoppinglist'; } catch (e) { return 'shoppinglist'; } })();
// view-only: Day by day shows both people together instead of a page each, remembered in this browser
let dayBoth = (() => { try { return localStorage.getItem('day_both') === '1'; } catch (e) { return false; } })();
let microCardOpen = false; // view-only: the Ready tab's micronutrient card stays open across re-renders
let microView = 'avg'; // view-only: the micronutrient card shows the daily average ('avg') or the week total ('week')
const openBoxMeals = new Set(); // view-only: meals unfolded on the Boxes & storage card ('<session>|<mealId>'), kept across re-renders
const openMicroDays = new Set(); // Week tab days showing their 🥗 nutrients

// Undo/redo history: a snapshot of state after each commit (the open tab isn't part of it)
const HISTORY_LIMIT = 50;
let undoStack = [];
let redoStack = [];
let lastSnapshot = '';
let lastGroup = null;
let lastGroupAt = 0;
