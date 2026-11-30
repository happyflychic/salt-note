const $ = selector => document.querySelector(selector);
const api = window.saltNote;
const { progress } = window.SaltTodo;
const { paperColors, sanitizeAppearance, applyAppearance } = window.SaltPaper;
let selectedColor = 'cream';
let appearance = sanitizeAppearance();
let state = { notes: [] };
let toastTimer;
let draftTasks = [{ id: crypto.randomUUID(), text: '', done: false }];
let drawerView = 'notes';
let crumpling = false;
let selectedNoteId = null;
const quotes = [
  '行到水穷处，坐看云起时。',
  '明月松间照，清泉石上流。',
  '采菊东篱下，悠然见南山。',
  '海上生明月，天涯共此时。',
  '欲穷千里目，更上一层楼。',
  '山重水复疑无路，柳暗花明又一村。',
  '春有百花秋有月，夏有凉风冬有雪。',
  '一寸光阴一寸金，寸金难买寸光阴。'
];
let quoteIndex = 0;
let quoteTimer;

function nextQuote() {
  quoteIndex = (quoteIndex + 1) % quotes.length;
  $('#quoteText').textContent = quotes[quoteIndex];
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(nextQuote, 5 * 60 * 1000);
}

$('#quoteButton').addEventListener('click', nextQuote);
quoteTimer = setTimeout(nextQuote, 5 * 60 * 1000);
let stageHoldTimer;
let stageHoldToken = 0;
let stageHoldPointerId = null;
let stageHoldOrigin = null;
let stageHoldStarted = false;
let suppressStageClickUntil = 0;

const now = new Date();
$('#weekday').textContent = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][now.getDay()];
$('#today').textContent = `${now.getMonth() + 1} 月 ${now.getDate()} 日`;
$('#paperDate').textContent = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('show'), 2600);
}

function updatePaperPreview() {
  const paper = $('#editorPaper');
  paper.className = `paper ${selectedColor}`;
  applyAppearance(paper, appearance, selectedColor);
  $('#customizeButton').classList.toggle('customized-active', Boolean(appearance.imageData || appearance.paperColor || appearance.opacity !== 100 || appearance.fontFamily !== 'default' || appearance.fontColor));
}

function syncCustomControls() {
  $('#paperColor').value = appearance.paperColor || paperColors[selectedColor];
  $('#paperOpacity').value = String(appearance.opacity);
  $('#paperOpacityValue').textContent = `${appearance.opacity}%`;
  $('#fontFamily').value = appearance.fontFamily;
  $('#fontColor').value = appearance.fontColor || '#596355';
  $('#paperImageLabel').textContent = appearance.imageData ? '已选择图片 · 显示在便签上' : '未选择图片';
  $('#clearPaperImage').disabled = !appearance.imageData;
}

function addDraftTask() {
  const task = { id: crypto.randomUUID(), text: '', done: false };
  draftTasks.push(task);
  renderDraftTasks();
  document.querySelector(`[data-draft-id="${task.id}"] input[type="text"]`)?.focus();
}

function renderDraftTasks() {
  const list = $('#draftTasks');
  list.replaceChildren();
  for (const task of draftTasks) {
    const row = document.createElement('div'); row.className = `todo-row ${task.done ? 'done' : ''}`; row.dataset.draftId = task.id;
    const check = document.createElement('input'); check.type = 'checkbox'; check.checked = task.done; check.setAttribute('aria-label', '完成待办');
    check.addEventListener('change', () => { task.done = check.checked; row.classList.toggle('done', task.done); updateDraftProgress(); });
    const input = document.createElement('input'); input.type = 'text'; input.maxLength = 500; input.value = task.text; input.placeholder = '写下一件要做的事…'; input.setAttribute('aria-label', '待办内容');
    input.addEventListener('input', () => { task.text = input.value; updateDraftProgress(); });
    input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addDraftTask(); } });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'remove-task'; remove.textContent = '×'; remove.title = '删除这项';
    remove.addEventListener('click', () => { draftTasks = draftTasks.filter(item => item.id !== task.id); if (!draftTasks.length) draftTasks.push({ id: crypto.randomUUID(), text: '', done: false }); renderDraftTasks(); });
    row.append(check, input, remove); list.append(row);
  }
  updateDraftProgress();
}

function updateDraftProgress() {
  const count = progress(draftTasks);
  $('#draftProgress').textContent = `${count.done} / ${count.total} 已完成`;
}

async function crumpleCard(card, noteId) {
  if (crumpling) return null;
  const note = state.notes.find(item => item.id === noteId);
  if (!note) return null;
  crumpling = true;
  if (note.crumpleClicks >= 2) {
    const source = card.getBoundingClientRect();
    const target = $('#trashToggle').getBoundingClientRect();
    card.style.setProperty('--fly-x', `${target.left + target.width / 2 - source.left - source.width / 2}px`);
    card.style.setProperty('--fly-y', `${target.top + target.height / 2 - source.top - source.height / 2}px`);
    card.classList.add('crumpling');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 650));
  } else {
    card.classList.add('pressing');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 160));
  }
  const result = await api.crumple(noteId);
  crumpling = false;
  if (result?.archived) { selectedNoteId = null; renderNotes(); }
  else if (result?.error) toast(result.error);
  return result;
}

function stopStageLongPress() {
  stageHoldToken++;
  clearTimeout(stageHoldTimer);
  stageHoldTimer = null;
  if (stageHoldStarted) suppressStageClickUntil = performance.now() + 200;
  stageHoldStarted = false;
  stageHoldPointerId = null;
  stageHoldOrigin = null;
}

function startStageLongPress(event, noteId) {
  if (event.button !== 0 || event.target.closest('button,input,label')) return;
  stopStageLongPress();
  const token = stageHoldToken;
  stageHoldPointerId = event.pointerId;
  stageHoldOrigin = [event.clientX, event.clientY];
  const step = async () => {
    if (token !== stageHoldToken || selectedNoteId !== noteId) return;
    stageHoldStarted = true;
    const card = $('#stageNote .note-card');
    if (!card) return;
    const result = await crumpleCard(card, noteId);
    if (token === stageHoldToken && selectedNoteId === noteId && result && !result.archived && !result.error) {
      stageHoldTimer = setTimeout(step, 280);
    }
  };
  stageHoldTimer = setTimeout(step, 500);
}

document.addEventListener('pointermove', event => {
  if (event.pointerId !== stageHoldPointerId || !stageHoldOrigin) return;
  if (Math.hypot(event.clientX - stageHoldOrigin[0], event.clientY - stageHoldOrigin[1]) > 12) stopStageLongPress();
});
document.addEventListener('pointerup', event => { if (event.pointerId === stageHoldPointerId) stopStageLongPress(); });
document.addEventListener('pointercancel', event => { if (event.pointerId === stageHoldPointerId) stopStageLongPress(); });

function closeStage() {
  stopStageLongPress();
  selectedNoteId = null;
  renderNotes();
}

function selectNote(card, noteId) {
  if (selectedNoteId || crumpling) return;
  const from = card.getBoundingClientRect();
  selectedNoteId = noteId;
  renderNotes();
  const centered = $('#stageNote .note-card');
  if (!centered || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = centered.getBoundingClientRect();
  centered.animate([
    { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width}) rotate(-2deg)`, opacity: .8 },
    { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1 }
  ], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

function renderNotes() {
  const list = $('#noteList');
  const active = state.notes.filter(note => !note.archived);
  const archived = state.notes.filter(note => note.archived);
  const selected = active.find(note => note.id === selectedNoteId);
  if (!selected) selectedNoteId = null;
  $('#crumpleStage').hidden = !selected;
  $('#stageNote').replaceChildren();
  if (selected) {
    const count = progress(selected.tasks);
    $('#stageHint').textContent = count.total && count.done === count.total
      ? '点击 3 次或长按便签揉纸'
      : '先勾完待办，再点击便签揉纸';
  }
  const visible = drawerView === 'trash' ? archived : active;
  list.classList.toggle('stack', drawerView === 'notes');
  $('#noteCount').textContent = `${visible.length} 张`;
  $('#trashCount').textContent = String(archived.length);
  $('#trashToggle').classList.toggle('active', drawerView === 'trash');
  $('#trashToggle').setAttribute('aria-label', drawerView === 'trash' ? '返回便签盒' : '打开垃圾桶');
  $('#drawerTitle').textContent = drawerView === 'trash' ? '垃圾桶' : '我的便签盒';
  $('#drawerSubtitle').textContent = drawerView === 'trash' ? '点击纸团，它就会重新展开，回到便签盒。' : '双击便签移到中央，完成待办后点击 3 次或长按揉纸。';
  list.replaceChildren();
  if (!visible.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = drawerView === 'trash' ? '<div class="empty-illustration"><span>✧</span><span>♡</span></div><strong>垃圾桶空空的</strong><p>完成待办后，点击 3 次或长按便签把它揉成纸团。</p>' : '<div class="empty-illustration"><span>✧</span><span>♡</span></div><strong>便签盒还是空的</strong><p>写好第一张便签，再把它轻轻撕下来吧。</p>';
    list.append(empty);
    return;
  }
  for (const [index, note] of visible.entries()) {
    if (note.archived) {
      const item = document.createElement('div'); item.className = 'trash-item';
      const ball = document.createElement('button'); ball.className = `paper-ball ${note.color}`; ball.type = 'button'; ball.title = '点击纸团，恢复到便签盒'; ball.setAttribute('aria-label', `恢复便签：${note.title || '今天的小事'}`);
      applyAppearance(ball, note.appearance, note.color);
      const ballMark = document.createElement('span'); ballMark.setAttribute('aria-hidden', 'true'); ballMark.textContent = Array.from(note.title || '便')[0];
      ball.append(ballMark);
      const restore = async () => { if (await api.restore(note.id)) { renderNotes(); toast('纸团展开，便签回来了 ♡'); } };
      ball.addEventListener('click', restore);
      const details = document.createElement('div'); details.className = 'trash-details';
      const title = document.createElement('strong'); title.textContent = note.title || '今天的小事';
      const preview = document.createElement('small'); preview.className = 'preview'; preview.textContent = (note.tasks || []).find(task => task.text.trim())?.text || '空白便签';
      const hint = document.createElement('small'); hint.className = 'meta'; hint.textContent = `${new Date(note.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} · 点击恢复`;
      details.append(title, preview, hint);
      const remove = document.createElement('button'); remove.className = 'trash-remove'; remove.type = 'button'; remove.textContent = '×'; remove.title = '彻底删除';
      remove.addEventListener('click', async () => { if (!confirm('确定彻底删除这张便签吗？删除后无法恢复。')) return; await api.remove(note.id); toast('便签已删除'); });
      item.append(ball, details, remove); list.append(item);
      continue;
    }
    const card = document.createElement('article');
    const count = progress(note.tasks);
    const complete = count.total > 0 && count.done === count.total;
    const isSelected = note.id === selectedNoteId;
    card.className = `note-card ${note.color} crumple-stage-${note.crumpleClicks || 0} ${complete ? 'ready-to-trash' : ''}`;
    applyAppearance(card, note.appearance, note.color);
    if (!isSelected) card.addEventListener('dblclick', event => { if (!event.target.closest('button,input,label')) selectNote(card, note.id); });
    card.style.zIndex = String(index + 1);
    card.addEventListener('pointerenter', () => { card.style.zIndex = '1000'; });
    card.addEventListener('pointerleave', () => { card.style.zIndex = String(index + 1); });
    card.addEventListener('focusin', () => { card.style.zIndex = '1000'; });
    card.addEventListener('focusout', event => { if (!card.contains(event.relatedTarget)) card.style.zIndex = String(index + 1); });
    const head = document.createElement('div'); head.className = 'card-top';
    const label = document.createElement('span'); label.textContent = note.detached ? '● 桌面上' : '○ 便签盒里';
    const date = document.createElement('span'); date.textContent = new Date(note.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
    head.append(label, date);
    const title = document.createElement('strong'); title.textContent = note.title || '今天的小事';
    const summary = document.createElement('div'); summary.className = 'card-progress'; summary.textContent = `${count.done} / ${count.total} 已完成`;
    const tasks = document.createElement('div'); tasks.className = 'card-tasks';
    for (const task of (note.tasks || []).filter(item => item.text.trim()).slice(0, 3)) {
      const row = document.createElement('label'); row.className = `card-task ${task.done ? 'done' : ''}`;
      const check = document.createElement('input'); check.type = 'checkbox'; check.checked = task.done;
      check.addEventListener('change', () => api.update(note.id, { tasks: note.tasks.map(item => item.id === task.id ? { ...item, done: check.checked } : item) }));
      const text = document.createElement('span'); text.textContent = task.text;
      row.append(check, text); tasks.append(row);
    }
    if (count.total > 3) { const more = document.createElement('small'); more.textContent = `还有 ${count.total - 3} 项…`; tasks.append(more); }
    const foot = document.createElement('div'); foot.className = 'card-actions';
    const open = document.createElement('button'); open.textContent = note.detached ? '查看便签 ↗' : '放回桌面 ↗';
    open.addEventListener('click', () => api.detach(note.id));
    foot.append(open);
    if (complete) {
      if (note.crumpleClicks > 0) {
        const flatten = document.createElement('button'); flatten.className = 'flatten-action'; flatten.type = 'button'; flatten.textContent = '↶ 展平'; flatten.title = '把揉皱的便签恢复平整';
        flatten.addEventListener('click', async () => { await api.flatten(note.id); toast('便签恢复平整啦 ♡'); });
        foot.append(flatten);
      }
      card.title = isSelected ? '点击或长按揉纸' : '双击移到中央揉纸';
      if (isSelected) {
        card.addEventListener('pointerdown', event => startStageLongPress(event, note.id));
        card.addEventListener('click', event => {
          if (performance.now() < suppressStageClickUntil || event.target.closest('button,input,label')) return;
          crumpleCard(card, note.id);
        });
      }
    } else {
      const hint = document.createElement('span'); hint.className = 'card-hint'; hint.textContent = '完成后可揉纸'; foot.append(hint);
      card.title = '双击移到中央查看便签';
    }
    card.append(head, title, summary, tasks, foot);
    (isSelected ? $('#stageNote') : list).append(card);
  }
}

document.querySelectorAll('.color-option[data-color]').forEach(button => button.addEventListener('click', () => {
  document.querySelector('.color-option.selected')?.classList.remove('selected');
  button.classList.add('selected');
  selectedColor = button.dataset.color;
  appearance.paperColor = null;
  appearance.imageData = '';
  appearance.opacity = 100;
  updatePaperPreview();
}));

$('#customizeButton').addEventListener('click', () => { syncCustomControls(); $('#customDialog').showModal(); });
$('#closeCustom').addEventListener('click', () => $('#customDialog').close());
$('#doneCustom').addEventListener('click', () => $('#customDialog').close());
$('#choosePaperImage').addEventListener('click', () => $('#paperImageFile').click());
$('#paperImageFile').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) { toast('请选择 15 MB 以内的图片'); return; }
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const data = canvas.toDataURL('image/webp', 0.82);
    if (data.length > 3000000) throw new Error('图片仍然过大');
    appearance.imageData = data;
    syncCustomControls(); updatePaperPreview();
  } catch (_) { toast('这张图片无法使用，请换一张'); }
  event.target.value = '';
});
$('#clearPaperImage').addEventListener('click', () => { appearance.imageData = ''; syncCustomControls(); updatePaperPreview(); });
$('#paperColor').addEventListener('input', event => { appearance.paperColor = event.target.value; updatePaperPreview(); });
$('#paperOpacity').addEventListener('input', event => { appearance.opacity = Number(event.target.value); $('#paperOpacityValue').textContent = `${appearance.opacity}%`; updatePaperPreview(); });
$('#fontFamily').addEventListener('change', event => { appearance.fontFamily = event.target.value; updatePaperPreview(); });
$('#fontColor').addEventListener('input', event => { appearance.fontColor = event.target.value; updatePaperPreview(); });
$('#resetCustom').addEventListener('click', () => { appearance = sanitizeAppearance(); syncCustomControls(); updatePaperPreview(); });

$('#tearButton').addEventListener('click', async () => {
  const result = await api.create({ title: $('#noteTitle').value, tasks: draftTasks, color: selectedColor, appearance });
  if (result.error) return toast(result.error);
  $('#noteTitle').value = '';
  draftTasks = [{ id: crypto.randomUUID(), text: '', done: false }];
  renderDraftTasks();
  toast('便签已撕下，去桌面看看吧 ♡');
});

$('#addDraftTask').addEventListener('click', addDraftTask);
$('#trashToggle').addEventListener('click', () => { drawerView = drawerView === 'trash' ? 'notes' : 'trash'; renderNotes(); });
$('#closeStage').addEventListener('click', closeStage);
$('#stageBackdrop').addEventListener('click', closeStage);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && selectedNoteId) closeStage(); });
renderDraftTasks();
updatePaperPreview();

api.onState(next => { state = next; renderNotes(); });
api.getState().then(next => { state = next; renderNotes(); });
