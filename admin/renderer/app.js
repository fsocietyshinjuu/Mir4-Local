/* Mir4Local admin app */
const PREFS_KEY = 'mir4local.admin.prefs.v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) el.append(kid instanceof Node ? kid : document.createTextNode(kid ?? ''));
  return el;
}

function readJson(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
const prefs = { theme: 'system', collapsed: false, ...readJson(PREFS_KEY, {}) };
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {} };

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const localOffset = () => -new Date().getTimezoneOffset();
const OFFSETS = [-720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330, 345, 360, 390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 840];
const LANGS = [
  ['ko', '한국어'], ['ja', '日本語'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['th', 'ไทย'],
  ['id', 'Bahasa Indonesia'], ['vi', 'Tiếng Việt'], ['de', 'Deutsch'], ['es', 'Español'],
  ['pt', 'Português'], ['ru', 'Русский'],
];
const DAY_CODES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function offsetLabel(min) {
  if (!min) return 'UTC';
  const a = Math.abs(min), hh = Math.floor(a / 60), mm = a % 60;
  return `UTC${min < 0 ? '-' : '+'}${hh}${mm ? ':' + String(mm).padStart(2, '0') : ''}`;
}

function normalize(d) {
  const utcOffset = Number.isFinite(d?.utcOffset) ? d.utcOffset : localOffset();
  return {
    version: 1,
    updatedAt: d?.updatedAt ?? null,
    utcOffset,
    timeLabel: offsetLabel(utcOffset),
    missions: Array.isArray(d?.missions) ? d.missions : [],
    worldBosses: Array.isArray(d?.worldBosses) ? d.worldBosses : [],
    events: Array.isArray(d?.events) ? d.events : [],
    crafting: Array.isArray(d?.crafting) ? d.crafting : [],
    mystery: Array.isArray(d?.mystery) ? d.mystery : [],
    announcements: Array.isArray(d?.announcements) ? d.announcements : [],
  };
}

/* ---------- Seg helpers ---------- */
function setSeg(el, v) { $$('button[data-v]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); }
function getSeg(el) { return $('button[aria-pressed="true"]', el)?.dataset.v; }
function bindSeg(el, onPick) {
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    setSeg(el, b.dataset.v);
    if (onPick) onPick(b.dataset.v);
  });
}

/* ---------- State ---------- */
let data = normalize(null);
let dirty = false;
let settings = {};
let editingId = null;
let formTimes = [];
let lastFocus = null;
let remembered = null; // map/area/type/cycle kept between "Save and add another"
const filters = { q: '', type: '', mode: '', cycle: '', map: '', area: '' };

const f = {
  form: $('#form'), name: $('#f-name'), map: $('#f-map'), area: $('#f-area'), location: $('#f-location'),
  type: $('#f-type'), cycle: $('#f-cycle'), time: $('#f-time'),
  mode: $('#f-mode'), respawn: $('#f-respawn'), respawnUnit: $('#f-respawn-unit'),
};
const els = {
  rows: $('#rows'), empty: $('#empty'), emptyText: $('#empty-text'), emptyActions: $('#empty-actions'),
  scroll: $('.scroll'), count: $('#count'), tz: $('#tz'), search: $('#search'), clear: $('#clear-btn'), drawer: $('#drawer'), scrim: $('#scrim'), chips: $('#chips'),
  formError: $('#form-error'), publish: $('#publish-btn'), pull: $('#pull-btn'), dot: $('#pub-dot'),
};

hydrateIcons();

function toast(msg, opts = {}) {
  const t = h('div', { class: `toast ${opts.kind || ''}`, role: opts.kind === 'error' ? 'alert' : 'status' }, h('span', {}, msg));
  if (opts.action) t.append(h('button', { type: 'button', class: 'btn small', onclick: () => { opts.action.fn(); t.remove(); } }, opts.action.label));
  t.append(h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Dismiss', onclick: () => t.remove() }, icon('x')));
  $('#toasts').append(t);
  setTimeout(() => t.remove(), opts.ms || (opts.kind === 'error' ? 10000 : 4500));
}

async function persist() { await window.admin.saveDraft({ data, dirty }); }
function touch() { dirty = true; persist(); renderAll(); }

/* ---------- Theme, nav, sidebar ---------- */
function syncThemeBtn() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#theme-btn .label').textContent = dark ? 'Light mode' : 'Dark mode';
  $('#theme-btn i').replaceChildren(icon(dark ? 'sun' : 'moon'));
}
function setTheme(t) { prefs.theme = t; savePrefs(); window.themeApply(); setSeg($('#theme-seg'), t); }
window.addEventListener('themechange', syncThemeBtn);
$('#theme-btn').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
bindSeg($('#theme-seg'), setTheme);

function showView(name) {
  $$('.view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  $$('.nav-item[data-view]').forEach((b) => b.setAttribute('aria-current', b.dataset.view === name ? 'page' : 'false'));
  if (name === 'dashboard') renderDashboard();
  if (SECTIONS[name]) renderSection(name);
}
$$('.nav-item[data-view]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));

function applyCollapsed() {
  $('#app').classList.toggle('collapsed', prefs.collapsed);
  $('#collapse-btn').title = prefs.collapsed ? 'Expand sidebar' : 'Collapse sidebar';
}
$('#collapse-btn').addEventListener('click', () => { prefs.collapsed = !prefs.collapsed; savePrefs(); applyCollapsed(); });

/* ---------- Time zone ---------- */
function renderTz() {
  const list = OFFSETS.includes(data.utcOffset) ? OFFSETS : [...OFFSETS, data.utcOffset].sort((a, b) => a - b);
  els.tz.replaceChildren(...list.map((o) => h('option', { value: String(o) }, offsetLabel(o))));
  els.tz.value = String(data.utcOffset);
  $('#tz-hint').textContent = offsetLabel(data.utcOffset);
}
els.tz.addEventListener('change', () => {
  data.utcOffset = Number(els.tz.value);
  data.timeLabel = offsetLabel(data.utcOffset);
  touch();
});

/* ---------- Spawn time parsing ---------- */
function parseTimes(str) {
  const times = [], bad = [];
  const norm = str.replace(/\s*(am|pm)\b/gi, '$1');
  for (const tok of norm.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/i.exec(tok);
    if (!m || (!m[2] && !m[3])) { bad.push(tok); continue; }
    let hh = Number(m[1]);
    const mm = m[2] ? Number(m[2]) : 0;
    const ap = m[3] && m[3].toLowerCase();
    if (mm > 59 || (ap ? hh < 1 || hh > 12 : hh > 24) || (hh === 24 && mm !== 0)) { bad.push(tok); continue; }
    if (ap) hh = (hh % 12) + (ap === 'pm' ? 12 : 0);
    times.push(`${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  }
  return { times, bad };
}
function adminClockParts(v) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (mm > 59 || h > 24 || (h === 24 && mm !== 0)) return null;
  return { h, m: mm, nextDay: h === 24 ? 1 : 0 };
}
function normalizeClock(v) {
  return parseTimes(String(v || '').trim()).times[0] || '';
}

function showFormError(msg) { els.formError.textContent = msg; els.formError.hidden = !msg; }

function renderChips() {
  els.chips.replaceChildren(...formTimes.map((t) =>
    h('span', { class: 'chip' }, t,
      h('button', { type: 'button', 'aria-label': `Remove ${t}`, onclick: () => { formTimes = formTimes.filter((x) => x !== t); renderChips(); } }, icon('x')))));
}

// Adds whatever is typed in the time box. Returns false if it couldn't be read.
function commitTimeInput() {
  const raw = f.time.value.trim();
  if (!raw) return true;
  const { times, bad } = parseTimes(raw);
  if (bad.length) { showFormError(`Couldn't read: ${bad.join(', ')}. Use 24-hour times like 08:30, or 8:30pm.`); return false; }
  for (const t of times) if (!formTimes.includes(t)) formTimes.push(t);
  formTimes.sort();
  f.time.value = '';
  showFormError('');
  renderChips();
  return true;
}
$('#add-time').addEventListener('click', () => { commitTimeInput(); f.time.focus(); });
f.time.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commitTimeInput(); } });

/* ---------- Drawer (add / edit) ---------- */
const MODE_HINT = {
  scheduled: 'Spawns at the same times every day. Players see a live countdown.',
  random: 'No fixed time. Players see "Random spawn" and no countdown.',
  respawn: 'Spawns again some time after it is killed. Players see "Respawns after kill".',
};
function syncTypeUI() {
  const spawn = getSeg(f.type) === 'Spawn';
  const mode = getSeg(f.mode) || 'scheduled';
  $('#mode-group').hidden = !spawn;
  $('#times-group').hidden = !(spawn && mode === 'scheduled');
  $('#respawn-group').hidden = !(spawn && mode === 'respawn');
  $('#mode-hint').textContent = MODE_HINT[mode];
}
bindSeg(f.type, syncTypeUI);
bindSeg(f.mode, syncTypeUI);
bindSeg(f.cycle);

function fillForm(m) {
  const v = m || { name: '', location: '', ...(remembered || { map: '', area: '', type: 'Spawn', cycle: 'Daily', spawnMode: 'scheduled' }), spawnTimes: [] };
  f.name.value = v.name; f.map.value = v.map; f.area.value = v.area; f.location.value = v.location;
  setSeg(f.type, v.type); setSeg(f.cycle, v.cycle); setSeg(f.mode, v.spawnMode || 'scheduled');
  const rm = v.respawnMinutes || 0;
  f.respawnUnit.value = rm && rm % 60 !== 0 ? 'minutes' : 'hours';
  f.respawn.value = rm ? String(rm % 60 === 0 ? rm / 60 : rm) : '';
  formTimes = [...(v.spawnTimes || [])];
  f.time.value = '';
  renderChips(); syncTypeUI(); showFormError('');
}

function openDrawer(m) {
  lastFocus = document.activeElement;
  editingId = m ? m.id : null;
  fillForm(m);
  $('#drawer-title').textContent = m ? 'Edit mission' : 'Add mission';
  $('#save-btn').textContent = m ? 'Save changes' : 'Add mission';
  $('#again-btn').hidden = !!m;
  els.drawer.hidden = false; els.scrim.hidden = false;
  requestAnimationFrame(() => {
    els.drawer.classList.add('open'); els.scrim.classList.add('open');
    f.name.focus();
  });
}

function closeDrawer() {
  els.drawer.classList.remove('open'); els.scrim.classList.remove('open');
  setTimeout(() => { els.drawer.hidden = true; els.scrim.hidden = true; }, 170);
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
$('#drawer-close').addEventListener('click', closeDrawer);
$('#cancel-btn').addEventListener('click', closeDrawer);
els.scrim.addEventListener('click', closeDrawer);
$('#add-btn').addEventListener('click', () => openDrawer(null));

f.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const again = !!(e.submitter && e.submitter.dataset.again);
  const type = getSeg(f.type);
  const mode = type === 'Spawn' ? getSeg(f.mode) || 'scheduled' : '';
  if (mode === 'scheduled') {
    if (!commitTimeInput()) return;
    if (!formTimes.length) { showFormError('Add at least one spawn time, or choose Random or After kill.'); return; }
  }
  const rec = {
    name: f.name.value.trim(), map: f.map.value.trim(), area: f.area.value.trim(), location: f.location.value.trim(),
    type, cycle: getSeg(f.cycle), spawnTimes: mode === 'scheduled' ? [...formTimes] : [],
  };
  if (mode) rec.spawnMode = mode;
  if (mode === 'respawn') {
    const n = parseFloat(f.respawn.value);
    if (Number.isFinite(n) && n > 0) rec.respawnMinutes = Math.round(n * (f.respawnUnit.value === 'hours' ? 60 : 1));
  }
  if (editingId) {
    const i = data.missions.findIndex((m) => m.id === editingId);
    data.missions[i] = { id: editingId, ...rec };
  } else {
    data.missions.push({ id: newId(), ...rec });
  }
  remembered = { map: rec.map, area: rec.area, type: rec.type, cycle: rec.cycle, spawnMode: rec.spawnMode || 'scheduled' };
  touch();
  if (again && !editingId) {
    fillForm(null);
    toast(`Added "${rec.name}"`);
    f.name.focus();
  } else {
    closeDrawer();
  }
});

/* ---------- List ---------- */
const anyFilter = () => !!(filters.q || filters.type || filters.mode || filters.cycle || filters.map || filters.area);

function visible() {
  const q = filters.q.trim().toLowerCase();
  return data.missions.filter((m) =>
    (!filters.type || m.type === filters.type) &&
    (!filters.mode || (m.type === 'Spawn' && (m.spawnMode || 'scheduled') === filters.mode)) &&
    (!filters.cycle || m.cycle === filters.cycle) &&
    (!filters.map || m.map === filters.map) &&
    (!filters.area || m.area === filters.area) &&
    (!q || [m.name, m.map, m.area, m.location].join(' ').toLowerCase().includes(q)));
}

function move(id, dir) {
  const i = data.missions.findIndex((m) => m.id === id), j = i + dir;
  if (j < 0 || j >= data.missions.length) return;
  [data.missions[i], data.missions[j]] = [data.missions[j], data.missions[i]];
  touch();
}

function duplicate(m) {
  const copy = { ...m, id: newId(), name: `${m.name} (copy)`, spawnTimes: [...(m.spawnTimes || [])] };
  data.missions.splice(data.missions.findIndex((x) => x.id === m.id) + 1, 0, copy);
  touch();
  openDrawer(copy);
}

function remove(m) {
  const idx = data.missions.findIndex((x) => x.id === m.id);
  data.missions.splice(idx, 1);
  touch();
  toast(`Deleted "${m.name}"`, {
    action: { label: 'Undo', fn: () => { data.missions.splice(Math.min(idx, data.missions.length), 0, m); touch(); } },
  });
}

function clearFilters() {
  Object.assign(filters, { q: '', type: '', mode: '', cycle: '', map: '', area: '' });
  els.search.value = '';
  renderAll();
}

const fmtMinutes = (min) => (min % 60 === 0 ? `${min / 60}h` : min > 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`);
function scheduleText(m) {
  if (m.type !== 'Spawn') return 'None';
  const mode = m.spawnMode || 'scheduled';
  if (mode === 'random') return 'Random spawn';
  if (mode === 'respawn') return m.respawnMinutes ? `Respawns after kill (about ${fmtMinutes(m.respawnMinutes)})` : 'Respawns after kill';
  return (m.spawnTimes || []).join(', ');
}

// pairs: [[value, label], ...]. An empty value means "all".
function fillSel(sel, pairs, current, allLabel) {
  sel.replaceChildren(h('option', { value: '' }, allLabel), ...pairs.map(([v, label]) => h('option', { value: v }, label)));
  sel.value = current;
}

function renderFilters() {
  const maps = [...new Set(data.missions.map((m) => m.map))].sort();
  if (!maps.includes(filters.map)) filters.map = '';
  const areas = [...new Set(data.missions.filter((m) => !filters.map || m.map === filters.map).map((m) => m.area))].sort();
  if (!areas.includes(filters.area)) filters.area = '';
  const same = (arr) => arr.map((v) => [v, v]);
  fillSel($('#flt-type'), same(['Spawn', 'Summon']), filters.type, 'All types');
  fillSel($('#flt-mode'), [['scheduled', 'Fixed times'], ['random', 'Random'], ['respawn', 'After kill']], filters.mode, 'All schedules');
  fillSel($('#flt-map'), same(maps), filters.map, 'All maps');
  fillSel($('#flt-area'), same(areas), filters.area, 'All areas');
  fillSel($('#flt-cycle'), same(['Daily', 'Weekly', 'Monthly']), filters.cycle, 'All cycles');
  els.clear.hidden = !anyFilter();
}

function renderTable() {
  const list = visible();
  const canReorder = !anyFilter();
  els.count.textContent = data.missions.length ? `(${data.missions.length})` : '';

  els.rows.replaceChildren(...list.map((m) => {
    const i = data.missions.indexOf(m);
    const ib = (label, ic, fn, disabled) => h('button', { type: 'button', class: 'btn icon', title: label, 'aria-label': `${label} ${m.name}`, disabled, onclick: fn }, icon(ic));
    const tb = (label, fn, danger) => h('button', { type: 'button', class: `btn act ${danger ? 'danger' : ''}`, 'aria-label': `${label} ${m.name}`, onclick: fn }, label);
    const why = canReorder ? '' : 'Clear filters to reorder';
    return h('tr', { ondblclick: () => openDrawer(m) },
      h('td', { class: 'num' }, String(i + 1)),
      h('td', { class: 'name' }, m.name),
      h('td', { class: 'muted' }, m.map),
      h('td', {}, h('div', {}, m.area), h('div', { class: 'meta' }, m.location)),
      h('td', {}, h('span', { class: `badge ${m.type.toLowerCase()}` }, m.type)),
      h('td', { class: 'muted' }, m.cycle),
      h('td', { class: 'sched' }, scheduleText(m)),
      h('td', { class: 'acts' },
        ib(why || 'Move up', 'up', () => move(m.id, -1), !canReorder || i === 0),
        ib(why || 'Move down', 'down', () => move(m.id, 1), !canReorder || i === data.missions.length - 1),
        ib('Duplicate', 'copy', () => duplicate(m)),
        tb('Edit', () => openDrawer(m)),
        tb('Delete', () => remove(m), true)));
  }));

  const none = list.length === 0;
  els.scroll.hidden = none;
  els.empty.hidden = !none;
  if (none) {
    els.emptyActions.replaceChildren();
    if (!data.missions.length) {
      els.emptyText.textContent = 'No missions yet. Add your first one, or load what is already published.';
      els.emptyActions.append(
        h('button', { type: 'button', class: 'btn primary', onclick: () => openDrawer(null) }, icon('plus'), 'Add mission'),
        h('button', { type: 'button', class: 'btn', onclick: () => pull(false) }, icon('download'), 'Pull published data'));
    } else {
      els.emptyText.textContent = 'No missions match your filters.';
      els.emptyActions.append(h('button', { type: 'button', class: 'btn', onclick: clearFilters }, 'Clear filters'));
    }
  }
}

function renderLists() {
  const uniq = (k) => [...new Set(data.missions.map((m) => m[k]))].sort();
  $('#maps').replaceChildren(...uniq('map').map((v) => h('option', { value: v })));
  $('#areas').replaceChildren(...uniq('area').map((v) => h('option', { value: v })));
}

[['#flt-type', 'type'], ['#flt-mode', 'mode'], ['#flt-map', 'map'], ['#flt-area', 'area'], ['#flt-cycle', 'cycle']].forEach(([sel, key]) =>
  $(sel).addEventListener('change', () => {
    filters[key] = $(sel).value;
    if (key === 'map') filters.area = '';
    renderFilters();
    renderTable();
  }));
els.clear.addEventListener('click', clearFilters);
els.search.addEventListener('input', () => { filters.q = els.search.value; els.clear.hidden = !anyFilter(); renderTable(); });

/* ---------- Publish view ---------- */
const SECTION_LABELS = { missions: 'Missions', worldBosses: 'World bosses', events: 'Events', crafting: 'Crafting', mystery: 'Mystery', announcements: 'Announcements' };
let publishPreview = null;
let publishPreviewSig = '';
let backupChoice = 0;
const dataSig = () => JSON.stringify({ ...data, updatedAt: null });

function renderPreview(preview) {
  const box = $('#pub-preview');
  if (!box) return;
  if (!preview) { box.replaceChildren(); return; }
  if (!preview.ok) { box.replaceChildren(h('p', { class: 'error' }, preview.error)); return; }
  const lines = preview.summary.map((s) =>
    `${SECTION_LABELS[s.key]}: ${s.before} → ${s.after} (added ${s.added}, changed ${s.changed}, removed ${s.removed})`);
  box.replaceChildren(
    h('div', { class: 'pub-preview-box' },
      h('strong', {}, preview.same ? 'No content changes since the last publish.' : 'Changes since the last publish:'),
      h('div', { class: 'pub-preview-lines' }, ...lines.map((line) => h('div', {}, line))),
      preview.issues.length ? h('p', { class: 'error' }, `${preview.issues.length} issue(s) to fix: ${preview.issues.slice(0, 5).join('; ')}`) : null),
  );
}

async function previewChanges() {
  const res = await window.admin.previewPublish(data);
  if (!res || !res.ok) { renderPreview(res || { ok: false, error: 'Preview failed.' }); return null; }
  publishPreview = res;
  publishPreviewSig = dataSig();
  renderPreview(res);
  return res;
}

async function renderBackups() {
  const res = await window.admin.backups();
  const box = $('#backup-list'), btn = $('#rollback-btn');
  if (!box || !res || !res.ok || !res.backups.length) {
    if (box) box.replaceChildren(h('div', { class: 'sub' }, 'No backups yet. They are created when you publish.'));
    if (btn) btn.disabled = true;
    return;
  }
  const list = res.backups;
  if (!list.some((b) => b.index === backupChoice)) backupChoice = list[0].index;
  box.replaceChildren(...list.map((b) => h('label', { class: 'backup-row' },
    h('input', {
      type: 'radio', name: 'backup', value: String(b.index), checked: b.index === backupChoice,
      onchange: () => { backupChoice = Number(b.index); },
    }),
    h('span', {}, `Published ${new Date(b.updatedAt || b.savedAt).toLocaleString()} · ` +
      `${b.counts.missions} missions, ${b.counts.worldBosses} bosses, ${b.counts.events} events, ` +
      `${b.counts.crafting} recipes, ${b.counts.mystery} mysteries, ${b.counts.announcements} announcements`))));
  btn.disabled = false;
}

function renderPublish() {
  const spawn = data.missions.filter((m) => m.type === 'Spawn').length;
  $('#pub-state').textContent = dirty ? 'You have unpublished changes' : 'Everything is published';
  $('#pub-state').dataset.dirty = String(dirty);
  $('#pub-meta').textContent =
    `${data.missions.length} missions (${spawn} spawn, ${data.missions.length - spawn} summon) · ` +
    `${data.worldBosses.length} world bosses · ${data.events.length} events · ${data.crafting.length} recipes · ` +
    `${data.mystery.length} mysteries · ${data.announcements.length} announcements. ` +
    (data.updatedAt ? `Last published ${new Date(data.updatedAt).toLocaleString()}.` : 'Not published yet.');
  $('#pub-target').textContent =
    `Saves data/missions.json to ${settings.owner || '?'}/${settings.repo || '?'} (${settings.branch || 'main'}). ` +
    'Players see changes when their app next refreshes, within 15 minutes or when they press Refresh.';
  els.dot.hidden = !dirty;
  if (publishPreview && publishPreviewSig !== dataSig()) { publishPreview = null; renderPreview(null); }
}

function renderAll() {
  renderLists(); renderFilters(); renderTable(); renderTz(); renderPublish();
  renderBackups();
  renderDashboard();
  Object.keys(SECTIONS).forEach(renderSection);
}

async function publish() {
  data.timeLabel = offsetLabel(data.utcOffset);
  if (!publishPreview || publishPreviewSig !== dataSig()) {
    const preview = await previewChanges();
    if (!preview) return;
  }
  if (publishPreview.issues.length) {
    return toast(`Fix ${publishPreview.issues.length} issue(s) before publishing. See Preview changes.`, { kind: 'error' });
  }
  const details = publishPreview.summary.map((s) => `${SECTION_LABELS[s.key]} ${s.before}→${s.after}`).join(', ');
  if (!confirm(`Publish to ${settings.owner || '?'}/${settings.repo || '?'}?\n\n${details}\n\nA backup is saved first.`)) return;
  els.publish.disabled = true;
  const res = await window.admin.publish(data);
  els.publish.disabled = false;
  if (!res.ok) return toast(res.error, { kind: 'error' });
  data.updatedAt = res.updatedAt;
  dirty = false;
  publishPreview = null;
  await persist();
  renderAll();
  toast('Published. Players will see it on their next refresh.');
}
els.publish.addEventListener('click', publish);
$('#preview-btn').addEventListener('click', () => previewChanges());

async function rollback() {
  const chosen = (await window.admin.backups()).backups.find((b) => b.index === backupChoice);
  const label = chosen ? new Date(chosen.updatedAt || chosen.savedAt).toLocaleString() : 'this backup';
  if (!confirm(`Replace the published data with the version from ${label}? The current version will be saved as a backup.`)) return;
  const btn = $('#rollback-btn');
  btn.disabled = true;
  const res = await window.admin.rollback(backupChoice);
  btn.disabled = false;
  if (!res.ok) return toast(res.error, { kind: 'error' });
  const pulled = await window.admin.pull();
  if (pulled.ok && pulled.data) {
    data = normalize(pulled.data);
    dirty = false;
    await persist();
    renderAll();
  }
  toast('Rolled back. Players will see the restored version on their next refresh.');
}
$('#rollback-btn').addEventListener('click', rollback);

async function pull(askFirst) {
  if (askFirst && dirty && !confirm('You have unpublished changes. Pulling replaces them with the published data. Continue?')) return;
  els.pull.disabled = true;
  const res = await window.admin.pull();
  els.pull.disabled = false;
  if (!res.ok) return toast(res.error, { kind: 'error' });
  if (!res.data) return toast('Nothing is published yet. Add missions and publish them.');
  data = normalize(res.data);
  dirty = false;
  publishPreview = null;
  await persist();
  renderAll();
  toast('Loaded the published data.');
}
els.pull.addEventListener('click', () => pull(true));

/* ---------- Settings view ---------- */
function fillSettings() {
  $('#s-owner').value = settings.owner || '';
  $('#s-repo').value = settings.repo || '';
  $('#s-branch').value = settings.branch || 'main';
  $('#s-token').value = '';
  $('#token-hint').textContent = settings.hasToken
    ? 'A token is saved on this computer. Leave blank to keep it.'
    : 'Needs Contents: read and write on this repository. Stored encrypted on this computer.';
}
$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await window.admin.saveSettings({
    owner: $('#s-owner').value, repo: $('#s-repo').value, branch: $('#s-branch').value, token: $('#s-token').value,
  });
  if (!res.ok) return toast(res.error, { kind: 'error' });
  settings = res.settings;
  fillSettings();
  renderPublish();
  toast('Settings saved.');
});

/* ---------- Extra content sections (World Boss / Events / Crafting / Mystery) ---------- */
const sectionFilters = {};
let secState = null;

const secDialog = h('dialog', { id: 'section-dialog', class: 'section-dialog', 'aria-labelledby': 'section-dialog-title' },
  h('form', { id: 'section-form', autocomplete: 'off' },
    h('h2', { id: 'section-dialog-title' }),
    h('div', { class: 'drawer-body', id: 'section-form-body' }),
    h('p', { class: 'error', id: 'section-form-error', role: 'alert', hidden: true }),
    h('div', { class: 'dialog-foot' },
      h('button', { type: 'submit', class: 'btn primary', id: 'section-save' }, 'Save'),
      h('button', { type: 'submit', class: 'btn', id: 'section-again', 'data-again': '1' }, 'Save and add another'),
      h('button', { type: 'button', class: 'btn', id: 'section-cancel' }, 'Cancel'))));
document.body.append(secDialog);

function getPath(obj, path) { return String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function setPath(obj, path, value) {
  const parts = String(path).split('.'), last = parts.pop();
  const owner = parts.reduce((o, k) => (o && o[k] != null ? o[k] : (o[k] = {})), obj);
  if (owner) owner[last] = value;
}
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function ownerOf(rec, ownerPath) { return ownerPath ? getPath(rec, ownerPath) : rec; }
function getI18n(rec, item, lang) {
  const map = ownerOf(rec, item.ownerPath || '')?.i18n?.[item.field];
  return item.index != null ? map?.[item.index]?.[lang] : map?.[lang];
}
function setI18n(rec, item, lang, value) {
  const owner = ownerOf(rec, item.ownerPath || '');
  if (!owner) return;
  owner.i18n = owner.i18n || {};
  if (item.index != null) {
    // Indexed fields (e.g. Mystery scrolls) are arrays so the public app can look them up by position.
    let arr = owner.i18n[item.field];
    if (!Array.isArray(arr)) {
      const old = arr || {};
      arr = Object.keys(old).sort((a, b) => Number(a) - Number(b)).map((k) => old[k]);
      owner.i18n[item.field] = arr;
    }
    while (arr.length <= item.index) arr.push({});
    arr[item.index] = arr[item.index] || {};
    arr[item.index][lang] = value;
  } else {
    owner.i18n[item.field] = owner.i18n[item.field] || {};
    owner.i18n[item.field][lang] = value;
  }
}
function adminCell(rec, path, countPath) {
  const value = getPath(rec, path);
  if (value === undefined || value === null || value === '') return h('span', { class: 'muted' }, '—');
  const map = (countPath ? getPath(rec, countPath) : rec?.i18n?.[path]) || {};
  const count = Array.isArray(map) ? map.filter((x) => x && Object.keys(x).length).length : Object.keys(map).length;
  return h('div', {}, String(value), count ? h('span', { class: 'pill', title: `${count} translations` }, ` 🌐 ${count}`) : null);
}
function normalizeSchedule(schedule) {
  return (Array.isArray(schedule) ? schedule : []).map((e) => {
    const days = [...new Set((e.days || []).map((d) => (d === '*' ? '*' : (DAY_CODES.includes(d) ? DAY_CODES.indexOf(d) : Number(d)))))]
      .filter((d) => d === '*' || (Number.isInteger(d) && d >= 0 && d <= 6));
    const times = [...new Set((e.times || []).map((t) => String(t).trim()).filter(Boolean))].sort();
    const endTime = normalizeClock(e.endTime ?? e.end);
    const rec = { days, times };
    if (endTime) rec.endTime = endTime;
    return rec;
  }).filter((e) => e.days.length && e.times.length);
}
function scheduleTextAdmin(schedule) {
  const lines = normalizeSchedule(schedule).map((e) => {
    const day = e.days.includes('*') ? 'Daily' : e.days.map((d) => DAY_CODES[d]).join(', ');
    return `${day}: ${e.times.join(', ')}${e.endTime ? ` – ${e.endTime}` : ''}`;
  });
  return lines.length ? lines.join(' · ') : 'No fixed schedule';
}
function scheduleEditor(owner, path, label) {
  const list = getPath(owner, path) || (setPath(owner, path, []), getPath(owner, path));
  const wrap = h('div', { class: 'fld' }, h('span', {}, label), h('div', { class: 'sched-editor' }));
  const rows = () => {
    const area = $('.sched-editor', wrap);
    area.replaceChildren(...list.map((entry, i) => {
      const day = h('select', { class: 'field', 'aria-label': `Day ${i + 1}` },
        h('option', { value: '*' }, 'Every day'), ...DAY_CODES.map((d, n) => h('option', { value: String(n) }, d)));
      day.value = String(entry.days && entry.days[0] != null ? entry.days[0] : '*');
      day.addEventListener('change', () => { entry.days = [day.value === '*' ? '*' : Number(day.value)]; });
      const times = h('input', { class: 'field', value: (entry.times || []).join(', '), placeholder: '11:00, 17:00, 23:00', 'aria-label': `Times ${i + 1}` });
      times.addEventListener('input', () => { entry.times = parseTimes(times.value).times; });
      const end = h('input', { class: 'field', value: entry.endTime || '', placeholder: 'Ends 23:00', 'aria-label': `End time ${i + 1}`, title: 'Leave blank for a normal spawn time' });
      end.addEventListener('input', () => {
        const v = normalizeClock(end.value);
        if (v) entry.endTime = v; else delete entry.endTime;
      });
      const rm = h('button', { type: 'button', class: 'btn icon', title: 'Remove row', 'aria-label': 'Remove schedule row', onclick: () => { list.splice(i, 1); rows(); } }, icon('x'));
      return h('div', { class: 'sched-row' }, day, times, end, rm);
    }), h('button', { type: 'button', class: 'btn small', onclick: () => { list.push({ days: ['*'], times: [], endTime: '' }); rows(); } }, icon('plus'), 'Add schedule row'));
  };
  rows();
  return wrap;
}
function textEditor(rec, field) {
  const attrs = { class: 'field', value: getPath(rec, field.path) || '' };
  if (field.type === 'url') attrs.type = 'url';
  if (field.placeholder) attrs.placeholder = field.placeholder;
  const input = h('input', attrs);
  input.addEventListener('input', () => setPath(rec, field.path, input.value));
  return h('label', { class: 'fld' }, h('span', {}, field.label), input);
}
function textAreaEditor(rec, field) {
  const input = h('textarea', { class: 'field textarea', rows: field.rows || 5, placeholder: field.placeholder || '', maxlength: field.maxlength || 4000 });
  input.value = getPath(rec, field.path) || '';
  input.addEventListener('input', () => setPath(rec, field.path, input.value));
  return h('label', { class: 'fld' }, h('span', {}, field.label), input);
}
function checkboxEditor(rec, field) {
  const input = h('input', { type: 'checkbox', checked: getPath(rec, field.path) !== false });
  input.checked = getPath(rec, field.path) !== false;
  input.addEventListener('change', () => setPath(rec, field.path, input.checked));
  return h('label', { class: 'fld checkbox-field' }, input, h('span', {}, field.label));
}
/* Badge images are uploaded unchanged so zoomed previews keep their original detail. */
async function readBadgeFile(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.');
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('That image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function badgeImageEditor(rec) {
  const name = String(rec.badge || rec.boss || '').trim() || 'Summon Badge';
  const wrap = h('div', { class: 'fld badge-upload' }, h('span', {}, name));
  const preview = h('div', { class: 'badge-preview' });
  const status = h('span', { class: 'sub', role: 'status' });
  const input = h('input', {
    type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Upload summon badge image',
  });
  const remove = h('button', { type: 'button', class: 'btn small', onclick: async () => {
    const oldUrl = rec.badgeImage;
    if (!oldUrl) return;
    if (!data.crafting.some((c) => c !== rec && c.badgeImage === oldUrl) && window.admin.deleteBadge) {
      await window.admin.deleteBadge({ url: oldUrl });
    }
    rec.badgeImage = '';
    status.className = 'sub';
    status.textContent = 'Image removed. Save to update the recipe.';
    paint();
  } }, 'Remove image');

  function say(msg, error) { status.className = error ? 'sub error' : 'sub'; status.textContent = msg; }
  function paint() {
    preview.replaceChildren(rec.badgeImage
      ? h('button', { type: 'button', class: 'badge-thumb-link', title: 'Preview badge image', 'aria-label': 'Preview badge image',
          onclick: (e) => { e.stopPropagation(); openBadgePreview(rec, rec.badge || rec.boss); } },
          h('img', { class: 'badge-thumb', src: rec.badgeImage, alt: 'Uploaded summon badge', loading: 'lazy', referrerpolicy: 'no-referrer' }))
      : h('span', { class: 'muted' }, 'No image uploaded yet.'));
    remove.disabled = !rec.badgeImage;
  }

  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    if (!file) return;
    input.value = ''; // allow choosing the same file again
    input.disabled = true;
    say('Reading image…');
    try {
      const dataUrl = await readBadgeFile(file);
      say('Uploading image…');
      const id = rec.id || (rec.id = newId());
      const res = await window.admin.uploadBadge({
        dataUrl,
        id,
        replaceUrl: rec.badgeImage || '',
      });
      if (!res || !res.ok) throw new Error(res && res.error ? res.error : 'Upload failed.');
      rec.badgeImage = res.url;
      paint();
      say('Image uploaded. Save to update the recipe.');
    } catch (err) {
      say(err && err.message ? err.message : 'Upload failed.', true);
    } finally {
      input.disabled = false;
    }
  });

  paint();
  wrap.append(preview, input, h('div', { class: 'row-actions' }, remove), status);
  return wrap;
}

function openBadgePreview(rec, label) {
  const dlg = $('#badge-dialog');
  const img = $('#badge-dialog-img');
  const empty = $('#badge-dialog-empty');
  const src = String(rec && rec.badgeImage || '').trim();
  const safe = /^https:\/\//i.test(src) || /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(src);
  const name = label || 'Summon Badge';
  $('#badge-dialog-title').textContent = name;
  img.onerror = () => { img.hidden = true; empty.hidden = false; };
  if (safe) {
    img.hidden = true;
    img.src = src;
    img.alt = name;
    img.hidden = false;
    empty.hidden = true;
  } else {
    img.onerror = null;
    img.removeAttribute('src');
    img.hidden = true;
    empty.hidden = false;
  }
  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
}

function areasEditor(rec) {
  const list = rec.areas || (rec.areas = []);
  const wrap = h('div', { class: 'fld' }, h('span', {}, 'Event areas and locations'), h('div', { class: 'mini-list' }));
  const rows = () => {
    const box = $('.mini-list', wrap);
    box.replaceChildren(...list.map((a, i) => {
      const fields = h('div', { class: 'fields' });
      [['map', 'Map'], ['area', 'Area'], ['location', 'Location']].forEach(([key, label]) => {
        const input = h('input', { class: 'field', value: a[key] || '', placeholder: label, 'aria-label': `${label} ${i + 1}` });
        input.addEventListener('input', () => { a[key] = input.value; });
        fields.append(h('label', { class: 'fld' }, h('span', {}, label), input));
      });
      fields.append(scheduleEditor(a, 'schedule', `Schedule for area ${i + 1}`));
      return h('div', { class: 'mini-item' }, fields,
        h('button', { type: 'button', class: 'btn icon', title: 'Remove area', 'aria-label': `Remove area ${i + 1}`, onclick: () => { list.splice(i, 1); rows(); } }, icon('x')));
    }), h('button', { type: 'button', class: 'btn small', onclick: () => { list.push({ map: '', area: '', location: '', schedule: [] }); rows(); } }, icon('plus'), 'Add area / location'));
  };
  rows();
  return wrap;
}
function scrollsEditor(rec) {
  const list = rec.scrolls || (rec.scrolls = []);
  const wrap = h('div', { class: 'fld' }, h('span', {}, 'Scrolls'), h('div', { class: 'mini-list' }));
  const rows = () => {
    const box = $('.mini-list', wrap);
    box.replaceChildren(...list.map((scroll, i) => {
      const input = h('input', { class: 'field', value: scroll, placeholder: `Scroll ${i + 1}`, 'aria-label': `Scroll ${i + 1}` });
      input.addEventListener('input', () => { list[i] = input.value; });
      return h('div', { class: 'mini-item' }, h('div', { class: 'fields' }, input),
        h('button', { type: 'button', class: 'btn icon', title: 'Remove scroll', 'aria-label': `Remove scroll ${i + 1}`, onclick: () => { list.splice(i, 1); rows(); } }, icon('x')));
    }), h('button', { type: 'button', class: 'btn small', onclick: () => { list.push(''); rows(); } }, icon('plus'), 'Add scroll'));
  };
  rows();
  return wrap;
}
function translationEditor(cfg, rec) {
  const items = cfg.translatable(rec).filter((x) => x.text);
  const details = h('details', { class: 'i18n-block' }, h('summary', {}, `Translations (${LANGS.length} languages)`));
  const grid = h('div', { class: 'i18n-grid' });
  for (const item of items) {
    const field = h('div', { class: 'i18n-field' }, h('span', {}, item.label));
    const row = h('div', { class: 'i18n-row' });
    for (const [code, name] of LANGS) {
      const input = h('input', { class: 'field', value: getI18n(rec, item, code) || '', placeholder: name, 'aria-label': `${item.label} — ${name}` });
      input.addEventListener('input', () => setI18n(rec, item, code, input.value));
      row.append(h('label', {}, h('span', {}, name), input));
    }
    field.append(row);
    grid.append(field);
  }
  details.append(grid);
  return details;
}
function renderSectionForm() {
  if (!secState) return;
  const cfg = SECTIONS[secState.key], rec = secState.record;
  $('#section-dialog-title').textContent = `${secState.editingId ? 'Edit' : 'Add'} ${cfg.singular}`;
  $('#section-again').hidden = !!secState.editingId;
  $('#section-form-error').hidden = true;
  $('#section-form-body').replaceChildren(...cfg.fields.map((f) => {
    if (f.type === 'schedule') return scheduleEditor(rec, f.path, f.label);
    if (f.type === 'image') return badgeImageEditor(rec);
    if (f.type === 'areas') return areasEditor(rec);
    if (f.type === 'scrolls') return scrollsEditor(rec);
    if (f.type === 'textarea') return textAreaEditor(rec, f);
    if (f.type === 'checkbox') return checkboxEditor(rec, f);
    return textEditor(rec, f);
  }), translationEditor(cfg, rec));
}
function openSectionDrawer(key, record) {
  const cfg = SECTIONS[key];
  secState = { key, editingId: record ? record.id : null, record: clone(record || cfg.blank()) };
  renderSectionForm();
  secDialog.showModal();
}
function closeSectionDrawer() { secDialog.close(); secState = null; }
$('#section-cancel').addEventListener('click', closeSectionDrawer);
secDialog.addEventListener('click', (e) => { if (e.target === secDialog) closeSectionDrawer(); });
$('#badge-close').addEventListener('click', () => $('#badge-dialog').close());
$('#badge-dialog').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
function secFormError(msg) { const el = $('#section-form-error'); el.textContent = msg; el.hidden = !msg; }

$('#section-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!secState) return;
  const cfg = SECTIONS[secState.key], rec = secState.record;
  for (const field of cfg.fields.filter((f) => f.required && f.type !== 'schedule' && f.type !== 'areas' && f.type !== 'scrolls')) {
    if (!String(getPath(rec, field.path) || '').trim()) {
      secFormError(`${field.label} is required.`);
      $(`#section-form-body input`)?.focus();
      return;
    }
  }
  if (cfg.key === 'events') {
    rec.areas = (rec.areas || []).filter((a) => [a.map, a.area, a.location].some((v) => String(v || '').trim()));
    rec.areas.forEach((a) => { a.schedule = normalizeSchedule(a.schedule); });
    if (!rec.areas.length && !String(rec.name || '').trim()) { secFormError('Add at least one event area.'); return; }
  }
  if (cfg.key === 'mystery') rec.scrolls = (rec.scrolls || []).map(String).map((s) => s.trim()).filter(Boolean);
  if (cfg.key === 'announcements') {
    rec.title = String(rec.title || '').trim();
    rec.body = String(rec.body || '').trim();
    rec.active = rec.active !== false;
  }
  cfg.fields.filter((f) => f.type === 'schedule').forEach((f) => setPath(rec, f.path, normalizeSchedule(getPath(rec, f.path))));

  const list = data[cfg.key];
  if (secState.editingId) {
    const i = list.findIndex((r) => r.id === secState.editingId);
    if (i >= 0) list[i] = { ...rec, id: secState.editingId };
  } else list.push({ id: newId(), ...rec });
  const again = !!(e.submitter && e.submitter.dataset.again) && !secState.editingId;
  const label = getPath(rec, cfg.namePath) || cfg.singular;
  touch();
  toast(`${secState.editingId ? 'Saved' : 'Added'} "${label}"`);
  if (again) { secState = { key: secState.key, editingId: null, record: clone(cfg.blank()) }; renderSectionForm(); }
  else closeSectionDrawer();
});

const SECTIONS = {
  worldboss: {
    key: 'worldBosses', body: '#wb-body', title: 'World Boss', singular: 'world boss', plural: 'world bosses', namePath: 'name',
    blank: () => ({ name: '', map: '', area: '', location: '', schedule: [] }),
    search: ['name', 'map', 'area', 'location', 'schedule'],
    columns: [['#', (_r, i) => String(i + 1)], ['Boss', (r) => adminCell(r, 'name')],
      ['Map', (r) => adminCell(r, 'map')],
      ['Area / Location', (r) => h('div', {}, h('div', {}, adminCell(r, 'area')), h('div', { class: 'meta' }, adminCell(r, 'location')))],
      ['Schedule', (r) => h('div', { class: 'sched' }, scheduleTextAdmin(r.schedule))]],
    fields: [
      { path: 'name', label: 'Boss', required: true }, { path: 'map', label: 'Map', required: true },
      { path: 'area', label: 'Area', required: true }, { path: 'location', label: 'Location', required: true },
      { path: 'schedule', label: 'Spawn schedule', type: 'schedule' },
    ],
    translatable: (r) => [
      { ownerPath: '', field: 'name', label: 'Boss', text: r.name }, { ownerPath: '', field: 'map', label: 'Map', text: r.map },
      { ownerPath: '', field: 'area', label: 'Area', text: r.area }, { ownerPath: '', field: 'location', label: 'Location', text: r.location },
    ],
  },
  events: {
    key: 'events', body: '#ev-body', title: 'Events', singular: 'event', plural: 'events', namePath: 'name',
    blank: () => ({ name: '', map: '', area: '', location: '', schedule: [], areas: [] }),
    search: ['name', 'map', 'area', 'location', 'schedule', 'areas'],
    columns: [['#', (_r, i) => String(i + 1)], ['Event', (r) => adminCell(r, 'name')],
      ['Map', (r) => adminCell(r, 'map')],
      ['Area / Location', (r) => h('div', { class: 'sched' }, (r.areas || []).length
        ? r.areas.map((a, i) => h('div', { class: 'area-line' }, h('span', {}, adminCell(a, 'area')),
            h('div', { class: 'meta' }, adminCell(a, 'map'), adminCell(a, 'location')),
            h('div', { class: 'meta' }, scheduleTextAdmin(a.schedule))))
        : h('div', {}, adminCell(r, 'area'), h('div', { class: 'meta' }, adminCell(r, 'location'))))],
      ['Schedule', (r) => h('div', { class: 'sched' }, scheduleTextAdmin(collectEventSchedule(r)))]],
    fields: [
      { path: 'name', label: 'Event', required: true }, { path: 'map', label: 'Map (default)' },
      { path: 'schedule', label: 'Default schedule', type: 'schedule' }, { path: 'areas', label: 'Areas', type: 'areas' },
    ],
    translatable: (r) => [
      { ownerPath: '', field: 'name', label: 'Event', text: r.name },
      { ownerPath: '', field: 'map', label: 'Default map', text: r.map },
      ...(r.areas || []).flatMap((a, i) => [
        { ownerPath: `areas.${i}`, field: 'map', label: `Area ${i + 1} · Map`, text: a.map },
        { ownerPath: `areas.${i}`, field: 'area', label: `Area ${i + 1} · Area`, text: a.area },
        { ownerPath: `areas.${i}`, field: 'location', label: `Area ${i + 1} · Location`, text: a.location },
      ]),
    ],
  },
  crafting: {
    key: 'crafting', body: '#cr-body', title: 'Crafting', singular: 'crafting recipe', plural: 'crafting recipes', namePath: 'boss',
    blank: () => ({ boss: '', badge: '', badgeImage: '', npc: '', npcLocation: '', summonLocation: '' }),
    search: ['boss', 'badge', 'npc', 'npcLocation', 'summonLocation'],
    columns: [['#', (_r, i) => String(i + 1)], ['Boss', (r) => adminCell(r, 'boss')],
      ['Summon Badge', (r) => {
        const cell = adminCell(r, 'badge');
        const label = String(r.badge || r.boss || 'recipe');
        cell.classList.add('link-btn');
        cell.setAttribute('role', 'button');
        cell.tabIndex = 0;
        cell.title = `Preview badge image for ${label}`;
        cell.onclick = (e) => { e.stopPropagation(); openBadgePreview(r, label); };
        cell.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cell.click(); } };
        return cell;
      }],
      ['Badge Image', (r) => r.badgeImage
        ? h('button', { type: 'button', class: 'badge-thumb-link', title: 'Preview badge image',
            'aria-label': `Preview badge image for ${r.badge || r.boss || 'recipe'}`,
            onclick: (e) => { e.stopPropagation(); openBadgePreview(r, r.badge || r.boss); } },
            h('img', { class: 'badge-thumb', src: r.badgeImage, alt: r.badge || '', loading: 'lazy', referrerpolicy: 'no-referrer' }))
        : h('span', { class: 'muted' }, '—')],
      ['Crafting NPC / Location', (r) => h('div', {}, adminCell(r, 'npc'), h('div', { class: 'meta' }, adminCell(r, 'npcLocation')))],
      ['Summon Location', (r) => adminCell(r, 'summonLocation')]],
    fields: [
      { path: 'boss', label: 'Boss', required: true }, { path: 'badge', label: 'Summon Badge', required: true },
      { path: 'badgeImage', label: 'Summon Badge', type: 'image' },
      { path: 'npc', label: 'Crafting NPC' }, { path: 'npcLocation', label: 'Crafting Location' },
      { path: 'summonLocation', label: 'Summon Location' },
    ],
    translatable: (r) => [
      { ownerPath: '', field: 'boss', label: 'Boss', text: r.boss }, { ownerPath: '', field: 'badge', label: 'Summon Badge', text: r.badge },
      { ownerPath: '', field: 'npc', label: 'Crafting NPC', text: r.npc },
      { ownerPath: '', field: 'npcLocation', label: 'Crafting Location', text: r.npcLocation },
      { ownerPath: '', field: 'summonLocation', label: 'Summon Location', text: r.summonLocation },
    ],
  },
  mystery: {
    key: 'mystery', body: '#my-body', title: 'Mystery', singular: 'mystery', plural: 'mysteries', namePath: 'name',
    blank: () => ({ name: '', scrolls: [], tutorial: '' }),
    search: ['name', 'scrolls', 'tutorial'],
    columns: [['#', (_r, i) => String(i + 1)], ['Mystery', (r) => adminCell(r, 'name')],
      ['Scrolls', (r) => h('div', { class: 'fchips' }, (r.scrolls || []).map((s, i) => h('span', { class: 'pill' }, getI18n(r, { field: 'scrolls', index: i }, 'en') || s)))],
      ['Tutorial', (r) => r.tutorial ? h('a', { class: 'link', href: r.tutorial, target: '_blank', rel: 'noopener noreferrer' }, 'Open link') : h('span', { class: 'muted' }, '—')]],
    fields: [
      { path: 'name', label: 'Mystery', required: true }, { path: 'scrolls', label: 'Scrolls', type: 'scrolls' },
      { path: 'tutorial', label: 'Tutorial Link', type: 'url', placeholder: 'https://…' },
    ],
    translatable: (r) => [
      { ownerPath: '', field: 'name', label: 'Mystery', text: r.name },
      ...(r.scrolls || []).map((s, i) => ({ ownerPath: '', field: 'scrolls', index: i, label: `Scroll ${i + 1}`, text: s })),
    ],
  },
  announcements: {
    key: 'announcements', body: '#an-body', title: 'Announcements', singular: 'announcement', plural: 'announcements', namePath: 'title',
    blank: () => ({ title: '', body: '', active: true }),
    search: ['title', 'body', 'active'],
    columns: [['#', (_r, i) => String(i + 1)], ['Announcement', (r) => adminCell(r, 'title')],
      ['Message', (r) => h('div', { class: 'sched' }, String(r.body || '').slice(0, 120) || '—')],
      ['Status', (r) => h('button', {
        type: 'button', class: `badge ${r.active !== false ? 'on' : 'off'}`, title: 'Toggle public visibility',
        onclick: (e) => { e.stopPropagation(); r.active = r.active === false; touch(); toast(r.active ? 'Announcement is active.' : 'Announcement is hidden.'); },
      }, r.active !== false ? 'Active' : 'Hidden')]],
    fields: [
      { path: 'title', label: 'Title', required: true },
      { path: 'body', label: 'Message', type: 'textarea', rows: 5, maxlength: 4000, required: true, placeholder: 'Write the announcement shown in the public app.' },
      { path: 'active', label: 'Show this announcement in the public app', type: 'checkbox' },
    ],
    translatable: (r) => [
      { ownerPath: '', field: 'title', label: 'Title', text: r.title },
      { ownerPath: '', field: 'body', label: 'Message', text: r.body },
    ],
  },
};

function collectEventSchedule(e) {
  return [...(Array.isArray(e.schedule) ? e.schedule : []), ...(e.areas || []).flatMap((a) => (Array.isArray(a.schedule) ? a.schedule : []))];
}
function sectionVisible(key) {
  const cfg = SECTIONS[key], q = (sectionFilters[key] || '').trim().toLowerCase();
  const list = data[cfg.key];
  if (!q) return list;
  return list.filter((r) => [cfg.search.map((p) => getPath(r, p)), JSON.stringify(r.i18n || {})].flat().join(' ').toLowerCase().includes(q));
}
function renderSectionTable(key) {
  const cfg = SECTIONS[key], list = sectionVisible(key);
  const tbody = $(`${cfg.body} tbody`), empty = $(`${cfg.body} .empty`);
  const clear = $(`${cfg.body} [data-action="clear"]`);
  if (clear) clear.hidden = !(sectionFilters[key] || '').trim();
  $(`${cfg.body} .scroll`).hidden = !list.length;
  empty.hidden = list.length > 0;
  if (!list.length) {
    empty.querySelector('p').textContent = data[cfg.key].length ? `No ${cfg.title.toLowerCase()} match your search.` : `No ${cfg.plural} yet. Add one to get started.`;
    empty.querySelector('button').onclick = () => { if (data[cfg.key].length) { sectionFilters[key] = ''; $(`${cfg.body} input[type="search"]`).value = ''; renderSectionTable(key); } else openSectionDrawer(key, null); };
    empty.querySelector('button').textContent = data[cfg.key].length ? 'Clear search' : `Add ${cfg.singular}`;
  }
  tbody.replaceChildren(...list.map((r) => {
    const i = data[cfg.key].indexOf(r);
    const canMove = !(sectionFilters[key] || '').trim();
    const ib = (label, ic, fn, disabled) => h('button', { type: 'button', class: 'btn icon', title: label, 'aria-label': `${label} ${getPath(r, cfg.namePath) || ''}`, disabled, onclick: fn }, icon(ic));
    const tb = (label, fn, danger) => h('button', { type: 'button', class: `btn act ${danger ? 'danger' : ''}`, onclick: fn }, label);
    const move = (dir) => { const j = i + dir; if (j < 0 || j >= data[cfg.key].length) return; [data[cfg.key][i], data[cfg.key][j]] = [data[cfg.key][j], data[cfg.key][i]]; touch(); };
    const dup = () => { const copy = clone(r); copy.id = newId(); setPath(copy, cfg.namePath, `${getPath(copy, cfg.namePath) || cfg.singular} (copy)`); data[cfg.key].splice(i + 1, 0, copy); touch(); openSectionDrawer(key, copy); };
    const del = () => {
      const idx = data[cfg.key].findIndex((x) => x.id === r.id);
      if (idx < 0) return;
      data[cfg.key].splice(idx, 1);
      touch();
      const oldImage = r.badgeImage;
      const cleanup = cfg.key === 'crafting' && oldImage && !data.crafting.some((c) => c.badgeImage === oldImage);
      if (cleanup && window.admin.deleteBadge) window.admin.deleteBadge({ url: oldImage }).catch(() => {});
      toast(`Deleted "${getPath(r, cfg.namePath) || cfg.singular}"`, cleanup ? {} : {
        action: { label: 'Undo', fn: () => { data[cfg.key].splice(Math.min(idx, data[cfg.key].length), 0, r); touch(); } },
      });
    };
    return h('tr', { ondblclick: () => openSectionDrawer(key, r) },
      ...cfg.columns.map(([, fn]) => h('td', {}, fn(r, i))),
      h('td', { class: 'acts' },
        ib(canMove ? 'Move up' : 'Clear search to reorder', 'up', () => move(-1), !canMove || i === 0),
        ib(canMove ? 'Move down' : 'Clear search to reorder', 'down', () => move(1), !canMove || i === data[cfg.key].length - 1),
        ib('Duplicate', 'copy', dup), tb('Edit', () => openSectionDrawer(key, r)), tb('Delete', del, true)));
  }));
}
function renderSection(key) {
  const cfg = SECTIONS[key], body = $(cfg.body);
  if (!body) return;
  sectionFilters[key] = sectionFilters[key] || '';
  const search = h('input', { class: 'field', type: 'search', value: sectionFilters[key], placeholder: `Search ${cfg.title.toLowerCase()}`, 'aria-label': `Search ${cfg.title}` });
  search.addEventListener('input', () => { sectionFilters[key] = search.value; renderSectionTable(key); });
  const clear = h('button', { type: 'button', class: 'clear', 'data-action': 'clear', hidden: true }, icon('x'), 'Clear');
  clear.addEventListener('click', () => { sectionFilters[key] = ''; search.value = ''; renderSectionTable(key); });
  const translateBtn = h('button', { type: 'button', class: 'btn', 'data-action': 'translate', onclick: () => autoTranslate(key) }, icon('download'), 'Auto-translate missing');
  const rowsId = `${key}-rows`;
  body.replaceChildren(
    h('div', { class: 'view-head' },
      h('div', {}, h('h2', {}, `${cfg.title} `, h('span', { class: 'sub' }, `(${data[cfg.key].length})`))),
      h('div', { class: 'head-tools' }, translateBtn, h('button', { type: 'button', class: 'btn primary', onclick: () => openSectionDrawer(key, null) }, icon('plus'), `Add ${cfg.singular}`))),
    h('div', { class: 'filters' }, h('label', { class: 'fsel' }, h('span', { class: 'flabel' }, 'Search'), search), clear),
    h('div', { class: 'panel' },
      h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {},
        ...[...cfg.columns.map(([label]) => label), 'Actions'].map((label) => h('th', {}, label)))),
        h('tbody', { id: rowsId }))),
      h('div', { class: 'empty', hidden: true }, h('p', {}), h('div', { class: 'row-actions' }, h('button', { type: 'button', class: 'btn primary' })))));
  renderSectionTable(key);
}
const MISSION_I18N_CFG = {
  key: 'missions',
  translatable: (r) => [
    { ownerPath: '', field: 'name', label: 'Mission', text: r.name },
    { ownerPath: '', field: 'map', label: 'Map', text: r.map },
    { ownerPath: '', field: 'area', label: 'Area', text: r.area },
    { ownerPath: '', field: 'location', label: 'Location', text: r.location },
  ],
};

async function autoTranslate(key) {
  const cfg = key === 'missions' ? MISSION_I18N_CFG : SECTIONS[key];
  const btn = key === 'missions' ? $('#translate-missions-btn') : $(`${cfg.body} [data-action="translate"]`);
  if (!btn) return;
  btn.disabled = true; btn.classList.add('busy');
  const targets = [];
  for (const rec of data[cfg.key]) for (const item of cfg.translatable(rec)) {
    if (!item.text) continue;
    for (const [lang] of LANGS) if (!getI18n(rec, item, lang)) targets.push({ rec, item, lang, text: String(item.text) });
  }
  let done = 0, failed = 0;
  for (const [lang] of LANGS) {
    const group = targets.filter((t) => t.lang === lang);
    if (!group.length) continue;
    const unique = [...new Set(group.map((t) => t.text))];
    const res = await window.admin.translate(unique, lang);
    if (!res || !res.ok) { failed++; continue; }
    const map = new Map(unique.map((text, i) => [text, res.texts[i] || text]));
    group.forEach((t) => setI18n(t.rec, t.item, lang, map.get(t.text)));
    done += group.length;
  }
  if (done) touch();
  btn.disabled = false; btn.classList.remove('busy');
  toast(failed ? `Translated ${done} fields, ${failed} languages failed.` : `Translated ${done} missing fields.`,
    failed ? { kind: 'error' } : {});
}
$('#translate-missions-btn').addEventListener('click', () => autoTranslate('missions'));

/* ---------- Dashboard ---------- */
function fmtAdminCountdown(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
function adminWindowEndAt(startAt, endTime, offsetMin) {
  const p = adminClockParts(endTime);
  if (!p) return Infinity;
  const local = new Date(startAt + offsetMin * 60000);
  const y = local.getUTCFullYear(), mo = local.getUTCMonth(), d = local.getUTCDate();
  if (p.h === 24) return Date.UTC(y, mo, d, 24, 0) - offsetMin * 60000;
  const startMin = local.getUTCHours() * 60 + local.getUTCMinutes();
  const endMin = p.h * 60 + p.m;
  return Date.UTC(y, mo, d + (endMin <= startMin ? 1 : 0), p.h, p.m) - offsetMin * 60000;
}
function nextScheduleAdmin(schedule, offsetMin, now = Date.now()) {
  let best = Infinity;
  for (const e of normalizeSchedule(schedule)) {
    for (let d = -1; d < 8; d++) {
      const local = new Date(now + d * 86400000 + offsetMin * 60000), idx = local.getUTCDay();
      if (!e.days.some((x) => x === '*' || x === idx)) continue;
      for (const tm of e.times) {
        const p = adminClockParts(tm); if (!p) continue;
        const at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + p.nextDay, p.h, p.m) - offsetMin * 60000;
        if (at > now && at < best) best = at;
      }
    }
  }
  return best;
}
function activeWindowAdmin(schedule, offsetMin, now = Date.now()) {
  let best = null;
  for (const e of normalizeSchedule(schedule)) {
    if (!e.endTime) continue;
    for (let d = -1; d < 8; d++) {
      const local = new Date(now + d * 86400000 + offsetMin * 60000), idx = local.getUTCDay();
      if (!e.days.some((x) => x === '*' || x === idx)) continue;
      for (const tm of e.times) {
        const p = adminClockParts(tm); if (!p) continue;
        const at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + p.nextDay, p.h, p.m) - offsetMin * 60000;
        const endAt = adminWindowEndAt(at, e.endTime, offsetMin);
        if (now >= at && now < endAt && (!best || at > best.start)) best = { start: at, end: endAt };
      }
    }
  }
  return best;
}
let forumStats = null;
let forumStatsAt = 0;
let forumStatsBusy = false;
let dashWindowStats = { live: 0, total: 0 };

function countLimitedWindows(schedule) {
  return normalizeSchedule(schedule).filter((e) => e.endTime).length;
}

async function loadForumStats(force = false) {
  if (!window.admin.forumStats) return;
  if (!force && forumStats && Date.now() - forumStatsAt < 60000) { paintDashboardPublic(); return; }
  if (forumStatsBusy) return;
  forumStatsBusy = true;
  try { forumStats = await window.admin.forumStats(); }
  catch (err) { forumStats = { ok: false, error: err && err.message ? err.message : 'Could not load community results.' }; }
  forumStatsBusy = false;
  forumStatsAt = Date.now();
  paintDashboardPublic();
}

function paintDashboardPublic() {
  const box = $('#dash-public');
  if (!box) return;
  const row = (name, meta, action) => h('div', { class: 'dash-public-row' },
    h('div', {}, h('div', { class: 'name' }, name), h('div', { class: 'meta' }, meta)),
    action);
  const activeList = data.announcements.filter((a) => a.active !== false);
  const active = activeList.length;
  const total = data.announcements.length;
  const latestTitle = activeList[0] && activeList[0].title ? String(activeList[0].title).slice(0, 60) : '';
  const latest = latestTitle ? ` · Latest: ${latestTitle}` : '';
  let community = 'Loading community results…';
  if (forumStats) {
    if (forumStats.ok) {
      const c = forumStats.counts || {};
      const when = forumStats.updatedAt ? ` · Updated ${new Date(forumStats.updatedAt).toLocaleDateString()}` : '';
      community = `${c.rankings || 0} rankings · ${c.hiddenValley || 0} Hidden Valley · ${c.castleSiege || 0} Castle Siege · ${c.sabukClash || 0} Sabuk${when}`;
    } else community = forumStats.error || 'Community results are not available yet.';
  }
  box.replaceChildren(
    row('Announcements', `${active} active · ${total} total${latest}`,
      h('button', { type: 'button', class: 'btn small', onclick: () => showView('announcements') }, 'Manage')),
    row('Guides', 'Built-in articles · all 12 languages',
      h('span', { class: 'pill' }, 'Read-only')),
    row('Community results', community,
      h('button', { type: 'button', class: 'btn small', onclick: () => loadForumStats(true) }, 'Refresh')),
    row('Limited-time windows', `${dashWindowStats.live} live now · ${dashWindowStats.total} configured`,
      h('span', { class: 'pill' }, 'Public app')),
    row('Personal boss schedules', 'Per character on each device · never published',
      h('span', { class: 'pill' }, 'Local only')));
}

function renderDashboard() {
  const now = Date.now(), off = localOffset(), items = [];
  let liveWindows = 0, limitedWindows = 0;

  data.worldBosses.forEach((b) => {
    limitedWindows += countLimitedWindows(b.schedule);
    const detail = [b.map, b.area].filter(Boolean).join(' · ');
    const active = activeWindowAdmin(b.schedule, off, now);
    if (active) {
      liveWindows++;
      items.push({ kind: 'World Boss', label: b.name, detail, at: active.start, live: true, end: active.end });
    } else {
      const at = nextScheduleAdmin(b.schedule, off, now);
      if (isFinite(at)) items.push({ kind: 'World Boss', label: b.name, detail, at });
    }
  });
  data.events.forEach((e) => {
    const schedule = collectEventSchedule(e);
    limitedWindows += countLimitedWindows(schedule);
    const detail = (e.areas || [])[0]?.area || e.area || '';
    const active = activeWindowAdmin(schedule, off, now);
    if (active) {
      liveWindows++;
      items.push({ kind: 'Event', label: e.name, detail, at: active.start, live: true, end: active.end });
    } else {
      const at = nextScheduleAdmin(schedule, off, now);
      if (isFinite(at)) items.push({ kind: 'Event', label: e.name, detail, at });
    }
  });
  dashWindowStats = { live: liveWindows, total: limitedWindows };

  const activeAnnouncements = data.announcements.filter((a) => a.active !== false).length;
  const cards = [
    { label: 'Missions', value: data.missions.length, view: 'missions' },
    { label: 'World Bosses', value: data.worldBosses.length, view: 'worldboss' },
    { label: 'Events', value: data.events.length, view: 'events' },
    { label: 'Crafting recipes', value: data.crafting.length, view: 'crafting' },
    { label: 'Mysteries', value: data.mystery.length, view: 'mystery' },
    { label: 'Announcements', value: data.announcements.length, view: 'announcements', note: `${activeAnnouncements} active` },
    { label: 'Live windows', value: liveWindows, view: 'events', note: `${limitedWindows} configured` },
  ];
  $('#dash-cards').replaceChildren(...cards.map(({ label, value, view, note }) => h('button', { type: 'button', class: 'dash-card', onclick: () => showView(view) },
    h('span', { class: 'num' }, String(value)), h('span', { class: 'lab' }, note ? `${label} · ${note}` : label))),
    h('button', { type: 'button', class: `dash-card ${dirty ? 'dirty' : ''}`, onclick: () => showView('publish') },
      h('span', { class: 'num' }, dirty ? '!' : '✓'), h('span', { class: 'lab' }, dirty ? 'Unpublished changes' : 'All changes published')));
  $('#dash-status').textContent = data.updatedAt
    ? `Last published ${new Date(data.updatedAt).toLocaleString()} · Spawn times ${offsetLabel(data.utcOffset)}`
    : `Not published yet · Spawn times ${offsetLabel(data.utcOffset)}`;

  items.sort((a, b) => a.at - b.at);
  $('#dash-upcoming-sub').textContent = `${liveWindows} live now · ${limitedWindows} limited windows`;
  $('#dash-upcoming').replaceChildren(...(items.length ? items.slice(0, 8).map((i) => h('div', { class: 'dash-row' },
    h('div', {}, h('div', { class: 'name' }, i.label), h('div', { class: 'meta' }, i.kind, i.detail ? ` · ${i.detail}` : '')),
    h('span', { class: 'sched', title: i.live ? `Ends ${new Date(i.end).toLocaleTimeString()}` : '' },
      i.live ? `Live now · Ends ${new Date(i.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : fmtAdminCountdown(i.at - now))))
    : [h('div', { class: 'empty', hidden: false }, h('p', {}, 'No scheduled world bosses or events yet.'))]));

  paintDashboardPublic();
  loadForumStats();
}

/* ---------- Keyboard ---------- */
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.drawer.hidden) { closeDrawer(); return; }
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  if (e.key === '/' && !typing && els.drawer.hidden) { e.preventDefault(); showView('missions'); els.search.focus(); }
  if (e.key === 'Escape' && document.activeElement === els.search) { clearFilters(); els.search.blur(); }
});

/* ---------- Start ---------- */
(async function start() {
  const init = await window.admin.init();
  settings = init.settings;
  if (init.draft) { data = normalize(init.draft.data); dirty = !!init.draft.dirty; }
  applyCollapsed();
  setSeg($('#theme-seg'), prefs.theme);
  syncThemeBtn();
  fillSettings();
  renderAll();
  if (!init.draft) {
    if (settings.hasToken) pull(false);
    else toast('Open Settings and add your GitHub token to publish data.');
  }
})();
