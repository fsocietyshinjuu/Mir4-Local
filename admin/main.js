const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { validatePublishData, summarizeChanges } = require('./validate');

const FILE_PATH = 'data/missions.json';
const BADGE_DIR = 'data/assets/badges';

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 900,
    title: 'Mir4Local Admin',
    icon: path.join(__dirname, 'renderer', 'assets', 'icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

/* ---------- Local files (draft + settings) ---------- */
const draftFile = () => path.join(app.getPath('userData'), 'missions-draft.json');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const backupsFile = () => path.join(app.getPath('userData'), 'published-backups.json');

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function getSettings() {
  const s = readJson(settingsFile(), {});
  let token = '';
  if (s.token && safeStorage.isEncryptionAvailable()) {
    try { token = safeStorage.decryptString(Buffer.from(s.token, 'base64')); } catch {}
  }
  return {
    owner: s.owner || 'fsocietyshinjuu',
    repo: s.repo || 'Mir4-Local',
    branch: s.branch || 'main',
    token,
  };
}

const publicSettings = (s) => ({ owner: s.owner, repo: s.repo, branch: s.branch, hasToken: !!s.token });

ipcMain.handle('admin:init', () => ({
  draft: readJson(draftFile(), null),
  settings: publicSettings(getSettings()),
}));

ipcMain.handle('draft:save', (_e, draft) => {
  fs.writeFileSync(draftFile(), JSON.stringify(draft));
  return true;
});

ipcMain.handle('settings:save', (_e, next) => {
  const current = readJson(settingsFile(), {});
  const out = {
    owner: String(next.owner || '').trim(),
    repo: String(next.repo || '').trim(),
    branch: String(next.branch || '').trim() || 'main',
    token: current.token || '',
  };
  const newToken = String(next.token || '').trim();
  if (newToken) {
    if (!safeStorage.isEncryptionAvailable()) {
      return { ok: false, error: "This computer can't encrypt the token, so it was not saved." };
    }
    out.token = safeStorage.encryptString(newToken).toString('base64');
  }
  fs.writeFileSync(settingsFile(), JSON.stringify(out));
  return { ok: true, settings: publicSettings(getSettings()) };
});

/* ---------- GitHub ---------- */
const apiContents = (s, filePath) => `https://api.github.com/repos/${s.owner}/${s.repo}/contents/${filePath}`;
const ghUrl = (s) => apiContents(s, FILE_PATH);
const ghHeaders = (s) => ({
  Authorization: `Bearer ${s.token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'Mir4Local-Admin',
});

async function ghError(res) {
  let msg = '';
  try { msg = (await res.json()).message || ''; } catch {}
  if (res.status === 401) return 'GitHub rejected the token. Check it in Settings (it may have expired).';
  if (res.status === 403 || res.status === 404) {
    return `GitHub said "${msg || res.status}". Check the owner, repo and branch in Settings, and that the token has Contents read and write access to this repo.`;
  }
  if (res.status === 409 || res.status === 422) return `GitHub said "${msg}". Pull the latest data, then publish again.`;
  return `GitHub error ${res.status}${msg ? `: ${msg}` : ''}`;
}

async function ghGetFile(s, filePath) {
  const res = await fetch(`${apiContents(s, filePath)}?ref=${encodeURIComponent(s.branch)}`, {
    headers: ghHeaders(s),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) {
    // 404 can mean "file not created yet" or "wrong repo/no access". Check the repo itself.
    const repoRes = await fetch(`https://api.github.com/repos/${s.owner}/${s.repo}`, { headers: ghHeaders(s) });
    if (!repoRes.ok) throw new Error(await ghError(res));
    return null;
  }
  if (!res.ok) throw new Error(await ghError(res));
  return await res.json();
}

async function ghPut(s, filePath, content, message, sha) {
  const body = { message, content: Buffer.from(content).toString('base64'), branch: s.branch };
  if (sha) body.sha = sha;
  const res = await fetch(apiContents(s, filePath), {
    method: 'PUT',
    headers: { ...ghHeaders(s), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(await ghError(res));
}

async function ghGet(s) {
  const j = await ghGetFile(s, FILE_PATH);
  if (!j) return null;
  return { sha: j.sha, data: JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')) };
}

ipcMain.handle('github:pull', async () => {
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  try {
    const existing = await ghGet(s);
    return { ok: true, data: existing ? existing.data : null };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

function addBackup(previous) {
  if (!previous || typeof previous !== 'object') return;
  const backups = readJson(backupsFile(), []);
  const entry = {
    updatedAt: previous.updatedAt || new Date().toISOString(),
    savedAt: new Date().toISOString(),
    data: previous,
  };
  backups.unshift(entry);
  fs.writeFileSync(backupsFile(), JSON.stringify(backups.slice(0, 10)));
}

async function writePublished(s, data, message) {
  const existing = await ghGet(s);
  const updatedAt = new Date().toISOString();
  const out = { ...data, updatedAt };
  await ghPut(s, FILE_PATH, JSON.stringify(out, null, 2) + '\n', message, existing && existing.sha);
  return { updatedAt, previous: existing ? existing.data : null };
}

ipcMain.handle('github:preview', async (_e, data) => {
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  try {
    const existing = await ghGet(s);
    const empty = { missions: [], worldBosses: [], events: [], crafting: [], mystery: [], announcements: [] };
    const changes = summarizeChanges(existing ? existing.data : empty, data);
    return {
      ok: true,
      ...changes,
      publishedAt: existing && existing.data ? existing.data.updatedAt || '' : '',
      issues: validatePublishData(data),
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('github:publish', async (_e, data) => {
  const issues = validatePublishData(data);
  if (issues.length) return { ok: false, error: `Fix before publishing:\n• ${issues.slice(0, 8).join('\n• ')}${issues.length > 8 ? `\n• …and ${issues.length - 8} more` : ''}` };
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  try {
    const stamp = new Date().toISOString();
    const result = await writePublished(s, data, `Update missions (${stamp})`);
    addBackup(result.previous);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('github:backups', async () => {
  const backups = readJson(backupsFile(), []);
  return {
    ok: true,
    backups: backups.map((b, i) => ({
      index: i,
      updatedAt: b.updatedAt,
      savedAt: b.savedAt,
      counts: Object.fromEntries(['missions', 'worldBosses', 'events', 'crafting', 'mystery', 'announcements']
        .map((k) => [k, Array.isArray(b.data && b.data[k]) ? b.data[k].length : 0])),
    })),
  };
});

ipcMain.handle('github:rollback', async (_e, index) => {
  const backups = readJson(backupsFile(), []);
  const item = backups[Number(index)];
  if (!item || !item.data) return { ok: false, error: 'That backup no longer exists.' };
  const issues = validatePublishData(item.data);
  if (issues.length) return { ok: false, error: `This backup is invalid: ${issues[0]}` };
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  try {
    const result = await writePublished(s, item.data, `Rollback missions to ${item.updatedAt}`);
    addBackup(result.previous);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

/* ---------- Published community results (read-only dashboard stats) ---------- */
const FORUM_FILE = 'data/forum.json';
const forumCounts = (d) => {
  const cards = (group) => (Array.isArray(group) ? group : []).flat().filter((x) => x && x !== '- -').length;
  const sabuk = d && d.sabukClash;
  return {
    rankings: Array.isArray(d && d.rankings) ? d.rankings.length : 0,
    hiddenValley: Array.isArray(d && d.hiddenValley) ? d.hiddenValley.length : 0,
    castleSiege: Array.isArray(d && d.castleSiege) ? d.castleSiege.reduce((n, g) => n + cards(g), 0) : 0,
    sabukClash: sabuk && Array.isArray(sabuk.gateways) ? sabuk.gateways.reduce((n, g) => n + cards(g), 0) : 0,
  };
};

ipcMain.handle('admin:forumStats', async () => {
  const s = getSettings();
  try {
    if (s.token) {
      const j = await ghGetFile(s, FORUM_FILE);
      if (j) {
        const data = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8'));
        return { ok: true, counts: forumCounts(data), updatedAt: data.updatedAt || '' };
      }
    }
  } catch {}
  try {
    const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', FORUM_FILE), 'utf8'));
    return { ok: true, counts: forumCounts(data), updatedAt: data.updatedAt || '' };
  } catch (err) {
    return { ok: false, error: 'Community results have not been published yet.' };
  }
});

/* ---------- Badge images uploaded by the admin ---------- */
const assetPrefix = (s) => `https://raw.githubusercontent.com/${s.owner}/${s.repo}/${s.branch}/${BADGE_DIR}/`;

function assetPathFromUrl(s, url) {
  const prefix = assetPrefix(s);
  const value = String(url || '');
  if (!value.startsWith(prefix)) return '';
  const name = value.slice(prefix.length);
  return /^[A-Za-z0-9_-]+\.(?:webp|png|jpg|jpeg)$/i.test(name) ? `${BADGE_DIR}/${name}` : '';
}

async function deleteAsset(s, url) {
  const filePath = assetPathFromUrl(s, url);
  if (!filePath) return;
  try {
    const j = await ghGetFile(s, filePath);
    if (!j) return;
    const res = await fetch(apiContents(s, filePath), {
      method: 'DELETE',
      headers: { ...ghHeaders(s), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Remove replaced badge image', sha: j.sha, branch: s.branch }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(await ghError(res));
  } catch {}
}

ipcMain.handle('asset:uploadBadge', async (_e, payload) => {
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(String(payload && payload.dataUrl || ''));
  if (!match) return { ok: false, error: 'Please choose a PNG, JPEG or WebP image.' };
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) return { ok: false, error: 'The image must be smaller than 12 MB.' };
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const safeId = String(payload.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60) || `badge-${Date.now().toString(36)}`;
  const filePath = `${BADGE_DIR}/${safeId}.${ext}`;
  try {
    const existing = await ghGetFile(s, filePath);
    await ghPut(s, filePath, bytes, `Upload badge image ${safeId}`, existing && existing.sha);
    const url = `${assetPrefix(s)}${safeId}.${ext}`;
    const oldUrl = payload.replaceUrl;
    if (oldUrl && oldUrl !== url) await deleteAsset(s, oldUrl);
    return { ok: true, url };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('asset:deleteBadge', async (_e, payload) => {
  const s = getSettings();
  if (!s.token) return { ok: false, error: 'Add your GitHub token in Settings first.' };
  await deleteAsset(s, payload && payload.url);
  return { ok: true };
});

/* ---------- Text translation for published content ---------- */
const TRANSLATE_LANGS = ['ko', 'ja', 'zh-CN', 'zh-TW', 'th', 'id', 'vi', 'de', 'es', 'pt', 'ru'];

async function translateBatch(texts, lang) {
  const out = [];
  for (let i = 0; i < texts.length; i += 20) {
    const chunk = texts.slice(i, i + 20);
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(chunk.join('\n'))}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`Translation service replied ${res.status}`);
    const json = await res.json();
    const lines = (json?.[0] || []).map((seg) => seg[0]).join('').split('\n');
    if (lines.length !== chunk.length) throw new Error('Translation returned a different number of lines');
    out.push(...lines.map((s) => s.trim()));
  }
  return out;
}

ipcMain.handle('translate:text', async (_e, payload) => {
  const texts = Array.isArray(payload?.texts) ? payload.texts.map((s) => String(s || '')) : [];
  const lang = String(payload?.lang || '');
  if (!texts.length) return { ok: true, texts: [] };
  if (!TRANSLATE_LANGS.includes(lang)) return { ok: false, error: `Unsupported language: ${lang}` };
  try { return { ok: true, texts: await translateBatch(texts, lang) }; }
  catch (err) { return { ok: false, error: err.message }; }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
