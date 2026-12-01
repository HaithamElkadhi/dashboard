export const colors = ['#2F5BEA', '#2E8A5B', '#D99A00', '#D1453B', '#7C4DDB', '#0E8C9A', '#C2367A'];
export const uid = () => crypto.randomUUID();
export const day = (date = new Date()) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
export const parseDay = value => new Date(value + 'T12:00:00');
export const formatDay = (value, options = { weekday: 'short', day: 'numeric', month: 'short' }) => parseDay(value).toLocaleDateString('en-GB', options);
export function plusDays(value, count) {
  const date = parseDay(value);
  date.setDate(date.getDate() + count);
  return day(date);
}
function monthDay(date, target) {
  return day(new Date(date.getFullYear(), date.getMonth(), Math.min(target, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()), 12));
}
export const emptyState = () => ({
  v: 1, updated: 0,
  lists: ['Work', 'Personal', 'Errands'].map((name, index) => ({ id: name.toLowerCase(), name, color: colors[index] })),
  tasks: [], rgroups: [{ id: 'prospection', name: 'Prospection', color: colors[0] }], routines: [], notes: {}, log: {},
});
export const newTask = (fields = {}) => ({
  id: uid(), title: '', listId: null, due: null, pri: 0, done: false, doneAt: null, created: Date.now(),
  notes: '', subs: [], repeat: '', routine: null, assignee: null, prospect: null, ...fields,
});
export const newRoutine = groupId => ({
  id: uid(), name: '', groupId, on: true, mode: 'week', days: [1, 2, 3, 4, 5], dom: 1,
  listId: null, pri: 0, assignee: null, description: '', last: null,
});
export const routineDescription = routine => routine.description ?? (routine.items || []).map(item => item.t).join('\n');
export function routineRuns(routine, date) {
  const parsed = parseDay(date);
  return routine.mode === 'week' ? routine.days.includes(parsed.getDay()) : monthDay(parsed, routine.dom) === date;
}
export function generateRoutine(state, routine, today, manual = false) {
  const title = routine.name.trim();
  if (!title) return state;
  const marker = routine.id + '@' + today;
  const existing = state.tasks.filter(task => task.routine === marker);
  if (existing.length) {
    const [task] = existing;
    if (existing.length !== 1 || task.done || !routine.items?.length || task.routineVersion === 2) return state;
    return { ...state, tasks: state.tasks.map(entry => entry.id === task.id ? {
      ...entry, title, notes: entry.notes || routineDescription(routine), subs: [], routineVersion: 2,
    } : entry) };
  }
  if (routine.last === today || (!manual && (!routine.on || !routineRuns(routine, today)))) return state;
  const task = newTask({ id: marker, title, notes: routineDescription(routine), due: today,
    pri: routine.pri, listId: routine.listId, assignee: routine.assignee, routine: marker, routineVersion: 2 });
  return { ...state, tasks: [...state.tasks, task],
    routines: state.routines.map(item => item.id === routine.id ? { ...item, last: today } : item) };
}
export function generateDueRoutines(state, today) {
  return state.routines.reduce((next, routine) => generateRoutine(next, routine, today), state);
}
export function removeLegacyPeople(state) {
  if (!Object.hasOwn(state, 'people')) return state;
  const legacyIds = new Set((state.people ?? []).map(person => person.id));
  const clearLegacy = item => legacyIds.has(item.assignee) ? { ...item, assignee: null } : item;
  const { people, ...planner } = state;
  return { ...planner, tasks: planner.tasks.map(clearLegacy), routines: planner.routines.map(clearLegacy) };
}
export function clean(state, today) {
  const cutoff = plusDays(today, -60);
  const logCutoff = plusDays(today, -180);
  const tasks = state.tasks.filter(task => !task.done || !task.doneAt || task.doneAt > cutoff);
  const log = Object.fromEntries(Object.entries(state.log).filter(([date]) => date >= logCutoff));
  const notes = Object.fromEntries(Object.entries(state.notes).filter(([date, note]) => date >= today || note.trim()));
  if (tasks.length === state.tasks.length && Object.keys(log).length === Object.keys(state.log).length &&
      Object.keys(notes).length === Object.keys(state.notes).length) return state;
  return { ...state, tasks, log, notes };
}
function nextDue(task, today) {
  let date = task.due || today;
  const target = task.repeatDay || parseDay(date).getDate();
  do {
    if (task.repeat === 'monthly') {
      const current = parseDay(date);
      date = monthDay(new Date(current.getFullYear(), current.getMonth() + 1, 1, 12), target);
    } else {
      date = plusDays(date, task.repeat === 'weekly' ? 7 : 1);
      if (task.repeat === 'weekdays') {
        while ([0, 6].includes(parseDay(date).getDay())) date = plusDays(date, 1);
      }
    }
  } while (date < today);
  return date;
}
export function toggleTask(state, task, today) {
  const completedOn = task.done ? task.doneAt : today;
  const log = { ...state.log, [completedOn]: Math.max(0, (state.log[completedOn] || 0) + (task.done ? -1 : 1)) };
  let tasks = state.tasks.map(item => item.id === task.id ? { ...item, done: !task.done, doneAt: task.done ? null : today } : item);
  if (!task.done && task.repeat) {
    const repeatDay = task.repeat === 'monthly' ? task.repeatDay || parseDay(task.due || today).getDate() : undefined;
    tasks = tasks.map(item => item.id === task.id ? { ...item, repeat: '' } : item);
    tasks.push(newTask({ ...task, id: uid(), created: Date.now(), done: false, doneAt: null, due: nextDue(task, today),
      repeatDay, subs: task.subs.map(item => ({ ...item, d: false })) }));
  }
  return { ...state, tasks, log };
}
export const sortOpen = (a, b) => (a.due || '~').localeCompare(b.due || '~') ||
  b.pri - a.pri || a.created - b.created;
export const sortDone = (a, b) => (b.doneAt || '').localeCompare(a.doneAt || '') || b.created - a.created;
export const isTyping = () => document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]), textarea, [contenteditable=true]');
