/* Shared checks for data before it is published. Kept separate so it can be tested without Electron. */

const TIME = /^([01]?\d|2[0-4]):([0-5]\d)$/;
const DAY_CODES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LIST_KEYS = ['missions', 'worldBosses', 'events', 'crafting', 'mystery', 'announcements'];

function isTime(v) {
  const m = TIME.exec(String(v || '').trim());
  if (!m) return false;
  return !(Number(m[1]) === 24 && Number(m[2]) !== 0);
}

function isWebUrl(v) {
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(String(v || '').trim());
}

function isImageUrl(v) {
  const s = String(v || '').trim();
  return !s || isWebUrl(s) || /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(s);
}

function checkTimes(times, label, issues) {
  if (!Array.isArray(times)) { issues.push(`${label}: times must be a list`); return; }
  for (const tm of times) if (!isTime(tm)) issues.push(`${label}: invalid time "${tm}"`);
}

function checkDays(days, label, issues) {
  if (!Array.isArray(days)) { issues.push(`${label}: days must be a list`); return; }
  for (const d of days) {
    if (d === '*' || d === 'Daily' || DAY_CODES.some((name) => name.toLowerCase() === String(d).toLowerCase())) continue;
    const n = typeof d === 'number' ? d : Number(d);
    if (!Number.isInteger(n) || n < 0 || n > 6) issues.push(`${label}: invalid day "${d}"`);
  }
}

function checkSchedule(schedule, label, issues) {
  if (!Array.isArray(schedule)) { issues.push(`${label}: schedule must be a list`); return; }
  schedule.forEach((entry, i) => {
    const where = `${label} row ${i + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { issues.push(`${where}: not a schedule entry`); return; }
    checkDays(entry.days, where, issues);
    checkTimes(entry.times, where, issues);
    const endTime = entry.endTime ?? entry.end;
    if (endTime != null && String(endTime).trim() !== '' && !isTime(endTime)) {
      issues.push(`${where}: invalid end time "${endTime}"`);
    }
    if (!entry.days || !entry.days.length) issues.push(`${where}: no days`);
    if (!entry.times || !entry.times.length) issues.push(`${where}: no times`);
  });
}

function checkIds(records, key, issues) {
  const seen = new Set();
  records.forEach((rec, i) => {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) { issues.push(`${key} #${i + 1}: not an object`); return; }
    if (!rec.id) issues.push(`${key} #${i + 1}: missing id`);
    else if (seen.has(rec.id)) issues.push(`${key}: duplicate id "${rec.id}"`);
    else seen.add(rec.id);
  });
}

function validatePublishData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['Published data must be an object'];
  const issues = [];
  for (const key of LIST_KEYS) if (!Array.isArray(data[key])) issues.push(`${key} must be a list`);
  if (issues.length) return issues;

  if (!Number.isFinite(data.utcOffset) || data.utcOffset < -840 || data.utcOffset > 840) {
    issues.push('Spawn time zone (utcOffset) is missing or out of range');
  }

  checkIds(data.missions, 'missions', issues);
  data.missions.forEach((m, i) => {
    const where = `mission #${i + 1}`;
    if (!String(m.name || '').trim()) issues.push(`${where}: name is required`);
    if (!['Daily', 'Weekly', 'Monthly'].includes(m.cycle)) issues.push(`${where}: invalid cycle`);
    if (!['Spawn', 'Summon'].includes(m.type)) issues.push(`${where}: invalid type`);
    if (!['scheduled', 'random', 'respawn', undefined].includes(m.spawnMode)) issues.push(`${where}: invalid spawn mode`);
    if (m.spawnMode === 'scheduled' || !m.spawnMode) checkTimes(m.spawnTimes, where, issues);
    if (m.respawnMinutes != null && (!Number.isFinite(m.respawnMinutes) || m.respawnMinutes < 0)) {
      issues.push(`${where}: invalid respawn time`);
    }
  });

  data.worldBosses.forEach((b, i) => {
    const where = `world boss #${i + 1}`;
    if (!String(b.name || '').trim()) issues.push(`${where}: name is required`);
    checkSchedule(b.schedule, where, issues);
  });

  data.events.forEach((e, i) => {
    const where = `event #${i + 1}`;
    if (!String(e.name || '').trim()) issues.push(`${where}: name is required`);
    checkSchedule(e.schedule, where, issues);
    (e.areas || []).forEach((a, j) => {
      if (!a || typeof a !== 'object') { issues.push(`${where} area ${j + 1}: not an object`); return; }
      checkSchedule(a.schedule, `${where} area ${j + 1}`, issues);
    });
  });

  data.crafting.forEach((c, i) => {
    const where = `crafting #${i + 1}`;
    if (!String(c.boss || '').trim()) issues.push(`${where}: boss is required`);
    if (!isImageUrl(c.badgeImage)) issues.push(`${where}: badge image must be an uploaded image URL`);
  });

  data.mystery.forEach((m, i) => {
    const where = `mystery #${i + 1}`;
    if (!String(m.name || '').trim()) issues.push(`${where}: name is required`);
    if (m.tutorial && !isWebUrl(m.tutorial)) issues.push(`${where}: tutorial link must be http(s)`);
    if (m.scrolls != null && !Array.isArray(m.scrolls)) issues.push(`${where}: scrolls must be a list`);
  });

  data.announcements.forEach((a, i) => {
    const where = `announcement #${i + 1}`;
    if (!a || typeof a !== 'object' || Array.isArray(a)) { issues.push(`${where}: not an object`); return; }
    if (!String(a.title || '').trim()) issues.push(`${where}: title is required`);
    if (!String(a.body || '').trim()) issues.push(`${where}: message is required`);
    if (a.active != null && typeof a.active !== 'boolean') issues.push(`${where}: active must be true or false`);
  });

  return issues;
}

function summarizeChanges(before, after) {
  const keys = LIST_KEYS;
  const summary = [];
  let same = true;
  for (const key of keys) {
    const a = Array.isArray(before && before[key]) ? before[key] : [];
    const b = Array.isArray(after && after[key]) ? after[key] : [];
    const map = (list) => new Map(list.map((r) => [String(r && r.id ? r.id : JSON.stringify(r)), JSON.stringify(r || {})]));
    const oldMap = map(a), newMap = map(b);
    let added = 0, removed = 0, changed = 0;
    for (const [id, value] of newMap) {
      if (!oldMap.has(id)) added++;
      else if (oldMap.get(id) !== value) changed++;
    }
    for (const id of oldMap.keys()) if (!newMap.has(id)) removed++;
    if (added || removed || changed) same = false;
    summary.push({ key, before: a.length, after: b.length, added, removed, changed });
  }
  if (before && after && before.utcOffset !== after.utcOffset) same = false;
  return { same, summary };
}

module.exports = { validatePublishData, summarizeChanges, isTime };
