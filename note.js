const api = window.saltNote;
const { progress } = window.SaltTodo;
const { applyAppearance } = window.SaltPaper;
const id = new URLSearchParams(location.search).get('id');
const titleInput = document.querySelector('#titleInput');
const taskList = document.querySelector('#noteTasks');
const shell = document.querySelector('#noteShell');
const pinButton = document.querySelector('#pinButton');
const flattenButton = document.querySelector('#flattenButton');
const savedLabel = document.querySelector('#savedLabel');
let current;
let localTasks = [];
let saveQueue = Promise.resolve();
let revision = 0;
let pendingUpdates = 0;
let throwingAway = false;
let clickingPaper = false;
let holdTimer;
let holdToken = 0;
let holdPointerId = null;
let holdOrigin = null;
let holdStarted = false;
let suppressClickUntil = 0;

function queueUpdate(changes) {
  const sent = ++revision;
  pendingUpdates++;
  savedLabel.textContent = '保存中…';
  saveQueue = saveQueue.catch(() => {}).then(() => api.update(id, changes)).then(() => {
    pendingUpdates--;
    if (sent === revision) savedLabel.textContent = '已保存 · ♡';
  }, () => {
    pendingUpdates--;
    if (sent === revision) savedLabel.textContent = '保存失败，请重试';
  });
  return saveQueue;
}

function saveTasks() {
  return queueUpdate({ tasks: localTasks.map(task => ({ ...task })) });
}

function renderTasks() {
  const existingIds = Array.from(taskList.children, row => row.dataset.taskId);
  const nextIds = localTasks.map(task => task.id);
  if (existingIds.join('|') !== nextIds.join('|')) {
    taskList.replaceChildren();
    for (const task of localTasks) {
      const row = document.createElement('div'); row.className = 'note-task-row'; row.dataset.taskId = task.id;
      const check = document.createElement('input'); check.type = 'checkbox'; check.setAttribute('aria-label', '完成待办');
      check.addEventListener('change', () => {
        const item = localTasks.find(entry => entry.id === task.id);
        if (!item) return;
        item.done = check.checked;
        row.classList.toggle('done', item.done);
        updateProgress(); saveTasks();
      });
      const input = document.createElement('input'); input.type = 'text'; input.maxLength = 500; input.placeholder = '写下一件待办…'; input.setAttribute('aria-label', '待办内容');
      input.addEventListener('input', () => {
        const item = localTasks.find(entry => entry.id === task.id);
        if (!item) return;
        item.text = input.value;
        updateProgress(); saveTasks();
      });
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addTask(); } });
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-note-task'; remove.textContent = '×'; remove.title = '删除这项';
      remove.addEventListener('click', () => { localTasks = localTasks.filter(item => item.id !== task.id); renderTasks(); saveTasks(); });
      row.append(check, input, remove); taskList.append(row);
    }
  }
  for (const row of taskList.children) {
    const task = localTasks.find(item => item.id === row.dataset.taskId);
    if (!task) continue;
    row.classList.toggle('done', task.done);
    const [check, input] = row.querySelectorAll('input');
    check.checked = task.done;
    if (document.activeElement !== input) input.value = task.text;
  }
  updateProgress();
}

function updateProgress() {
  const count = progress(localTasks);
  const complete = count.total > 0 && count.done === count.total;
  document.querySelector('#progressLabel').textContent = `${count.done} / ${count.total} 已完成`;
  const clicks = current?.crumpleClicks || 0;
  document.querySelector('#progressHint').textContent = complete ? `点击或长按纸面揉皱 ${clicks}/3` : '慢慢来，一件件完成';
  flattenButton.hidden = !(clicks > 0 && clicks < 3);
  shell.classList.toggle('ready-to-trash', complete);
  document.querySelector('#trashIndicator').classList.toggle('show', complete);
}

async function crumpleNote() {
  const count = progress(localTasks);
  if (clickingPaper || !count.total || count.done !== count.total) return null;
  clickingPaper = true;
  await saveQueue;
  if ((current?.crumpleClicks || 0) >= 2) {
    throwingAway = true;
    shell.classList.add('crumpling');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 650));
  } else {
    shell.classList.add('wrinkle-bump');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 150));
  }
  const result = await api.crumple(id);
  if (!result?.archived) {
    throwingAway = false;
    shell.classList.remove('crumpling', 'wrinkle-bump');
  }
  clickingPaper = false;
  return result;
}

function stopLongPress() {
  holdToken++;
  clearTimeout(holdTimer);
  holdTimer = null;
  if (holdStarted) suppressClickUntil = performance.now() + 200;
  holdStarted = false;
  holdPointerId = null;
  holdOrigin = null;
}

shell.addEventListener('pointerdown', event => {
  if (event.button !== 0 || event.target.closest('button,input,label,.drag-handle,.note-task-row')) return;
  const count = progress(localTasks);
  if (!count.total || count.done !== count.total) return;
  stopLongPress();
  const token = holdToken;
  holdPointerId = event.pointerId;
  holdOrigin = [event.clientX, event.clientY];
  const step = async () => {
    if (token !== holdToken) return;
    holdStarted = true;
    const result = await crumpleNote();
    if (token === holdToken && result && !result.archived && !result.error) holdTimer = setTimeout(step, 280);
  };
  holdTimer = setTimeout(step, 500);
});
window.addEventListener('pointermove', event => {
  if (event.pointerId !== holdPointerId || !holdOrigin) return;
  if (Math.hypot(event.clientX - holdOrigin[0], event.clientY - holdOrigin[1]) > 12) stopLongPress();
});
window.addEventListener('pointerup', event => { if (event.pointerId === holdPointerId) stopLongPress(); });
window.addEventListener('pointercancel', event => { if (event.pointerId === holdPointerId) stopLongPress(); });

function addTask() {
  const task = { id: crypto.randomUUID(), text: '', done: false };
  localTasks.push(task);
  renderTasks(); saveTasks();
  taskList.querySelector(`[data-task-id="${task.id}"] input[type="text"]`)?.focus();
}

function render(state) {
  const note = state.notes.find(item => item.id === id);
  if (!note) return;
  current = note;
  shell.className = `note-shell ${note.color} crumple-stage-${note.crumpleClicks || 0} ${throwingAway ? 'crumpling' : ''}`;
  applyAppearance(shell, note.appearance, note.color);
  if (document.activeElement !== titleInput) titleInput.value = note.title;
  if (!pendingUpdates) localTasks = (note.tasks || []).map(task => ({ ...task }));
  renderTasks();
  pinButton.classList.toggle('active', note.pinned);
  pinButton.textContent = note.pinned ? '◆' : '◇';
  pinButton.title = note.pinned ? '取消置顶' : '置顶窗口';
  document.querySelector('#dateLabel').textContent = new Date(note.createdAt).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' });
}

titleInput.addEventListener('input', () => queueUpdate({ title: titleInput.value }));
document.querySelector('#addNoteTask').addEventListener('click', addTask);
flattenButton.addEventListener('click', async () => { await saveQueue; await api.flatten(id); });
shell.addEventListener('click', event => {
  if (performance.now() < suppressClickUntil) return;
  if (event.target.closest('button,input,label,.drag-handle,.note-task-row')) return;
  crumpleNote();
});
pinButton.addEventListener('click', () => { if (current) queueUpdate({ pinned: !current.pinned }); });
document.querySelector('#closeButton').addEventListener('click', async () => { await saveQueue; await api.close(id); });
api.onState(render);
api.getState().then(render);
