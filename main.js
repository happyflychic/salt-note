const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { normalizeTasks, legacyBodyToTasks } = require('./todo');
const { sanitizeAppearance } = require('./paper');

let mainWindow;
let state;
const noteWindows = new Map();
const palette = new Set(['cream', 'peach', 'sage', 'blue']);

function statePath() { return path.join(app.getPath('userData'), 'notes.json'); }

function loadState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath(), 'utf8'));
    if (Array.isArray(parsed.notes)) {
      return { notes: parsed.notes.filter(n => n && typeof n.id === 'string').map(n => ({
        id: n.id, title: String(n.title || ''), body: String(n.body || ''),
        tasks: Array.isArray(n.tasks) ? normalizeTasks(n.tasks, true) : legacyBodyToTasks(n.body),
        color: palette.has(n.color) ? n.color : 'cream',
        appearance: sanitizeAppearance(n.appearance),
        detached: Boolean(n.detached) && !n.archived, pinned: Boolean(n.pinned), archived: Boolean(n.archived),
        crumpleClicks: n.archived ? 3 : Math.max(0, Math.min(2, Number(n.crumpleClicks) || 0)),
        createdAt: n.createdAt || Date.now(), bounds: n.bounds || null
      })) };
    }
  } catch (_) { /* First launch or damaged data: start with an empty drawer. */ }
  return { notes: [] };
}

function persist() {
  const file = statePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(temp, file);
  broadcast();
}

function broadcast() {
  for (const win of [mainWindow, ...noteWindows.values()]) {
    if (win && !win.isDestroyed()) win.webContents.send('state:changed', state);
  }
}

function findNote(id) { return state.notes.find(note => note.id === id); }

function makeMainWindow() {
  mainWindow = new BrowserWindow({
    width: 920, height: 650, minWidth: 880, minHeight: 600,
    backgroundColor: '#f6f3ed', title: '盐系便签',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile('index.html');
  mainWindow.on('closed', () => { mainWindow = null; });
}

function safeBounds(bounds) {
  if (!bounds || !Number.isFinite(bounds.x) || !Number.isFinite(bounds.y)) return undefined;
  const display = screen.getDisplayMatching({ x: bounds.x, y: bounds.y, width: 320, height: 390 });
  const area = display.workArea;
  return {
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - 320)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - 390))
  };
}

function makeNoteWindow(note) {
  const existing = noteWindows.get(note.id);
  if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return; }
  const offset = noteWindows.size * 28;
  const position = safeBounds(note.bounds);
  const options = {
    width: 320, height: 390, minWidth: 260, minHeight: 310,
    x: position?.x, y: position?.y,
    frame: false, transparent: true, hasShadow: false,
    resizable: true, alwaysOnTop: note.pinned,
    title: note.title || '一张便签',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  };
  if (!position && mainWindow) {
    const b = mainWindow.getBounds();
    options.x = b.x + Math.min(130 + offset, Math.max(0, b.width - 350));
    options.y = b.y + 80 + offset;
  }
  const win = new BrowserWindow(options);
  noteWindows.set(note.id, win);
  win.loadFile('note.html', { query: { id: note.id } });
  const rememberBounds = () => {
    if (!findNote(note.id) || win.isDestroyed()) return;
    note.bounds = win.getBounds();
    persist();
  };
  win.on('moved', rememberBounds);
  win.on('resized', rememberBounds);
  win.on('closed', () => {
    noteWindows.delete(note.id);
    const current = findNote(note.id);
    if (current && current.detached) { current.detached = false; persist(); }
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
app.on('second-instance', () => {
  if (!app.isReady()) return;
  if (!mainWindow) makeMainWindow();
  else { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.show(); mainWindow.focus(); }
});

app.whenReady().then(() => {
  state = loadState();
  makeMainWindow();
  for (const note of state.notes.filter(n => n.detached && !n.archived)) makeNoteWindow(note);

  ipcMain.handle('state:get', () => state);
  ipcMain.handle('note:create', (_event, data) => {
    const title = String(data?.title || '').trim().slice(0, 80);
    const tasks = normalizeTasks(data?.tasks);
    if (!tasks.length) return { error: '先写下一件待办，再撕下便签。' };
    const note = {
      id: crypto.randomUUID(), title: title || tasks[0].text.trim().slice(0, 80) || '今天的小事', body: '', tasks,
      color: palette.has(data?.color) ? data.color : 'cream', appearance: sanitizeAppearance(data?.appearance),
      detached: true, pinned: false, archived: false, crumpleClicks: 0, createdAt: Date.now(), bounds: null
    };
    state.notes.unshift(note);
    persist();
    makeNoteWindow(note);
    return { note };
  });
  ipcMain.handle('note:update', (_event, id, changes) => {
    const note = findNote(id);
    if (!note || note.archived) return null;
    if (typeof changes?.title === 'string') note.title = changes.title.slice(0, 80);
    if (Array.isArray(changes?.tasks)) {
      note.tasks = normalizeTasks(changes.tasks, true);
      const items = note.tasks.filter(task => task.text.trim());
      if (!items.length || items.some(task => !task.done)) note.crumpleClicks = 0;
    }
    if (palette.has(changes?.color)) note.color = changes.color;
    if (changes?.appearance) note.appearance = sanitizeAppearance(changes.appearance);
    if (typeof changes?.pinned === 'boolean') {
      note.pinned = changes.pinned;
      const win = noteWindows.get(id);
      if (win && !win.isDestroyed()) win.setAlwaysOnTop(note.pinned);
    }
    persist();
    return note;
  });
  ipcMain.handle('note:detach', (_event, id) => {
    const note = findNote(id);
    if (!note || note.archived) return null;
    note.detached = true;
    persist();
    makeNoteWindow(note);
    return note;
  });
  ipcMain.handle('note:close', (_event, id) => {
    const win = noteWindows.get(id);
    if (win && !win.isDestroyed()) win.close();
    return true;
  });
  ipcMain.handle('note:crumple', (_event, id) => {
    const note = findNote(id);
    if (!note || note.archived) return null;
    const items = note.tasks.filter(task => task.text.trim());
    if (!items.length || items.some(task => !task.done)) return { clicks: note.crumpleClicks, archived: false, error: '先完成所有待办。' };
    note.crumpleClicks = Math.min(3, note.crumpleClicks + 1);
    if (note.crumpleClicks === 3) {
      note.archived = true;
      note.detached = false;
    }
    persist();
    if (note.archived) {
      const win = noteWindows.get(id);
      if (win && !win.isDestroyed()) win.close();
    }
    return { clicks: note.crumpleClicks, archived: note.archived };
  });
  ipcMain.handle('note:flatten', (_event, id) => {
    const note = findNote(id);
    if (!note || note.archived) return false;
    note.crumpleClicks = 0;
    persist();
    return true;
  });
  ipcMain.handle('note:restore', (_event, id) => {
    const note = findNote(id);
    if (!note || !note.archived) return false;
    note.archived = false;
    note.crumpleClicks = 0;
    persist();
    return true;
  });
  ipcMain.handle('note:remove', (_event, id) => {
    if (!findNote(id)?.archived) return false;
    const before = state.notes.length;
    state.notes = state.notes.filter(n => n.id !== id);
    const win = noteWindows.get(id);
    if (win && !win.isDestroyed()) win.close();
    if (state.notes.length !== before) persist();
    return true;
  });
});

app.on('activate', () => { if (!mainWindow) makeMainWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
