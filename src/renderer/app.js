'use strict';

const CS = window.ColorScience;
const api = window.lutviewer;
const $ = (id) => document.getElementById(id);

const LUT_EXT = ['.cube', '.3dl'];
const MEDIA_EXT = ['.mp4', '.mov', '.m4v', '.mkv', '.webm', '.mxf', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.heic', '.heif', '.dng'];
const THUMB_W = 256;
const PLAYING_THUMB_MS = 1200;

const state = {
  luts: [],              // library entries from main
  broken: new Set(),     // ids that failed to parse
  activeId: null,
  cameraId: 'sony-slog3c',
  tone: 'filmic',
  exposure: 0,
  adjust: { contrast: 0, highlights: 0, shadows: 0, saturation: 0, temperature: 0, tint: 0 }, // -100..100
  fullRange: false,
  intensity: 1,
  split: false,
  splitPos: 0.5,
  showOriginal: false,
  search: '',
  favOnly: false,
  source: null,          // { kind: 'chart'|'video'|'image', el, name, proxy }
};

let renderer;
const thumbs = new Map();  // id ('' = no LUT) -> { card, canvas, visible }
const dirty = new Set();
let pumpQueued = false;
let lastPlayingThumbs = 0;
let observer;

// ---------- Helpers ----------
const ext = (p) => { const m = /\.[^./]+$/.exec(p); return m ? m[0].toLowerCase() : ''; };
const camera = () => CS.CAMERAS.find((c) => c.id === state.cameraId) || CS.CAMERAS[0];
const effectiveCamera = () => (state.source && state.source.kind === 'chart' ? CS.CAMERAS[0] : camera());
const activeEntry = () => state.luts.find((l) => l.id === state.activeId) || null;
const saveSettings = (patch) => api.settings.set(patch);

function toast(msg, ms = 3800) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}

function busy(text) {
  $('busy').hidden = !text;
  if (text) $('busyText').textContent = text;
}

function fmtTime(s) {
  if (!isFinite(s)) return '--:--';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function renderParams() {
  const entry = activeEntry();
  return {
    camera: effectiveCamera(),
    tone: state.tone,
    exposure: state.exposure,
    adjust: Object.fromEntries(Object.entries(state.adjust).map(([k, v]) => [k, v / 100])),
    fullRange: state.fullRange,
    lutId: entry && !state.broken.has(entry.id) ? entry.id : null,
    lutLogInput: entry ? entry.logInput : false,
    intensity: state.intensity,
    split: state.split ? state.splitPos : -1,
    showOriginal: state.showOriginal,
  };
}

// ---------- Drawing ----------
function sizeCanvas() {
  const src = state.source;
  if (!src) return;
  const w = renderer.sourceW || 16, h = renderer.sourceH || 9;
  const stage = $('stage');
  stage.style.aspectRatio = `${w} / ${h}`;
  const dpr = window.devicePixelRatio || 1;
  const cw = Math.min(w, Math.round(stage.clientWidth * dpr));
  const canvas = $('view');
  canvas.width = cw;
  canvas.height = Math.max(1, Math.round(cw * h / w));
}

function draw(upload = true) {
  const src = state.source;
  if (!src) return;
  if (upload) {
    const wasW = renderer.sourceW, wasH = renderer.sourceH;
    if (!renderer.upload(src.el)) return;
    if (wasW !== renderer.sourceW || wasH !== renderer.sourceH) sizeCanvas();
  }
  renderer.render(renderParams());
}

let drawQueued = false;
function queueDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; draw(true); });
}

// ---------- Thumbnails ----------
function thumbSize() {
  const w = renderer.sourceW || 16, h = renderer.sourceH || 9;
  return [THUMB_W, Math.max(64, Math.min(THUMB_W, Math.round(THUMB_W * h / w)))];
}

function refreshThumbs() {
  for (const id of thumbs.keys()) dirty.add(id);
  queuePump();
}

function queuePump() {
  if (pumpQueued) return;
  pumpQueued = true;
  requestAnimationFrame(pump);
}

function pump() {
  pumpQueued = false;
  if (!state.source || !renderer.sourceW) return;
  const [w, h] = thumbSize();
  const p = renderParams();
  const start = performance.now();
  for (const id of dirty) {
    const t = thumbs.get(id);
    if (!t) { dirty.delete(id); continue; }
    if (!t.visible) continue;
    const entry = state.luts.find((l) => l.id === id);
    if (t.canvas.width !== w || t.canvas.height !== h) { t.canvas.width = w; t.canvas.height = h; }
    const img = renderer.renderThumb(p, id && !state.broken.has(id) ? id : null, entry ? entry.logInput : false, w, h);
    t.canvas.getContext('2d').putImageData(img, 0, 0);
    dirty.delete(id);
    if (performance.now() - start > 12) break; // keep the UI responsive
  }
  if ([...dirty].some((id) => thumbs.get(id)?.visible)) queuePump();
}

// ---------- Library grid ----------
function visibleLuts() {
  const q = state.search.trim().toLowerCase();
  return state.luts
    .filter((l) => (!state.favOnly || l.favorite) && (!q || `${l.name} ${l.group}`.toLowerCase().includes(q)))
    .sort((a, b) => (a.group || '').localeCompare(b.group || '') || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

// Order used by next/previous: "No LUT" first, then the grid order.
const navOrder = () => [null, ...visibleLuts().map((l) => l.id)];

function makeCard(entry) {
  const id = entry ? entry.id : '';
  const card = document.createElement('div');
  card.className = 'card' + (entry ? '' : ' none');
  card.tabIndex = 0;
  card.dataset.id = id;
  const canvas = document.createElement('canvas');
  const meta = document.createElement('div');
  meta.className = 'meta';
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = entry ? entry.name : 'No LUT';
  name.title = entry ? `${entry.name}${entry.group ? ` — ${entry.group}` : ''}` : 'Camera conversion only';
  meta.append(name);
  if (entry && entry.logInput) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'LOG';
    tag.title = 'Applied straight to log footage';
    meta.append(tag);
  }
  if (entry && state.broken.has(entry.id)) {
    const tag = document.createElement('span');
    tag.className = 'tag';
    tag.textContent = 'ERR';
    tag.title = 'This LUT could not be read';
    meta.append(tag);
  }
  card.append(canvas, meta);
  if (entry && entry.favorite) {
    const star = document.createElement('span');
    star.className = 'star';
    star.textContent = '★';
    card.append(star);
  }
  card.addEventListener('click', () => selectLut(entry ? entry.id : null));
  if (entry) card.addEventListener('contextmenu', (e) => { e.preventDefault(); openCardMenu(entry, e.clientX, e.clientY); });
  thumbs.set(id, { card, canvas, visible: false });
  observer.observe(card);
  dirty.add(id);
  return card;
}

function buildGrid() {
  const grid = $('grid');
  for (const t of thumbs.values()) observer.unobserve(t.card);
  thumbs.clear();
  dirty.clear();
  grid.textContent = '';
  const list = visibleLuts();
  grid.append(makeCard(null));
  const groups = new Set(list.map((l) => l.group || ''));
  let lastGroup = null;
  for (const entry of list) {
    if (groups.size > 1 && entry.group !== lastGroup) {
      const h = document.createElement('div');
      h.className = 'group-title';
      h.textContent = entry.group || 'Ungrouped';
      grid.append(h);
      lastGroup = entry.group;
    }
    grid.append(makeCard(entry));
  }
  $('lutCount').textContent = state.luts.length;
  $('libEmpty').hidden = state.luts.length > 0;
  markActive();
  updateActiveBadge();
  queuePump();
}

// Small badge under the transport bar: the active LUT and its position in the
// visible list, so you always know where you are while the library scrolls.
function updateActiveBadge() {
  const badge = $('activeBadge');
  const entry = activeEntry();
  const list = visibleLuts();
  badge.hidden = !state.luts.length;
  badge.textContent = '';
  const name = document.createElement('b');
  name.textContent = entry ? entry.name : 'No LUT';
  badge.append(name);
  if (entry) {
    const i = list.findIndex((l) => l.id === entry.id);
    const pos = document.createElement('span');
    pos.textContent = i >= 0 ? `${i + 1} / ${list.length}` : 'hidden by filter';
    badge.append(pos);
  }
  badge.title = entry ? `${entry.name}: jump to it in the library` : 'Camera conversion only';
}

function markActive() {
  for (const [id, t] of thumbs) t.card.classList.toggle('active', (id || null) === state.activeId);
}

// ---------- Active LUT ----------
function selectLut(id, { scroll = false } = {}) {
  state.activeId = id;
  const entry = activeEntry();
  $('activeName').textContent = entry ? entry.name : 'No LUT';
  updateSectionMeta();
  $('activeName').title = entry ? entry.name : '';
  $('btnFav').classList.toggle('on', !!(entry && entry.favorite));
  $('btnFav').disabled = !entry;
  setSeg('lutInput', entry ? (entry.logInput ? 'log' : 'rec709') : null);
  for (const b of $('lutInput').children) b.disabled = !entry;
  markActive();
  updateActiveBadge();
  if (scroll) thumbs.get(id || '')?.card.scrollIntoView({ block: 'nearest', behavior: scroll === 'instant' ? 'instant' : 'smooth' });
  queueDraw();
  saveSettings({ activeId: id });
}

// Flat order: previous / next card (Shift + arrows, and ← →).
function step(dir) {
  const order = navOrder();
  const i = order.indexOf(state.activeId);
  const next = order[(i + dir + order.length) % order.length];
  selectLut(next, { scroll: 'instant' });
}

// Grid order for ↑ ↓: the card in the next row up / down that sits closest to
// the current column, read from the rendered positions. Falls back to the flat
// order when the library is collapsed or the active card isn't in the grid.
function stepGrid(dir) {
  const cur = thumbs.get(state.activeId || '')?.card;
  if (!cur || !cur.offsetParent) { step(dir); return; }
  const cards = navOrder().map((id) => thumbs.get(id || '')?.card).filter((c) => c && c.offsetParent);
  const top = cur.offsetTop, left = cur.offsetLeft;
  const others = cards.filter((c) => (dir > 0 ? c.offsetTop > top + 2 : c.offsetTop < top - 2));
  if (!others.length) return; // already on the first / last row
  const rowTop = dir > 0 ? Math.min(...others.map((c) => c.offsetTop)) : Math.max(...others.map((c) => c.offsetTop));
  const row = others.filter((c) => Math.abs(c.offsetTop - rowTop) <= 2);
  const best = row.reduce((a, c) => (Math.abs(c.offsetLeft - left) < Math.abs(a.offsetLeft - left) ? c : a));
  selectLut(best.dataset.id || null, { scroll: 'instant' });
}

async function updateEntry(id, patch) {
  const updated = await api.library.update(id, patch);
  const i = state.luts.findIndex((l) => l.id === id);
  if (updated && i >= 0) state.luts[i] = updated;
  buildGrid();
  selectLut(state.activeId);
  refreshThumbs();
}

// ---------- Card context menu ----------
let menuEntry = null;
function openCardMenu(entry, x, y) {
  menuEntry = entry;
  const m = $('cardMenu');
  m.querySelector('[data-act=fav]').textContent = entry.favorite ? 'Remove from favorites' : 'Add to favorites';
  m.querySelector('[data-act=input]').textContent = entry.logInput ? 'Treat as a Look (Rec.709 in)' : 'Treat as Log-input LUT';
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`;
  m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
}

function closeMenu() { $('cardMenu').hidden = true; }

$('cardMenu').addEventListener('click', async (e) => {
  const act = e.target.dataset.act;
  const entry = menuEntry;
  closeMenu();
  if (!act || !entry) return;
  if (act === 'fav') updateEntry(entry.id, { favorite: !entry.favorite });
  if (act === 'input') updateEntry(entry.id, { logInput: !entry.logInput });
  if (act === 'rename') startRename(entry);
  if (act === 'remove') {
    await api.library.remove(entry.id);
    renderer.removeLut(entry.id);
    state.luts = state.luts.filter((l) => l.id !== entry.id);
    if (state.activeId === entry.id) state.activeId = null;
    buildGrid();
    selectLut(state.activeId);
    toast(`Removed “${entry.name}” (moved to Trash)`);
  }
});
document.addEventListener('mousedown', (e) => { if (!$('cardMenu').contains(e.target)) closeMenu(); });

function startRename(entry) {
  const t = thumbs.get(entry.id);
  if (!t) return;
  const el = t.card.querySelector('.name');
  el.contentEditable = 'true';
  el.focus();
  document.getSelection().selectAllChildren(el);
  const finish = (save) => {
    el.contentEditable = 'false';
    const name = el.textContent.trim();
    if (save && name && name !== entry.name) updateEntry(entry.id, { name });
    else el.textContent = entry.name;
  };
  el.addEventListener('keydown', function onKey(e) {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); el.removeEventListener('keydown', onKey); finish(true); }
    if (e.key === 'Escape') { el.removeEventListener('keydown', onKey); finish(false); }
  });
  el.addEventListener('blur', () => finish(true), { once: true });
}

// ---------- Camera / conversion controls ----------
function buildCameraSelect() {
  const sel = $('camera');
  const brands = [...new Set(CS.CAMERAS.map((c) => c.brand))];
  for (const brand of brands) {
    const og = document.createElement('optgroup');
    og.label = brand;
    for (const c of CS.CAMERAS.filter((x) => x.brand === brand)) {
      const o = document.createElement('option');
      o.value = c.id;
      o.textContent = `${brand === 'Standard' ? '' : brand + ' — '}${c.name}`;
      og.append(o);
    }
    sel.append(og);
  }
  sel.value = state.cameraId;
  sel.addEventListener('change', () => {
    state.cameraId = sel.value;
    saveSettings({ cameraId: sel.value });
    onConversionChange();
  });
}

function updatePipeline() {
  const cam = camera();
  updateSectionMeta();
  const el = $('pipeline');
  el.textContent = '';
  const chip = (t) => { const i = document.createElement('i'); i.textContent = t; return i; };
  if (state.source && state.source.kind === 'chart') {
    el.append('Test chart is already Rec.709. Your camera setting applies once you drop in footage.');
    return;
  }
  if (cam.curve === 'none') {
    el.append(chip('Rec.709'), ' footage, no conversion');
    return;
  }
  el.append(chip(CS.CURVES[cam.curve].name), ' + ', chip(CS.GAMUTS[cam.gamut].name), ' → ', chip(`Rec.709 · ${state.tone === 'clip' ? 'Clip' : 'Filmic'}`));
}

// ---------- Sections & adjustments ----------
const ADJUST_LABELS = { contrast: 'Contrast', highlights: 'Highlights', shadows: 'Shadows', saturation: 'Saturation', temperature: 'Temp', tint: 'Tint' };
const signed = (v, digits = 0) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;

function updateSectionMeta() {
  const cam = camera();
  $('metaCamera').textContent = cam.curve === 'none' ? 'Rec.709' : `${cam.brand} · ${CS.CURVES[cam.curve].name}`;

  const changes = [];
  if (state.exposure) changes.push(`Exposure ${signed(state.exposure, 1)}`);
  for (const [k, v] of Object.entries(state.adjust)) if (v) changes.push(`${ADJUST_LABELS[k]} ${signed(v)}`);
  const meta = $('metaAdjust');
  meta.textContent = !changes.length ? 'No changes' : changes.length <= 2 ? changes.join(', ') : `${changes.length} changes`;
  meta.title = changes.join(', ');
  meta.classList.toggle('changed', changes.length > 0);
  $('exposure').closest('.slider').classList.toggle('changed', !!state.exposure);
  for (const k of Object.keys(state.adjust)) $(k).closest('.slider').classList.toggle('changed', !!state.adjust[k]);

  const entry = activeEntry();
  const mix = Math.round(state.intensity * 100);
  $('metaLut').textContent = entry ? `${entry.name}${mix < 100 ? ` · ${mix}%` : ''}` : 'No LUT';
}

function setAdjust(key, value, { save = true } = {}) {
  state.adjust[key] = value;
  $(key).value = value;
  $(`${key}Out`).textContent = signed(value);
  updateSectionMeta();
  queueDraw();
  clearTimeout(setAdjust.timer);
  setAdjust.timer = setTimeout(() => {
    refreshThumbs();
    if (save) saveSettings({ adjust: state.adjust });
  }, 200);
}

function bindAdjust(saved) {
  for (const key of Object.keys(state.adjust)) {
    const input = $(key);
    input.addEventListener('input', () => setAdjust(key, +input.value));
    input.addEventListener('dblclick', () => setAdjust(key, 0));
    setAdjust(key, Number(saved?.[key]) || 0, { save: false });
  }
  $('btnResetAdjust').addEventListener('click', () => {
    for (const key of Object.keys(state.adjust)) setAdjust(key, 0);
    $('exposure').value = 0;
    $('exposure').dispatchEvent(new Event('input'));
  });
}

// Remember which sections are open.
function bindSections(saved) {
  const open = { ...(saved || {}) };
  for (const d of document.querySelectorAll('details.section')) {
    const key = d.dataset.section;
    if (key in open) d.open = !!open[key];
    d.addEventListener('toggle', () => {
      open[key] = d.open;
      saveSettings({ sections: open });
      if (key === 'library' && d.open) queuePump();
    });
  }
}

function setSeg(id, value) {
  for (const b of $(id).children) b.classList.toggle('on', b.dataset.v === value);
}

function onConversionChange() {
  updatePipeline();
  queueDraw();
  refreshThumbs();
}

function bindControls() {
  $('tone').addEventListener('click', (e) => {
    const v = e.target.dataset.v;
    if (!v) return;
    state.tone = v;
    setSeg('tone', v);
    saveSettings({ tone: v });
    onConversionChange();
  });
  $('exposure').addEventListener('input', (e) => {
    state.exposure = +e.target.value;
    $('exposureOut').textContent = (state.exposure > 0 ? '+' : '') + state.exposure.toFixed(1);
    updateSectionMeta();
    queueDraw();
    clearTimeout(bindControls.expTimer);
    bindControls.expTimer = setTimeout(() => { refreshThumbs(); saveSettings({ exposure: state.exposure }); }, 200);
  });
  $('exposure').addEventListener('dblclick', (e) => { e.target.value = 0; e.target.dispatchEvent(new Event('input')); });
  $('fullRange').addEventListener('change', (e) => {
    state.fullRange = e.target.checked;
    saveSettings({ fullRange: state.fullRange });
    onConversionChange();
  });
  $('intensity').addEventListener('input', (e) => {
    state.intensity = +e.target.value / 100;
    $('intensityOut').textContent = `${e.target.value}%`;
    updateSectionMeta();
    queueDraw();
  });
  $('intensity').addEventListener('change', () => saveSettings({ intensity: state.intensity }));
  $('lutInput').addEventListener('click', (e) => {
    const v = e.target.dataset.v;
    const entry = activeEntry();
    if (!v || !entry) return;
    updateEntry(entry.id, { logInput: v === 'log' });
  });

  $('btnPrev').addEventListener('click', () => step(-1));
  $('btnNext').addEventListener('click', () => step(1));
  $('btnFav').addEventListener('click', () => { const e = activeEntry(); if (e) updateEntry(e.id, { favorite: !e.favorite }); });
  $('btnFavFilter').addEventListener('click', () => {
    state.favOnly = !state.favOnly;
    $('btnFavFilter').classList.toggle('on', state.favOnly);
    saveSettings({ favOnly: state.favOnly });
    buildGrid();
  });
  $('search').addEventListener('input', (e) => { state.search = e.target.value; buildGrid(); });
  $('btnAddLuts').addEventListener('click', chooseLuts);
  $('btnRemoveAll').addEventListener('click', removeAllLuts);
  api.onMenu('remove-all', removeAllLuts);
  $('btnAddLuts2').addEventListener('click', chooseLuts);
  $('btnOpen').addEventListener('click', chooseMedia);
  $('btnPin').addEventListener('click', async () => {
    const on = await api.win.pin(!$('btnPin').classList.contains('on'));
    $('btnPin').classList.toggle('on', on);
    toast(on ? 'LUTviewer stays on top of other windows' : 'LUTviewer no longer stays on top', 2000);
  });
  $('btnDock').addEventListener('click', () => api.win.dock());
  $('btnTheme').addEventListener('click', async () => {
    const { dark } = await api.appearance.get();
    const now = await api.appearance.set(dark ? 'light' : 'dark');
    $('btnTheme').title = `Switch to ${now.dark ? 'light' : 'dark'} appearance (⇧⌘A). View → Appearance has Match System.`;
    refreshThumbs();
  });

  // Badge: jump to the active LUT in the library.
  $('activeBadge').addEventListener('click', () => {
    const lib = $('library');
    if (!lib.open) lib.open = true;
    requestAnimationFrame(() => thumbs.get(state.activeId || '')?.card.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  });

  // Drag the handle under the preview to trade preview size for library space.
  const resizer = $('resizer');
  const applyStageMax = (px) => {
    if (px) document.documentElement.style.setProperty('--stage-max', `${px}px`);
    else document.documentElement.style.removeProperty('--stage-max');
  };
  resizer.addEventListener('pointerdown', (e) => {
    const startY = e.clientY;
    const startH = $('stage').getBoundingClientRect().height;
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add('dragging');
    document.body.classList.add('resizing');
    const move = (ev) => {
      const max = Math.max(140, innerHeight - 220);
      applyStageMax(Math.round(Math.min(max, Math.max(90, startH + ev.clientY - startY))));
    };
    const up = () => {
      resizer.removeEventListener('pointermove', move);
      resizer.classList.remove('dragging');
      document.body.classList.remove('resizing');
      saveSettings({ stageMax: Math.round($('stage').getBoundingClientRect().height) });
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up, { once: true });
  });
  resizer.addEventListener('dblclick', () => { applyStageMax(null); saveSettings({ stageMax: null }); });
  bindControls.applyStageMax = applyStageMax;

  // Split wipe
  $('btnSplit').addEventListener('click', () => toggleSplit());
  const stage = $('stage');
  const setSplitFrom = (e) => {
    const r = $('view').getBoundingClientRect();
    state.splitPos = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    queueDraw();
  };
  stage.addEventListener('pointerdown', (e) => {
    if (!state.split) return;
    stage.setPointerCapture(e.pointerId);
    setSplitFrom(e);
    stage.onpointermove = setSplitFrom;
  });
  stage.addEventListener('pointerup', () => { stage.onpointermove = null; });

  // Transport
  $('btnPlay').addEventListener('click', togglePlay);
  $('scrub').addEventListener('input', (e) => {
    const v = state.source && state.source.kind === 'video' ? state.source.el : null;
    if (v && isFinite(v.duration)) v.currentTime = (e.target.value / 1000) * v.duration;
  });

  new ResizeObserver(() => { sizeCanvas(); queueDraw(); }).observe(stage);
}

function toggleSplit(force) {
  state.split = force ?? !state.split;
  $('btnSplit').classList.toggle('on', state.split);
  $('splitHandle').hidden = !state.split;
  $('stage').classList.toggle('splitting', state.split);
  queueDraw();
}

// ---------- Keyboard ----------
document.addEventListener('keydown', (e) => {
  const tag = document.activeElement && document.activeElement.tagName;
  // ↑ ↓ still browse the grid while typing in Search.
  if (document.activeElement === $('search') && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();
    stepGrid(e.key === 'ArrowDown' ? 1 : -1);
    return;
  }
  if (tag === 'INPUT' && document.activeElement.type !== 'range') return;
  if (tag === 'SELECT' || document.activeElement?.isContentEditable) return;
  if (e.metaKey || e.ctrlKey) return;
  switch (e.key) {
    case 'ArrowRight': e.preventDefault(); step(1); break;
    case 'ArrowLeft': e.preventDefault(); step(-1); break;
    case 'ArrowDown': e.preventDefault(); if (e.shiftKey) step(1); else stepGrid(1); break;
    case 'ArrowUp': e.preventDefault(); if (e.shiftKey) step(-1); else stepGrid(-1); break;
    case ' ': e.preventDefault(); togglePlay(); break;
    case 'f': case 'F': $('btnFav').click(); break;
    case 's': case 'S': toggleSplit(); break;
    case '0': selectLut(null, { scroll: true }); break;
    case '\\': if (!state.showOriginal) { state.showOriginal = true; queueDraw(); } break;
    case 'Escape': closeMenu(); break;
  }
});
document.addEventListener('keyup', (e) => {
  if (e.key === '\\') { state.showOriginal = false; queueDraw(); }
});

// ---------- Media ----------
function setSource(src) {
  const old = state.source;
  if (old && old.kind === 'video' && old.el !== src.el) { old.el.pause(); old.el.removeAttribute('src'); old.el.load(); }
  state.source = src;
  $('sourceBadge').textContent = src.kind === 'chart' ? 'Test chart' : src.proxy ? `Proxy · first ${src.proxySeconds}s` : src.kind === 'image' ? 'Still' : 'Video';
  $('sourceName').textContent = src.kind === 'chart' ? 'Drop footage anywhere to preview it' : src.name;
  $('sourceName').title = src.path || '';
  const isVideo = src.kind === 'video';
  $('btnPlay').disabled = !isVideo;
  $('scrub').disabled = !isVideo;
  $('time').textContent = isVideo ? fmtTime(src.el.currentTime) : '--:--';
  $('transport').classList.remove('playing');
  renderer.upload(src.el);
  sizeCanvas();
  updatePipeline();
  draw(false);
  refreshThumbs();
}

function loadVideo(url) {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    const fail = () => reject(new Error('unsupported'));
    v.addEventListener('error', fail, { once: true });
    v.addEventListener('loadeddata', () => {
      v.removeEventListener('error', fail);
      if (!v.videoWidth) reject(new Error('unsupported')); else resolve(v);
    }, { once: true });
    v.src = url;
  });
}

function wireVideo(v) {
  v.addEventListener('seeked', () => { draw(true); if (v.paused) refreshThumbs(); });
  v.addEventListener('timeupdate', () => {
    $('time').textContent = fmtTime(v.currentTime);
    if (isFinite(v.duration) && document.activeElement !== $('scrub')) $('scrub').value = Math.round((v.currentTime / v.duration) * 1000);
  });
  v.addEventListener('pause', () => { $('transport').classList.remove('playing'); refreshThumbs(); });
  v.addEventListener('play', () => { $('transport').classList.add('playing'); frameLoop(v); });
}

function frameLoop(v) {
  const tick = () => {
    if (state.source?.el !== v || v.paused) return;
    draw(true);
    const now = performance.now();
    if (now - lastPlayingThumbs > PLAYING_THUMB_MS) { lastPlayingThumbs = now; refreshThumbs(); }
    v.requestVideoFrameCallback(tick);
  };
  v.requestVideoFrameCallback(tick);
}

function togglePlay() {
  const v = state.source && state.source.kind === 'video' ? state.source.el : null;
  if (!v) return;
  if (v.paused) v.play(); else v.pause();
}

async function openMedia(filePath) {
  const name = filePath.split('/').pop();
  try {
    busy(`Loading ${name}…`);
    const info = await api.media.prepare(filePath);
    if (info.kind === 'image') {
      const img = new Image();
      img.src = info.url;
      await img.decode();
      setSource({ kind: 'image', el: img, name, path: filePath });
    } else {
      let v, proxy = null;
      try {
        v = await loadVideo(info.url);
      } catch {
        busy(`This codec can't play directly (e.g. ProRes).\nMaking a preview proxy of ${name}…`);
        proxy = await api.media.proxy(filePath);
        v = await loadVideo(proxy.url);
      }
      wireVideo(v);
      setSource({ kind: 'video', el: v, name, path: filePath, proxy: !!proxy, proxySeconds: proxy?.proxySeconds });
      if (isFinite(v.duration) && v.duration > 1) v.currentTime = v.duration / 3; // skip slates / black lead-in
    }
    busy(null);
  } catch (err) {
    busy(null);
    console.error(err);
    toast(`Couldn't open ${name}. LUTviewer handles H.264, HEVC, ProRes and common stills. For BRAW, R3D or ARRIRAW, export a ProRes clip or still frame first.`, 7000);
  }
}

async function chooseMedia() {
  const p = await api.dialogs.media();
  if (p) openMedia(p);
}

// ---------- LUT import ----------
async function loadLutIntoGpu(entry) {
  try {
    const text = await api.library.read(entry.id);
    renderer.addLut(entry.id, LutParser.parseLut(text, entry.file));
    state.broken.delete(entry.id);
  } catch (e) {
    console.warn('LUT failed', entry.name, e);
    state.broken.add(entry.id);
  }
}

async function importLuts(paths) {
  busy('Adding LUTs…');
  try {
    const { added, skipped } = await api.library.import(paths);
    for (const entry of added) await loadLutIntoGpu(entry);
    state.luts.push(...added);
    buildGrid();
    refreshThumbs();
    const dupes = skipped.filter((s) => s.reason === 'Already in library').length;
    const bad = skipped.length - dupes;
    let msg = added.length ? `Added ${added.length} LUT${added.length === 1 ? '' : 's'}` : 'No new LUTs added';
    if (dupes) msg += ` · ${dupes} already in library`;
    if (bad) msg += ` · ${bad} couldn't be read (${skipped.find((s) => s.reason !== 'Already in library').file})`;
    toast(msg);
    if (added.length && !state.activeId) selectLut(added[0].id, { scroll: true });
  } finally {
    busy(null);
  }
}

// Clear the whole library (the main process asks for confirmation first).
async function removeAllLuts() {
  if (!state.luts.length) { toast('Your LUT library is already empty.'); return; }
  const r = await api.library.removeAll();
  if (!r || r.cancelled || !r.removed) return;
  for (const l of state.luts) renderer.removeLut(l.id);
  state.luts = [];
  state.broken.clear();
  buildGrid();
  selectLut(null);
  toast(`Removed ${r.removed} LUT${r.removed === 1 ? '' : 's'}. LUTviewer's copies are in the Trash if you need them back.`, 5000);
}

async function chooseLuts() {
  const paths = await api.dialogs.luts();
  if (paths.length) importLuts(paths);
}

// Sort a set of dropped/opened paths into LUTs (files or folders) and footage.
function handlePaths(paths) {
  const luts = paths.filter((p) => LUT_EXT.includes(ext(p)) || !ext(p));
  const media = paths.filter((p) => MEDIA_EXT.includes(ext(p)));
  if (luts.length) importLuts(luts);
  if (media.length) openMedia(media[0]);
  if (!luts.length && !media.length) toast('Drop .cube / .3dl LUTs (or folders) and video or image files.');
}

// ---------- Drag & drop ----------
let dragDepth = 0;
document.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('dropOverlay').hidden = false; });
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('dropOverlay').hidden = true; } });
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('dropOverlay').hidden = true;
  const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
  if (paths.length) handlePaths(paths);
});

// ---------- Updates ----------
function bindUpdates() {
  const bar = $('updateBar');
  const fmtMB = (b) => `${(b / 1048576).toFixed(0)} MB`;
  const progress = (pct) => {
    $('updateProgress').hidden = false;
    $('updateProgress').classList.toggle('indeterminate', pct == null);
    $('updateFill').style.width = pct == null ? '' : `${pct}%`;
  };
  api.update.onAvailable(({ version, current, size }) => {
    $('updateTitle').textContent = `LUTviewer ${version} is available`;
    $('updateDetail').textContent = `You have ${current}${size ? ` · ${fmtMB(size)} download` : ''}`;
    $('updateActions').hidden = false;
    $('updateProgress').hidden = true;
    bar.hidden = false;
  });
  api.update.onProgress((p) => {
    bar.hidden = false;
    $('updateActions').hidden = true;
    if (p.phase === 'download') {
      $('updateDetail').textContent = p.total ? `Downloading… ${fmtMB(p.received)} of ${fmtMB(p.total)}` : 'Downloading…';
      progress(p.total ? Math.round((p.received / p.total) * 100) : null);
    } else if (p.phase === 'install') {
      $('updateDetail').textContent = 'Installing…';
      progress(null);
    } else if (p.phase === 'restart') {
      $('updateDetail').textContent = 'Done! Restarting LUTviewer…';
      progress(100);
    } else if (p.phase === 'manual') {
      $('updateDetail').textContent = 'The installer is open. Drag LUTviewer into Applications to finish, then reopen it.';
      $('updateProgress').hidden = true;
      $('updateActions').hidden = false;
      $('btnUpdateNow').hidden = true;
      $('btnUpdateSkip').hidden = true;
      $('btnUpdateLater').textContent = 'OK';
    } else if (p.phase === 'error') {
      $('updateTitle').textContent = "The update couldn't be installed automatically";
      $('updateDetail').textContent = 'The installer was opened instead. Drag LUTviewer into Applications to finish.';
      $('updateProgress').hidden = true;
      $('updateActions').hidden = false;
      $('btnUpdateNow').hidden = true;
      $('btnUpdateSkip').hidden = true;
      $('btnUpdateLater').textContent = 'OK';
    }
  });
  $('btnUpdateNow').addEventListener('click', () => api.update.install());
  $('btnUpdateLater').addEventListener('click', () => { bar.hidden = true; });
  $('btnUpdateSkip').addEventListener('click', () => { api.update.skip(); bar.hidden = true; });
}

// ---------- Before / after export ----------
const exportState = { controller: null, savedPath: null, phase: 'form', kind: 'video', format: 'png', watermark: 'full', wipeSpeed: 'medium', wipeStyle: 'sweep' };
const segValue = (id, fallback) => [...$(id).children].find((b) => b.classList.contains('on'))?.dataset.v || fallback;

// Show only the options that apply to a video or an image export.
function updateExportForm() {
  const image = exportState.kind === 'image';
  $('exportFormatField').hidden = !image;
  $('exportLengthField').hidden = image;
  const wipe = $('exportLayout').querySelector('[data-v="wipe"]');
  wipe.hidden = image;
  if (image && segValue('exportLayout', 'wipe') === 'wipe') setSeg('exportLayout', 'split');
  $('exportWipeField').hidden = image || segValue('exportLayout', 'wipe') !== 'wipe';
  $('exportTitle').textContent = image ? 'Export image' : 'Export video';
  if (exportState.phase === 'form') $('btnExportGo').textContent = image ? 'Export image' : 'Export video';
}

function exportLengths() {
  const src = state.source;
  if (src.kind !== 'video') return { options: [[4, '4 seconds'], [8, '8 seconds'], [12, '12 seconds'], [16, '16 seconds']], def: 8 };
  const d = src.el.duration || 0;
  const opts = [5, 10, 15, 30].filter((n) => n < d - 0.5).map((n) => [n, `${n} seconds from the playhead`]);
  opts.push(['full', `Whole clip (${fmtTime(d)})`]);
  return { options: opts, def: d <= 12 ? 'full' : 10 };
}

function setExportPhase(phase) {
  exportState.phase = phase;
  $('exportForm').hidden = phase !== 'form';
  $('exportProgress').hidden = phase === 'form';
  $('btnExportGo').hidden = phase === 'running';
  $('btnExportGo').textContent = phase === 'done' ? 'Show in Finder' : phase === 'unsaved' ? 'Save…' : exportState.kind === 'image' ? 'Export image' : 'Export video';
  $('btnExportCancel').textContent = phase === 'done' || phase === 'error' ? 'Done' : phase === 'unsaved' ? 'Discard' : 'Cancel';
  if (phase === 'error') $('btnExportGo').hidden = true;
  $('btnExportTip').hidden = !(phase === 'done' && support.tip);
}

function openExport() {
  const src = state.source;
  const entry = activeEntry();
  if (!src) return;
  if (!entry || state.broken.has(entry.id)) { toast('Pick a LUT first, so the export has an “after”.'); return; }
  if (src.kind === 'video' && !src.el.paused) src.el.pause();
  const cam = effectiveCamera();
  $('exportSub').textContent = `${src.kind === 'chart' ? 'Test chart' : src.name} · ${entry.name}`;
  $('exportBeforeField').hidden = cam.curve === 'none';
  setSeg('exportBefore', exportState.before || 'raw');
  setSeg('exportLayout', exportState.layout || 'wipe');
  setSeg('exportKind', exportState.kind);
  setSeg('exportFormat', exportState.format);
  setSeg('exportWatermark', exportState.watermark);
  setSeg('exportWipeSpeed', exportState.wipeSpeed);
  $('exportWipeStyle').value = exportState.wipeStyle;
  const { options, def } = exportLengths();
  const sel = $('exportLength');
  sel.textContent = '';
  for (const [v, label] of options) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    sel.append(o);
  }
  sel.value = String(def);
  setExportPhase('form');
  updateExportForm();
  $('exportSheet').hidden = false;
}

function closeExport() {
  if (exportState.controller) exportState.controller.abort();
  $('exportSheet').hidden = true;
  if (news.afterSheet) { news.afterSheet = false; setTimeout(() => showNewsletter(), 500); }
}

async function runExport() {
  const src = state.source;
  const entry = activeEntry();
  const layout = segValue('exportLayout', 'wipe');
  const before = segValue('exportBefore', 'raw');
  const image = exportState.kind === 'image';
  exportState.layout = layout;
  exportState.before = before;
  exportState.wipeStyle = $('exportWipeStyle').value;
  saveSettings({ exportPrefs: { kind: exportState.kind, format: exportState.format, watermark: exportState.watermark, wipeSpeed: exportState.wipeSpeed, wipeStyle: exportState.wipeStyle, layout, before } });
  const lengthVal = $('exportLength').value;
  setExportPhase('running');
  $('exportFill').style.width = '0%';
  $('exportStatus').textContent = !image && src.kind === 'video' ? 'Rendering… (the clip plays through once)' : 'Rendering…';
  const controller = new AbortController();
  exportState.controller = controller;
  try {
    const lut = LutParser.parseLut(await api.library.read(entry.id), entry.file);
    const common = {
      source: src,
      params: renderParams(),
      lutId: entry.id,
      lut,
      lutName: entry.name,
      layout,
      beforeRaw: before === 'raw' && !$('exportBeforeField').hidden,
      labels: $('exportLabels').checked,
      watermark: exportState.watermark,
      wipeSpeed: exportState.wipeSpeed,
      wipeStyle: exportState.wipeStyle,
    };
    const base = (src.kind === 'chart' ? 'Test chart' : src.name).replace(/\.[^.]+$/, '');
    const suffix = layout === 'after' ? '' : ' before-after';
    if (image) {
      const { data } = await Exporter.exportStill({ ...common, format: exportState.format });
      $('exportFill').style.width = '100%';
      const ext = exportState.format === 'jpeg' ? 'jpg' : 'png';
      exportState.rendered = { data, ext, name: `${base} - ${entry.name}${suffix}.${ext}` };
    } else {
      const data = await Exporter.exportBeforeAfter({
        ...common,
        length: lengthVal === 'full' ? 'full' : Number(lengthVal),
        signal: controller.signal,
        onProgress: (f) => {
          $('exportFill').style.width = `${Math.round(f * 100)}%`;
          $('exportStatus').textContent = `Rendering… ${Math.round(f * 100)}%`;
        },
      });
      exportState.rendered = { data, ext: 'mp4', name: `${base} - ${entry.name}${suffix}.mp4` };
    }
    exportState.controller = null;
    await saveRendered();
  } catch (err) {
    exportState.controller = null;
    if (err.cancelled) { $('exportSheet').hidden = true; return; }
    console.error(err);
    $('exportStatus').textContent = `Export failed: ${err.message}`;
    setExportPhase('error');
  }
}

// Save the finished video. The render is kept, so a cancelled or failed save can be retried.
async function saveRendered() {
  const { data, name, ext } = exportState.rendered;
  const what = ext === 'mp4' ? 'video' : 'image';
  $('exportStatus').textContent = 'Choose where to save…';
  let saved;
  try {
    saved = await api.exportVideo.save(data.buffer, name, ext);
  } catch (err) {
    console.error(err);
    $('exportStatus').textContent = `Couldn't save the ${what}: ${err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`;
    setExportPhase('unsaved');
    return;
  }
  if (!saved) {
    $('exportStatus').textContent = `Your ${what} is ready. Save it whenever you like.`;
    setExportPhase('unsaved');
    return;
  }
  exportState.savedPath = saved;
  exportState.rendered = null;
  api.settings.get().then((st) => {
    saveSettings({ exportCount: (st.exportCount || 0) + 1 });
    if (!st.exportCount) news.afterSheet = true;
  });
  $('exportStatus').textContent = `Saved “${saved.split('/').pop()}”`;
  setExportPhase('done');
}

function bindExport() {
  $('btnExport').addEventListener('click', openExport);
  api.onMenu('export', openExport);
  for (const id of ['exportLayout', 'exportBefore', 'exportKind', 'exportFormat', 'exportWatermark', 'exportWipeSpeed']) {
    $(id).addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      setSeg(id, b.dataset.v);
      if (id === 'exportKind') exportState.kind = b.dataset.v;
      if (id === 'exportFormat') exportState.format = b.dataset.v;
      if (id === 'exportWatermark') exportState.watermark = b.dataset.v;
      if (id === 'exportWipeSpeed') exportState.wipeSpeed = b.dataset.v;
      updateExportForm();
    });
  }
  $('btnExportCancel').addEventListener('click', closeExport);
  $('btnExportGo').addEventListener('click', () => {
    if (exportState.phase === 'done') api.exportVideo.reveal(exportState.savedPath);
    else if (exportState.phase === 'unsaved') saveRendered();
    else runExport();
  });
  // While the sheet is open, keep keyboard shortcuts away from the main view.
  document.addEventListener('keydown', (e) => {
    if ($('exportSheet').hidden) return;
    if (e.key === 'Escape') closeExport();
    if (e.key === 'Enter' && exportState.phase === 'form') runExport();
    e.stopImmediatePropagation();
  }, true);
}

// ---------- Export LUT for Premiere / Final Cut (baked LUT) ----------
const bakeState = { phase: 'form', savedPath: null, size: '65', dest: null };
const BAKE_ACTION = { premiere: 'Add to Premiere', finalcut: 'Add to Final Cut', file: 'Save LUT…' };

// The footage pipeline, using the chosen camera even while the test chart is on screen.
function bakeParams() {
  return { ...renderParams(), camera: camera(), split: -1, showOriginal: false };
}

function bakeRecipe() {
  const cam = camera();
  const entry = activeEntry();
  const rows = [];
  rows.push(['Camera conversion', cam.curve === 'none' ? 'None (Rec.709 footage)' : `${cam.brand} ${CS.CURVES[cam.curve].name} → Rec.709 · ${state.tone === 'clip' ? 'Clip' : 'Filmic'}`, cam.curve !== 'none']);
  const changes = [];
  if (state.exposure) changes.push(`Exposure ${signed(state.exposure, 1)}`);
  for (const [k, v] of Object.entries(state.adjust)) if (v) changes.push(`${ADJUST_LABELS[k]} ${signed(v)}`);
  rows.push(['Adjustments', changes.length ? changes.join(', ') : 'None', changes.length > 0]);
  const mix = Math.round(state.intensity * 100);
  rows.push(['LUT', entry ? `${entry.name}${mix < 100 ? ` at ${mix}%` : ''}` : 'None', !!entry]);
  return rows;
}

function setBakePhase(phase) {
  bakeState.phase = phase;
  $('bakeForm').hidden = phase !== 'form';
  $('bakeDone').hidden = phase !== 'done';
  $('btnBakeGo').textContent = phase === 'done' ? 'Show in Finder' : BAKE_ACTION[bakeState.dest];
  $('btnBakeCancel').textContent = phase === 'done' ? 'Done' : 'Cancel';
  $('btnBakeTip').hidden = !(phase === 'done' && support.tip);
}

async function openBake() {
  if (!bakeState.dest) {
    // First time: default to whichever editor is installed.
    const has = await api.lut.editorsInstalled().catch(() => ({}));
    bakeState.dest = has.finalcut && !has.premiere ? 'finalcut' : 'premiere';
  }
  setSeg('bakeDest', bakeState.dest);
  const cam = camera();
  const entry = activeEntry();
  const list = $('bakeRecipe');
  list.textContent = '';
  for (const [label, value, on] of bakeRecipe()) {
    const li = document.createElement('li');
    li.className = on ? '' : 'off';
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('span'); b.textContent = value;
    li.append(a, b);
    list.append(li);
  }
  const short = cam.curve === 'none' ? 'Rec709' : CS.CURVES[cam.curve].name;
  $('bakeName').value = `LUTviewer - ${entry ? entry.name : 'Conversion'} (${short})`;
  setSeg('bakeSize', bakeState.size);
  $('bakeLogHint').hidden = cam.curve === 'none';
  setBakePhase('form');
  $('bakeSheet').hidden = false;
  $('bakeName').focus();
  $('bakeName').select();
}

function buildCube(name, n, data) {
  const lines = [
    '# Made with LUTviewer by 830 Productions',
    ...bakeRecipe().map(([label, value]) => `# ${label}: ${value}`),
    `TITLE "${name.replace(/"/g, "'")}"`,
    `LUT_3D_SIZE ${n}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
  ];
  const clamp = (v) => Math.min(1, Math.max(0, v)).toFixed(6);
  for (let i = 0; i < data.length; i += 3) lines.push(`${clamp(data[i])} ${clamp(data[i + 1])} ${clamp(data[i + 2])}`);
  return lines.join('\n') + '\n';
}

async function bakeAndSave(where) {
  const name = $('bakeName').value.trim() || 'LUTviewer';
  const n = Number(bakeState.size);
  const entry = activeEntry();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const r = new LutRenderer(canvas);
  let text;
  try {
    const p = bakeParams();
    if (entry && !state.broken.has(entry.id)) {
      r.addLut(entry.id, LutParser.parseLut(await api.library.read(entry.id), entry.file));
    } else {
      p.lutId = null;
    }
    text = buildCube(name, n, r.bakeLut(p, n));
  } catch (err) {
    console.error(err);
    toast(`Couldn't build the LUT: ${err.message}`);
    return;
  } finally {
    const lose = r.gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  }
  let saved;
  try {
    saved = await api.lut.save(text, name, where);
  } catch (err) {
    toast(`Couldn't save the LUT: ${err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`);
    return;
  }
  if (!saved) return;
  bakeState.savedPath = saved;
  const file = saved.split('/').pop();
  const lutName = file.replace(/\.cube$/, '');
  const isLog = camera().curve !== 'none';
  const steps = $('bakeSteps');
  steps.textContent = '';
  const step = (html) => { const li = document.createElement('li'); li.innerHTML = html; steps.append(li); };
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const logTip = (app, how) => isLog && step(`<span class="tip">Use it on your <b>original log clips</b>. ${how} so ${app} doesn't convert the log too, or the image gets converted twice.</span>`);
  if (where === 'premiere') {
    $('bakeSaved').textContent = `✓ Added “${lutName}” to Premiere Pro`;
    step('If Premiere Pro is open, quit and reopen it so it finds the new LUT.');
    step(`Select your clips, then open <b>Lumetri Color → Basic Correction → Input LUT</b> and choose <b>${esc(lutName)}</b>.`);
    logTip('Premiere', 'If Premiere is set to convert log footage automatically, turn that off for these clips (clip color settings)');
    step('<span class="tip">Grade on top in Lumetri as usual.</span>');
  } else if (where === 'finalcut') {
    $('bakeSaved').textContent = `✓ Added “${lutName}” to Final Cut Pro`;
    step('If Final Cut Pro is open, quit and reopen it so it finds the new LUT.');
    step('Open the <b>Effects browser → Color</b> and drag <b>Custom LUT</b> onto your clips.');
    step(`In the <b>Video inspector</b>, open the Custom LUT effect's <b>LUT</b> pop-up and choose <b>${esc(lutName)}</b>.`);
    logTip('Final Cut', 'In the clip\'s <b>Info inspector</b>, set <b>Camera LUT</b> (log conversion) to <b>None</b>');
    step('<span class="tip">If the effect offers color-space conversion, leave it off, since LUTviewer already did the conversion. Then grade on top as usual.</span>');
  } else {
    $('bakeSaved').textContent = `✓ Saved “${file}”`;
    step('<b>Premiere Pro:</b> Lumetri Color → Basic Correction → Input LUT → Browse… and pick this file.');
    step('<b>Final Cut Pro:</b> add the <b>Custom LUT</b> effect (Effects → Color), then LUT pop-up → Choose Custom LUT… and pick this file.');
    step('<b>DaVinci Resolve:</b> right-click a node → LUT, after copying the file into Resolve\'s LUT folder.');
    if (isLog) step('<span class="tip">Use it on your original log clips, with your editor\'s own automatic log conversion turned off for them.</span>');
  }
  setBakePhase('done');
}

function bindBake() {
  $('btnBake').addEventListener('click', openBake);
  api.onMenu('bake', openBake);
  $('bakeSize').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    bakeState.size = b.dataset.v;
    setSeg('bakeSize', b.dataset.v);
    saveSettings({ bakeSize: b.dataset.v });
  });
  $('bakeDest').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    bakeState.dest = b.dataset.v;
    setSeg('bakeDest', b.dataset.v);
    $('btnBakeGo').textContent = BAKE_ACTION[bakeState.dest];
    saveSettings({ bakeDest: b.dataset.v });
  });
  $('btnBakeCancel').addEventListener('click', () => { $('bakeSheet').hidden = true; });
  $('btnBakeGo').addEventListener('click', () => {
    if (bakeState.phase === 'done') api.exportVideo.reveal(bakeState.savedPath);
    else bakeAndSave(bakeState.dest);
  });
  document.addEventListener('keydown', (e) => {
    if ($('bakeSheet').hidden) return;
    if (e.key === 'Escape') $('bakeSheet').hidden = true;
    if (e.key === 'Enter' && bakeState.phase === 'form') bakeAndSave(bakeState.dest);
    e.stopImmediatePropagation();
  }, true);
}

// ---------- Rating prompt ----------
const RATE_AFTER_SECONDS = 120;
const RATE_SNOOZE_SECONDS = 30 * 60;
const REPO_URL = 'https://github.com/830prod/LUTviewer';
let usage = { seconds: 0, done: false, nextAt: RATE_AFTER_SECONDS };

function showRating() {
  $('rateAsk').hidden = false;
  $('rateThanks').hidden = true;
  for (const b of $('stars').children) b.classList.remove('lit');
  $('rateCard').hidden = false;
}

function snoozeRating() {
  usage.nextAt = usage.seconds + RATE_SNOOZE_SECONDS;
  saveSettings({ ratingNextAt: usage.nextAt });
  $('rateCard').hidden = true;
}

async function submitRating(n) {
  usage.done = true;
  saveSettings({ ratingDone: true, rating: n });
  api.rating.send(n);
  $('rateAsk').hidden = true;
  $('rateThanks').hidden = false;
  const actions = $('rateThanksActions');
  actions.textContent = '';
  const button = (label, cls, fn) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = label;
    b.addEventListener('click', fn);
    actions.append(b);
  };
  if (n >= 4) {
    $('rateThanksTitle').textContent = 'Thank you! 🎬';
    $('rateThanksText').textContent = 'Would you also star LUTviewer on GitHub? It helps other filmmakers find it.';
    button('★ Star on GitHub', 'btn', () => { api.openUrl(REPO_URL); $('rateCard').hidden = true; });
    if (support.tip) button('☕ Leave a tip', 'btn', () => { api.support.tip(); $('rateCard').hidden = true; });
  } else {
    $('rateThanksTitle').textContent = 'Thanks for the honest rating';
    $('rateThanksText').textContent = 'What would make LUTviewer better for you?';
    const body = encodeURIComponent(`Rating: ${'★'.repeat(n)}${'☆'.repeat(5 - n)}\n\nWhat would make LUTviewer better?\n\n`);
    button('Share feedback', 'btn', () => {
      api.openUrl(`${REPO_URL}/issues/new?title=${encodeURIComponent(`Feedback (${n} stars)`)}&body=${body}`);
      $('rateCard').hidden = true;
    });
  }
  button('Close', 'link-btn', () => { $('rateCard').hidden = true; });
}

function bindRating(s) {
  usage = { seconds: s.usageSeconds || 0, done: !!s.ratingDone, nextAt: s.ratingNextAt || RATE_AFTER_SECONDS };
  const stars = [...$('stars').children];
  const light = (n) => stars.forEach((b, i) => b.classList.toggle('lit', i < n));
  for (const b of stars) {
    b.addEventListener('mouseenter', () => light(+b.dataset.n));
    b.addEventListener('focus', () => light(+b.dataset.n));
    b.addEventListener('click', () => submitRating(+b.dataset.n));
  }
  $('stars').addEventListener('mouseleave', () => light(0));
  $('rateLater').addEventListener('click', snoozeRating);
  $('rateClose').addEventListener('click', () => { if ($('rateAsk').hidden) $('rateCard').hidden = true; else snoozeRating(); });
  $('rateNever').addEventListener('click', () => { usage.done = true; saveSettings({ ratingDone: true }); $('rateCard').hidden = true; });
  api.onMenu('rate', showRating);

  // Count time only while LUTviewer is the active app, then ask once it's been used for 2 minutes.
  const TICK = 15;
  setInterval(() => {
    if (!document.hasFocus() || document.hidden) return;
    usage.seconds += TICK;
    saveSettings({ usageSeconds: usage.seconds });
    const busyNow = !$('exportSheet').hidden || !$('busy').hidden || !$('bakeSheet').hidden || Tour.isOpen();
    if (!usage.done && usage.seconds >= usage.nextAt && $('rateCard').hidden && !busyNow && $('newsCard').hidden) showRating();
    else if (usage.seconds >= NEWS_FALLBACK_SECONDS && !busyNow) showNewsletter();
  }, TICK * 1000);
}

// ---------- Newsletter & tips ----------
const support = { tip: false };
const news = { done: false, shownThisSession: false, afterSheet: false };
const NEWS_FALLBACK_SECONDS = 10 * 60;

function anythingOpen() {
  return !$('rateCard').hidden || !$('newsCard').hidden || Tour.isOpen() || !$('exportSheet').hidden || !$('bakeSheet').hidden;
}

// Show the update-email card. Automatic prompts appear at most once per session and
// never again after the user subscribes or says no thanks; the menu always shows it.
function showNewsletter(force = false) {
  if (!force && (news.done || news.shownThisSession || anythingOpen())) return false;
  news.shownThisSession = true;
  $('newsAsk').hidden = false;
  $('newsDone').hidden = true;
  $('newsError').hidden = true;
  $('newsGo').disabled = false;
  $('newsGo').textContent = 'Subscribe';
  $('newsCard').hidden = false;
  setTimeout(() => $('newsEmail').focus(), 60);
  return true;
}

function bindNewsletter(s) {
  news.done = !!s.newsletterDone;
  $('newsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('newsEmail').value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      $('newsError').textContent = 'Enter your email address so we can let you know.';
      $('newsError').hidden = false;
      return;
    }
    $('newsGo').disabled = true;
    $('newsGo').textContent = 'Subscribing…';
    const r = await api.support.subscribe(email, $('newsName').value);
    if (!r.ok) {
      $('newsError').textContent = r.msg;
      $('newsError').hidden = false;
      $('newsGo').disabled = false;
      $('newsGo').textContent = 'Subscribe';
      return;
    }
    news.done = true;
    saveSettings({ newsletterDone: 'subscribed' });
    $('newsDoneText').textContent = r.already ? 'You were already subscribed. Thanks for following along!' : 'Check your inbox to confirm your email.';
    $('newsAsk').hidden = true;
    $('newsDone').hidden = false;
    setTimeout(() => { $('newsCard').hidden = true; }, 4500);
  });
  $('newsNo').addEventListener('click', () => {
    news.done = true;
    saveSettings({ newsletterDone: 'declined' });
    $('newsCard').hidden = true;
  });
  $('newsClose').addEventListener('click', () => { $('newsCard').hidden = true; });
  api.onMenu('newsletter', () => showNewsletter(true));

  api.support.config().then((c) => {
    support.tip = !!c.tip;
  });
  $('btnExportTip').addEventListener('click', () => api.support.tip());
  $('btnBakeTip').addEventListener('click', () => api.support.tip());
}

// ---------- Guided tour ----------
// Bump when the tour changes, so everyone sees the new one once.
const TOUR_ID = '2.3';

function startTour() {
  if (Tour.isOpen()) return;
  for (const id of ['exportSheet', 'bakeSheet']) $(id).hidden = true;
  $('rateCard').hidden = true;
  Tour.start(({ skipped, step }) => {
    saveSettings({ tourSeen: TOUR_ID, tourSkippedAt: skipped ? step : null });
    if (!skipped) setTimeout(() => showNewsletter(), 700);
  });
}

function bindTour(s) {
  api.onMenu('tour', startTour);
  if (s.tourSeen === TOUR_ID) return;
  let started = false;
  const go = () => { if (!started) { started = true; setTimeout(startTour, 500); } };
  api.onShown(go);
}

// ---------- Startup ----------
async function start() {
  api.progress({ pct: 8, label: 'Starting color engine…' });
  try {
    renderer = new LutRenderer($('view'));
  } catch (e) {
    console.error(e);
    api.ready();
    toast(`LUTviewer couldn't start its GPU renderer: ${e.message}`, 15000);
    return;
  }
  observer = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const t = thumbs.get(en.target.dataset.id);
      if (t) t.visible = en.isIntersecting;
    }
    queuePump();
  }, { root: document.querySelector('main'), rootMargin: '200px' });

  const s = await api.settings.get();
  if (CS.CAMERAS.some((c) => c.id === s.cameraId)) state.cameraId = s.cameraId;
  state.tone = s.tone || 'filmic';
  state.exposure = s.exposure || 0;
  bindSections(s.sections);
  state.fullRange = !!s.fullRange;
  state.intensity = s.intensity ?? 1;
  state.favOnly = !!s.favOnly;

  api.progress({ pct: 15, label: 'Reading LUT library…' });
  state.luts = await api.library.list();
  for (let i = 0; i < state.luts.length; i++) {
    await loadLutIntoGpu(state.luts[i]);
    api.progress({ pct: 15 + (75 * (i + 1)) / state.luts.length, label: `Loading LUTs ${i + 1} / ${state.luts.length}` });
  }

  api.progress({ pct: 95, label: 'Building preview…' });
  buildCameraSelect();
  bindControls();
  setSeg('tone', state.tone);
  $('exposure').value = state.exposure;
  $('exposureOut').textContent = (state.exposure > 0 ? '+' : '') + state.exposure.toFixed(1);
  bindAdjust(s.adjust);
  if (s.stageMax) bindControls.applyStageMax(s.stageMax);
  $('fullRange').checked = state.fullRange;
  $('intensity').value = Math.round(state.intensity * 100);
  $('intensityOut').textContent = `${Math.round(state.intensity * 100)}%`;
  $('btnFavFilter').classList.toggle('on', state.favOnly);
  $('btnPin').classList.toggle('on', !!s.pinned);

  setSource({ kind: 'chart', el: makeTestChart(), name: 'Test chart' });
  buildGrid();
  selectLut(state.luts.some((l) => l.id === s.activeId) ? s.activeId : null);

  bindUpdates();
  bindExport();
  if (s.exportPrefs) Object.assign(exportState, s.exportPrefs);
  bindBake();
  bindNewsletter(s);
  bindTour(s);
  if (s.bakeSize) bakeState.size = String(s.bakeSize);
  if (BAKE_ACTION[s.bakeDest]) bakeState.dest = s.bakeDest;
  bindRating(s);
  api.onOpenPaths(handlePaths);
  api.onMenu('open-media', chooseMedia);
  api.onMenu('add-luts', chooseLuts);

  api.progress({ pct: 100, label: state.luts.length ? `${state.luts.length} LUTs ready` : 'Ready' });
  api.ready();
}

start();
