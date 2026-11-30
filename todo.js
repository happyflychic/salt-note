(function (root, factory) {
  const helpers = factory();
  if (typeof module === 'object' && module.exports) module.exports = helpers;
  else root.SaltTodo = helpers;
})(globalThis, function () {
  function normalizeTasks(tasks, keepBlank = false) {
    if (!Array.isArray(tasks)) return [];
    return tasks.slice(0, 100).map(task => ({
      id: typeof task?.id === 'string' && task.id ? task.id : crypto.randomUUID(),
      text: String(task?.text || '').slice(0, 500),
      done: Boolean(task?.done)
    })).filter(task => keepBlank || task.text.trim());
  }

  function legacyBodyToTasks(body) {
    return String(body || '').split(/\r?\n/).map(line => {
      const done = /^\s*(?:☑|✓|✔|\[x\])/i.test(line);
      const text = line.replace(/^\s*(?:☑|✓|✔|□|☐|\[[ x]\]|[-•])\s*/i, '').trim();
      return { id: crypto.randomUUID(), text, done };
    }).filter(task => task.text).slice(0, 100);
  }

  function progress(tasks) {
    const list = Array.isArray(tasks) ? tasks.filter(task => task.text.trim()) : [];
    return { total: list.length, done: list.filter(task => task.done).length };
  }

  return { normalizeTasks, legacyBodyToTasks, progress };
});
