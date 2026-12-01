import { useState } from 'react';
import { Confirm, TaskFields } from './controls.jsx';
import { formatDay, generateRoutine, newRoutine, plusDays, routineDescription, routineRuns } from './model.js';

function nextRun(routine, today) {
  if (!routine.on) return 'Paused';
  if (!routine.name.trim()) return 'Enter a routine title';
  const first = routine.last === today ? 1 : 0;
  for (let offset = first; offset <= 31; offset++) {
    const date = plusDays(today, offset);
    if (routineRuns(routine, date)) return 'Next: ' + (offset ? formatDay(date) : 'today');
  }
  return 'No days selected';
}

export default function Routines({ state, group, today, update, choose }) {
  const [editing, setEditing] = useState(null);
  const routines = state.routines.filter(item => item.groupId === group.id);
  function patch(id, fields) {
    update(previous => ({ ...previous, routines: previous.routines.map(item => item.id === id ? { ...item, ...fields } : item) }));
  }
  function run(id, manual) {
    update(previous => {
      const current = previous.routines.find(item => item.id === id);
      return current ? generateRoutine(previous, current, today, manual) : previous;
    });
  }
  return <div className="todo-stack">
    <button className="todo-primary todo-fit" type="button" onClick={() => {
      const item = newRoutine(group.id);
      update(previous => ({ ...previous, routines: [...previous.routines, item] }));
      setEditing(item.id);
    }}>New routine</button>
    {!routines.length && <p className="todo-muted">No routines in this class.</p>}
    {routines.map(item => <article key={item.id} className="todo-card todo-stack">
      <button className="todo-routine-title" type="button" aria-expanded={editing === item.id} onClick={() => setEditing(editing === item.id ? null : item.id)}>
        <strong>{item.name || 'New routine'}</strong>
        <small>{item.mode === 'month' ? 'Monthly on ' + item.dom : item.days.slice().sort().map(index => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][index]).join(', ')} · {state.lists.find(list => list.id === item.listId)?.name || 'No list'} · {nextRun(item, today)}</small>
      </button>
      {editing === item.id && item.shared && <p className="whitespace-pre-wrap">{item.description || 'No description'}</p>}
      {editing === item.id && !item.shared && <>
        <label>Title<input value={item.name} onChange={e => patch(item.id, { name: e.target.value })} /></label>
        <label>Description<textarea value={routineDescription(item)} onChange={e => patch(item.id, { description: e.target.value })} /></label>
        <div className="todo-fields">
          <label>Class<select value={item.groupId} onChange={e => { patch(item.id, { groupId: e.target.value }); choose(e.target.value); }}>
            {state.rgroups.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          <label>Repeats<select value={item.mode} onChange={e => patch(item.id, { mode: e.target.value })}><option value="week">Days of the week</option><option value="month">Monthly</option></select></label>
          {item.mode === 'month' && <label>Day of month<select value={item.dom} onChange={e => patch(item.id, { dom: Number(e.target.value) })}>
            {Array.from({ length: 31 }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
          </select></label>}
        </div>
        {item.mode === 'week' && <div className="todo-stack">
          <div className="todo-inline">{Object.entries({ 'Every day': [0,1,2,3,4,5,6], Weekdays: [1,2,3,4,5], Weekends: [0,6] }).map(([label, days]) =>
            <button type="button" key={label} onClick={() => patch(item.id, { days })}>{label}</button>)}</div>
          <div className="todo-inline">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((label, index) =>
            <button type="button" key={label} aria-pressed={item.days.includes(index)} onClick={() => patch(item.id, { days: item.days.includes(index) ? item.days.filter(d => d !== index) : [...item.days, index] })}>{label}</button>)}</div>
        </div>}
        <TaskFields value={item} change={fields => patch(item.id, fields)} state={state} />
        <label className="todo-inline"><input type="checkbox" role="switch" checked={item.on} onChange={e => {
          patch(item.id, { on: e.target.checked });
          if (e.target.checked) run(item.id, false);
        }} />Active</label>
      </>}
      {!item.shared && <div className="todo-inline">
        <Confirm onConfirm={() => update(previous => ({ ...previous, routines: previous.routines.filter(routine => routine.id !== item.id) }))}>Delete</Confirm>
        <button type="button" disabled={!item.name.trim() || item.last === today} onClick={() => run(item.id, true)}>{item.last === today ? 'Added today' : 'Add to today now'}</button>
        {editing === item.id && <button type="button" className="todo-primary" onClick={() => { run(item.id, false); setEditing(null); }}>Done</button>}
      </div>}
    </article>)}
  </div>;
}
