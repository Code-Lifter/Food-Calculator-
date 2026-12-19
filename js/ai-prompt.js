// ai-prompt.js — 🤖 Make your own with AI: the prompt to copy into ChatGPT, Claude etc., and reading the answer back in.

// The prompt is the request, the format and any foods marked 👎, nothing else about the person: it's short, and it's
// about to be pasted into someone else's website. So the AI doesn't know the pantry, and sends every food it uses.
const AI_DEFAULT_ASK = 'A good mix to get me started: 2 breakfasts, 3 lunches or dinners that cook in a batch, and 2 snacks.';

// Shown to the AI as the shape to copy, so it has to import cleanly as it is
const AI_SAMPLE = `{
  "foods": [
    { "name": "Turkey mince (lean)", "category": "meat & fish", "cals": 140, "protein": 21, "carbs": 0, "fat": 6, "fibre": 0, "micros": { "satFat": 1.7, "sugars": 0, "sodium": 70, "iron": 1 }, "packGrams": 500, "packLabel": "500g pack", "pricePerPack": 8, "shortLife": true },
    { "name": "Black beans (canned, drained)", "category": "dry goods", "cals": 115, "protein": 8, "carbs": 16, "fat": 0.5, "fibre": 7, "packGrams": 240, "packLabel": "400g can", "pricePerPack": 1.5 },
    { "name": "Corn tortillas", "category": "dry goods", "cals": 220, "protein": 5.5, "carbs": 44, "fat": 2.8, "fibre": 6, "packGrams": 300, "packLabel": "12 pack", "pricePerPack": 4, "unit": "tortilla", "unitGrams": 25 },
    { "name": "Sour cream (light)", "category": "dairy", "cals": 130, "protein": 4, "carbs": 6, "fat": 10, "packGrams": 300, "packLabel": "300g tub", "pricePerPack": 3 }
  ],
  "meals": [
    { "name": "Turkey & Black Bean Tacos", "types": ["lunch", "dinner"], "servings": 4, "fridgeDays": 3, "freezes": true, "prepAhead": false,
      "items": [
        { "food": "Turkey mince (lean)", "grams": 600, "mode": "ratio" },
        { "food": "Black beans (canned, drained)", "grams": 480, "mode": "ratio" },
        { "food": "Corn tortillas", "grams": 75, "mode": "fixed" },
        { "food": "Sour cream (light)", "grams": 20, "mode": "range", "min": 0, "max": 40 }
      ],
      "method": ["Brown the mince in a hot pan", "Stir in the beans and simmer 10 min", "On the day: warm the tortillas, fill, and top with the sour cream"] }
  ],
  "supplements": []
}`;

function aiPrompt(ask = '') {
  const off = twoPeople() ? everyone().flatMap(i => [
    ...dislikesOf(i).foods.map(id => foodById(id) || state.foods.find(f => String(f.id) === id)),
    ...dislikesOf(i).meals.map(id => state.meals.find(m => String(m.id) === id))]).filter(Boolean).map(x => x.name) : [];
  return `You are helping me add meals to my weekly meal planner app. I will paste your answer straight into it.

WHAT I WANT
${ask.trim() || AI_DEFAULT_ASK}
${off.length ? `\nDO NOT USE\n${[...new Set(off)].join('; ')}\n` : ''}
HOW TO ANSWER
Reply with one JSON code block and nothing else: no comments in it, no trailing commas, plain numbers (no "g" or "kcal" after them). It has three lists, "foods", "meals" and "supplements"; leave a list empty if it isn't needed. Don't add ids.

FOODS: every food your meals use, once each
- All nutrition is per 100 g, raw or as sold (dry rice, raw meat, drained cans). "cals" is kcal, not kJ. Use realistic label values.
- Needed: "name", "category" (one of: ${CATEGORIES.map(([k]) => k).join(', ')}), "cals", "protein", "carbs", "fat".
- Nice to have: "fibre"; "packGrams", "packLabel" and "pricePerPack" (a usual supermarket pack, in ${state.currency}); "shortLife": true if it goes off within a few days; "unit" and "unitGrams" if it's counted (an egg, a slice).
- "micros", also per 100 g, only the ones you know (leave out the rest, don't put 0): ${NUTRIENTS.filter(([k]) => k !== 'fibre').map(([k, , unit]) => `${k} (${unit})`).join(', ')}.

MEALS
- "types": any of ${Object.keys(MEAL_TYPES).join(', ')}. "servings": how many portions one batch makes; 1 if it's cooked fresh.
- "items": each has "food" (the exact name from your "foods" list), "grams" (raw weight) and "mode":
  - "ratio": the main cooked ingredients. The grams are for the WHOLE batch, all servings together.
  - "fixed": the same for every portion. The grams are for ONE portion (1 banana = 120).
  - "range": an amount the app may adjust to hit my targets. Grams for ONE portion, plus "min" and "max". Good for rice, oil, cheese and sauces added on the day.
- "fridgeDays": 1 to 7. "freezes": true if it freezes well. "prepAhead": true only for a 1-serving meal that is boxed ahead for the week.
- "method": a short list of steps. Start a step with "On the day:" if it isn't part of the batch cooking.

SUPPLEMENTS: only if I asked for them
- "name", "dose", "doseUnit" (${DOSE_UNITS.join(', ')}), "timing" (${TIMINGS.map(([k]) => k).join(', ')}), "servingsPerPack", "pricePerPack", and "kcal", "protein", "carbs", "fat" and "micros" per dose.

EXAMPLE OF THE FORMAT (copy the shape, not the food)
${AI_SAMPLE}

Before you answer, check that every "food" in every meal is in your "foods" list, spelled exactly the same, and that "ratio" grams are for the whole batch.`;
}

// Copies the prompt; where the browser blocks that, opens the preview with the text selected to copy by hand
function copyAiPrompt() {
  const out = $('ai-prompt-out');
  out.value = aiPrompt($('ai-ask').value);
  const done = () => toast('🤖 Copied. Paste it into ChatGPT, Claude or another AI, then bring the answer back here');
  const byHand = () => {
    out.closest('details').open = true;
    out.focus();
    out.select();
    if (document.execCommand('copy')) done(); else toast('Your browser blocked the copy: the text is selected, so press Ctrl/⌘ + C');
  };
  if (navigator.clipboard) navigator.clipboard.writeText(out.value).then(done, byHand); else byHand();
}

// An AI's answer: foods, meals and supplements in one go. Your own foods and meals are never changed
function importAiAnswer(data) {
  const list = Array.isArray(data) ? data : data && typeof data === 'object' && data.name ? [data] : null;
  const isMeal = x => x && Array.isArray(x.items);
  const all = list ? { foods: list.filter(x => !isMeal(x)), meals: list.filter(isMeal) } : data || {};
  if (!['foods', 'meals', 'supplements'].some(k => Array.isArray(all[k]) && all[k].length)) throw new Error('There are no foods, meals or supplements in that. Copy the whole answer, or ask the AI to reply with only the JSON.');
  importSection({ ...all, meals: Array.isArray(all.meals) ? all.meals : [] }, 'meals', { keepMine: true });
  $('json-modal').close();
  showTab(all.meals && all.meals.length ? 'meals' : all.foods && all.foods.length ? 'shopping' : 'target');
}
