// Shared helpers for the Performance > Standup tab (used by the API and the UI).
export const STANDUP_LIST = 'standup/shared';
export const STANDUP_TABLE = 'tblph7uNqREL8khjR';
export const ABSENCES_TABLE = 'tbliEQBQD6eIvoOUp';
export const STANDUP_ZONE = 'Africa/Tunis';
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const tunisDay = (value = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: STANDUP_ZONE }).format(new Date(value));

export function addDays(day, count) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

// "Yesterday" for a standup is the previous working day: on Monday the window
// covers Friday + the weekend, so nothing done on Saturday is lost.
export function previousWorkday(day) {
  let previous = addDays(day, -1);
  while ([0, 6].includes(new Date(previous + 'T12:00:00Z').getUTCDay())) previous = addDays(previous, -1);
  return previous;
}

// Calls are logged with "Display Name (username)".
export const callUsername = (calledBy = '') => /\(([^()]+)\)\s*$/.exec(calledBy)?.[1]?.trim().toLowerCase() || '';

const taskView = (task, owner) => ({
  id: task.id, owner, title: task.title || '(sans titre)', due: task.due || null, doneAt: task.doneAt || null,
  pri: task.pri || 0, prospect: task.prospect?.name || null, routine: !!task.routine,
});

/**
 * Builds each person's standup from planner states and call logs.
 * window: tasks done / calls made on [from, date) count as "yesterday".
 */
export function buildStandup({ states, users, calls = [], date }) {
  const from = previousWorkday(date);
  const people = new Map(users.map(user => [user.id, {
    ...user, done: [], today: [], overdue: 0, calls: 0, interested: 0,
  }]));
  for (const [owner, state] of states) {
    for (const task of state?.tasks || []) {
      const person = people.get(task.assignee || owner);
      if (!person || !task.title?.trim()) continue;
      if (task.done) {
        if (task.doneAt >= from && task.doneAt < date) person.done.push(taskView(task, owner));
      } else if (task.due && task.due <= date) {
        const view = taskView(task, owner);
        view.overdue = task.due < date;
        if (view.overdue) person.overdue += 1;
        person.today.push(view);
      }
    }
  }
  const byUsername = new Map([...people.values()].map(person => [person.username?.toLowerCase(), person]));
  for (const call of calls) {
    const day = call.date && tunisDay(call.date);
    if (!day || day < from || day >= date) continue;
    const person = byUsername.get(callUsername(call.calledBy));
    if (!person) continue;
    person.calls += 1;
    if (call.interest === 'Intéressé') person.interested += 1;
  }
  for (const person of people.values()) {
    person.today.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.pri - a.pri || (a.due || '').localeCompare(b.due || ''));
    person.done.sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  }
  return { from, people: [...people.values()] };
}

export function entryError(input) {
  if (!input || typeof input !== 'object') return 'Saisie invalide.';
  for (const key of ['commitment', 'blocker', 'observation']) {
    if (typeof input[key] !== 'string' || input[key].length > 5000) return 'Texte invalide ou trop long.';
  }
  if (!Number.isInteger(input.score) || input.score < 0 || input.score > 5) return 'Note invalide.';
  if (typeof input.present !== 'boolean') return 'Présence invalide.';
  for (const key of ['tasksDone', 'tasksToday', 'overdue', 'calls', 'interested']) {
    if (!Number.isInteger(input[key]) || input[key] < 0 || input[key] > 100000) return 'Chiffres invalides.';
  }
  return '';
}

export function entryFromRecord({ id, fields: f }) {
  let report = null;
  try { report = JSON.parse(f['Daily Report']); } catch { /* Older records have no daily report. */ }
  return {
    report, id, date: f.Date || '', userId: f.User?.[0] || '',
    tasksDone: f['Tasks Done'] ?? 0, tasksToday: f['Tasks Today'] ?? 0, overdue: f.Overdue ?? 0,
    calls: f.Calls ?? 0, interested: f['Calls Interested'] ?? 0,
    commitment: f.Commitment || '', blocker: f.Blocker || '', observation: f.Observation || '',
    score: f.Score ?? 0, present: f.Present === true, reviewedBy: f['Reviewed By'] || '', updatedAt: f['Updated At'] || '',
  };
}
