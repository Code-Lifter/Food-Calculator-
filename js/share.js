// share.js — Share links: a full copy of the planner compressed into the URL hash.

// --- Share link: everything 💾 Save would put in a file, packed into the URL hash ---
// Opened from disk, the page's own address means nothing to anyone else, so links point at the website
const SITE_URL = 'https://code-lifter.github.io/Food-Calculator-/';
const LONG_LINK = 8000; // characters; past this some chat apps cut a link short, so the box suggests a file too
let incomingShare = null; // decoded payload from the URL, until loaded or dismissed

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromBase64Url(text) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
const streamBytes = async (bytes, transform) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

// 'z' = deflate-compressed JSON, 'j' = plain JSON (browsers without CompressionStream)
async function encodeShare(payload) {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (typeof CompressionStream === 'undefined') return `j${toBase64Url(json)}`;
  return `z${toBase64Url(await streamBytes(json, new CompressionStream('deflate-raw')))}`;
}
async function decodeShare(code) {
  const bytes = fromBase64Url(code.slice(1));
  const json = code[0] === 'z' ? await streamBytes(bytes, new DecompressionStream('deflate-raw')) : bytes;
  return JSON.parse(new TextDecoder().decode(json));
}

// The same as the saved file, minus ingredient snapshots, which loading rebuilds from the foods
function planPayload() {
  stashPerson();
  const s = JSON.parse(JSON.stringify(state));
  const ids = new Set(s.foods.map(f => f.id));
  s.meals.forEach(m => m.items.forEach(i => { if (ids.has(i.foodId)) delete i.snap; }));
  return { v: 1, kind: 'plan', state: s };
}

async function shareLink() {
  const base = location.protocol === 'file:' ? SITE_URL : location.href.split('#')[0];
  const url = `${base}#share=${await encodeShare(planPayload())}`;
  $('share-out').innerHTML = `
    <div class="bg-slate-800 p-4 rounded-xl border border-slate-700 shadow-md space-y-2">
      <label for="share-url" class="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Link to a full copy of your planner</label>
      <input id="share-url" readonly value="${esc(url)}" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-emerald-400 text-xs font-mono focus:outline-none focus:border-brand">
      <p class="text-xs text-slate-400">Opens the planner with everything in it: targets, pantry, meals, week, food at home and ticks. It's a copy from right now, so later changes on either side don't carry over.</p>
      <p class="text-xs text-amber-300">⚠ That includes ${twoPeople() ? "both people's names and body stats" : 'your body stats'}. Anyone with the link can see them.</p>
      ${url.length > LONG_LINK ? `<div class="flex flex-wrap items-center gap-2 text-xs text-slate-400">
        <span class="flex-1 min-w-[12rem]">It's a long link (${fmt(url.length)} characters), and some chat apps cut those short. If it won't open, send the file instead: they open it with 📂 Load.</span>
        <button data-action="export" class="bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-200 font-semibold py-1.5 px-3 rounded-lg transition-colors">💾 Save as a file</button>
      </div>` : ''}
    </div>`;
  $('share-url').addEventListener('focus', e => e.target.select());
  copyText(url, 'Link copied — a full copy of your planner');
}

// Nothing here to lose: no foods, meals or plan, and no stats typed in
const plannerIsEmpty = () => !state.foods.length && !state.meals.length && planIsEmpty() && !state.stats.weight && !state.daily.cals;

function loadShared() {
  applyState(incomingShare.state);
  Object.assign(state, { tab: 'summary', viewDay: Math.max(0, todayIndex()) });
  incomingShare = null;
  draft = emptyDraft();
  fillInputs();
  renderShareBanner();
  commit();
}

// A share link in the URL. An empty planner opens straight as the copy; anyone with their own data is asked first
async function readShareHash() {
  const m = location.hash.match(/^#share=([zj][A-Za-z0-9_-]+)$/);
  if (!m) return;
  history.replaceState(null, '', location.href.split('#')[0]);
  try {
    const data = await decodeShare(m[1]);
    const valid = data && data.v === 1 && (
      (data.kind === 'plan' && data.state && Array.isArray(data.state.foods) && Array.isArray(data.state.plan)) ||
      (data.kind === 'shop' && Array.isArray(data.items)));
    if (!valid) throw new Error('bad share');
    incomingShare = data;
  } catch (err) {
    incomingShare = null;
    toast('That share link is broken or incomplete');
  }
  if (incomingShare && incomingShare.kind === 'plan' && plannerIsEmpty()) {
    loadShared();
    toast('Here\'s your copy. Changes you make are only saved on this device');
    return;
  }
  renderShareBanner();
}

// ('shop' links, a shopping list only, were made before links held everything; they still open)
function renderShareBanner() {
  const data = incomingShare;
  if (!data) { $('share-banner').innerHTML = ''; return; }
  const actions = (primary, label) => `
    <div class="flex flex-wrap gap-2">
      <button data-action="${primary}" class="bg-brand hover:bg-emerald-300 text-slate-950 font-bold py-2 px-4 rounded-lg transition-colors">${label}</button>
      <button data-action="dismiss-share" class="bg-slate-700 hover:bg-slate-600 border border-slate-600 text-slate-200 font-semibold py-2 px-4 rounded-lg transition-colors">Dismiss</button>
    </div>`;
  if (data.kind === 'plan') {
    const st = data.state;
    $('share-banner').innerHTML = `
      <div class="bg-slate-800 p-5 rounded-xl border border-emerald-700/60 shadow-md space-y-3">
        <h2 class="text-lg font-bold text-slate-100">📩 Someone shared a copy of their planner</h2>
        <p class="text-sm text-slate-300">${plural((st.meals || []).length, 'meal')} and ${plural(st.foods.length, 'food')}. Opening it replaces everything in yours — you can Undo straight after. Want to keep yours? 💾 Save it first.</p>
        ${actions('load-share', 'Open this copy')}
      </div>`;
    return;
  }
  const foods = data.items.map(([name, grams, category]) => ({ name: String(name), grams: Math.max(0, Number(grams) || 0), category }));
  $('share-banner').innerHTML = `
    <div class="bg-slate-800 p-5 rounded-xl border border-emerald-700/60 shadow-md space-y-3">
      <h2 class="text-lg font-bold text-slate-100">📩 Shared shopping list</h2>
      ${byAisle(foods).map(([label, list]) => `
        <div>
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-400">${label}</h3>
          <ul class="text-sm text-slate-200 divide-y divide-slate-700/60">
            ${list.map(f => { const b = buyInfo(f); return `<li class="py-1.5"><label class="flex items-center gap-3"><input type="checkbox" class="w-5 h-5 accent-emerald-400 shrink-0"><span><b>${esc(f.name)}</b> — ${b.text ? `${b.text} <span class="text-xs text-slate-400">(${fmt(f.grams)}g)</span>` : `${fmt(f.grams)}g`}</span></label></li>`; }).join('')}
          </ul>
        </div>`).join('')}
      ${actions('add-share', 'Add these foods to my pantry')}
    </div>`;
}
