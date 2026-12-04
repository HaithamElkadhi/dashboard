import { STANDUP_LIST } from '../lib/standup.js';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { colors, formatDay, newTask, plusDays, sortDone, sortOpen, toggleTask, uid } from '../components/todo/model.js';
import { Confirm, TaskRow } from '../components/todo/controls.jsx';
import Routines from '../components/todo/Routines.jsx';
import { StudentCard, StudentSearch, TaskEntry } from '../components/todo/Students.jsx';
import { usePlanner } from '../components/todo/usePlanner.js';
import '../components/todo/todo.css';

const views = ['Today', 'Upcoming', 'Anytime', 'Done'];
const groups = [['lists', 'Lists', 'list'], ['rgroups', 'Routines', 'class'], ['students', 'Students']];

function belongs(task, view, today) {
  switch (view.type) {
    case 'Today': return task.done ? task.doneAt === today : Boolean(task.due && task.due <= today);
    case 'Upcoming': return !task.done && task.due > today;
    case 'Anytime': return !task.done && !task.due;
    case 'Done': return task.done;
    case 'lists': return task.listId === view.id;
    case 'student': return task.prospect?.id === view.id;
    case 'students': return Boolean(task.prospect);
    default: return false;
  }
}

function Sidebar({ state, today, view, choose, update }) {
  const [editing, setEditing] = useState(null);
  const { tasks, routines } = state;
  function item(type, name, id = null, color, initial) {
    const current = view.type === type && view.id === id;
    const count = type === 'rgroups' ? routines.filter(routine => routine.groupId === id && routine.on).length
      : tasks.filter(task => (type === 'Done' || !task.done) && belongs(task, { type, id }, today)).length;
    return <button key={id || type} type="button" aria-current={current ? 'page' : undefined}
      onClick={() => choose({ type, id })}>
      {(color || initial) && <i style={{ background: color }}>{initial}</i>}<span>{name}</span><small>{count}</small>
    </button>;
  }
  function change(type, id, patch) {
    update(previous => ({ ...previous, [type]: previous[type].map(entry => entry.id === id ? { ...entry, ...patch } : entry) }));
  }
  function remove(type, id) {
    if (view.type === type && view.id === id) choose({ type: 'Today', id: null });
    update(previous => {
      return { ...previous, [type]: previous[type].filter(entry => entry.id !== id),
        routines: type === 'rgroups' ? previous.routines.filter(entry => entry.groupId !== id) :
          previous.routines.map(entry => entry.listId === id ? { ...entry, listId: null } : entry),
        tasks: type === 'rgroups' ? previous.tasks :
          previous.tasks.map(entry => entry.listId === id ? { ...entry, listId: null } : entry) };
    });
  }
  const studentLinks = [...new Map(tasks.filter(task => !task.done && task.prospect).map(task => [task.prospect.id, task.prospect])).values()]
    .sort((a, b) => a.name.localeCompare(b.name));
  return <nav className="todo-nav" aria-label="To do views">
    <div className="todo-nav-items">{views.map(type => item(type, type))}</div>
    {groups.map(([type, label, singular]) =>
      <section key={type}>
        <div className="todo-inline todo-spread"><h3>{label}</h3>
          <button type="button" onClick={() => type === 'students' ? choose({ type, id: null }) : setEditing(editing === type ? null : type)}>
            {editing === type ? 'Done' : 'Edit'}
          </button></div>
        <div className="todo-nav-items">
          {type === 'students' && studentLinks.map(student => item('student', student.name, student.id, undefined, student.name[0] || '?'))}
          {state[type]?.map(entry => editing === type && !entry.shared ? <div key={entry.id} className="todo-nav-editor">
            <input aria-label={singular + ' name'} value={entry.name} onChange={event => change(type, entry.id, { name: event.target.value })} />
            <button type="button" aria-label={'Change color for ' + entry.name} onClick={() => change(type, entry.id, { color: colors[(colors.indexOf(entry.color) + 1) % colors.length] })}>
              <i style={{ background: entry.color }} /></button>
            {(type === 'lists' || type === 'rgroups') && <fieldset className="todo-list-sharing">
              <legend>Share with</legend>
              {state.usersError && <small>Could not load dashboard users.</small>}
              {state.users.map(user => <label key={user.id}>
                <input type="checkbox" checked={entry.sharedWith?.includes(user.id) || false} onChange={event => {
                  const sharedWith = event.target.checked ? [...(entry.sharedWith || []), user.id]
                    : entry.sharedWith.filter(id => id !== user.id);
                  change(type, entry.id, { sharedWith });
                }} />
                {user.displayName}
              </label>)}
            </fieldset>}
            <Confirm prompt={type === 'rgroups' ? 'Delete with ' + routines.filter(routine => routine.groupId === entry.id).length + ' routines?' : 'Confirm delete'}
              onConfirm={() => remove(type, entry.id)}>Delete</Confirm>
          </div> : item(type, entry.name, entry.id, entry.color))}
          {editing === type && <button type="button" onClick={() => update(previous => ({
            ...previous, [type]: [...previous[type], { id: uid(), name: 'New ' + singular, color: colors[previous[type].length % colors.length] }],
          }))}>+ New {singular}</button>}
        </div>
      </section>)}
  </nav>;
}

function PlannerPanel({ state, today, update }) {
  const week = Array.from({ length: 7 }, (_, index) => plusDays(today, index - 6));
  const maximum = Math.max(1, ...week.map(date => state.log[date] || 0));
  let streak = 0;
  let date = state.log[today] ? today : plusDays(today, -1);
  while (state.log[date] > 0) { streak++; date = plusDays(date, -1); }
  return <aside className="todo-panel">
    <section className="todo-card todo-stack"><h3>Notes for today</h3>
      <textarea aria-label="Notes for today" rows={5} value={state.notes[today] || ''}
        onChange={event => update(previous => ({ ...previous, notes: { ...previous.notes, [today]: event.target.value } }))} />
    </section>
    <section className="todo-card todo-stack"><h3>This week</h3>
      <div className="todo-chart">{week.map(date => <div key={date} data-today={date === today} aria-label={formatDay(date) + ': ' + (state.log[date] || 0) + ' completed'}>
        <span>{state.log[date] || 0}</span><div><i style={{ height: Math.max(3, (state.log[date] || 0) / maximum * 100) + '%' }} /></div>
        <small>{formatDay(date, { weekday: 'short' })}</small>
      </div>)}</div>
      <p className="todo-muted">{streak} {streak === 1 ? 'day' : 'days'} in a row</p>
    </section>
  </aside>;
}

function Collection({ title, tasks, row, action }) {
  if (!tasks.length) return null;
  return <section className="todo-stack">
    <div className="todo-inline todo-spread"><h3>{title}</h3>{action}</div>
    {tasks.map(row)}
  </section>;
}
function Days({ tasks, field, row }) {
  return [...new Set(tasks.map(task => task[field]))].map(date =>
    <Collection key={date} title={date ? formatDay(date) : 'No date'} tasks={tasks.filter(task => task[field] === date)} row={row} />);
}

function Planner({ profile, isAdmin }) {
  const [view, setView] = useState({ type: 'Today', id: null });
  const { state: plannerState, today, status, update } = usePlanner(profile, view.type === 'Today', isAdmin);
  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function loadUsers() {
      try {
        const response = await fetch('/api/ticketing?users=1', { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load users.');
        const { users: activeUsers } = await response.json();
        if (!controller.signal.aborted) setUsers(activeUsers.filter(user => user.id !== profile));
      } catch {
        if (!controller.signal.aborted) setUsersError(true);
      }
    }
    loadUsers();
    return () => controller.abort();
  }, [profile, isAdmin]);
  const [shared, setShared] = useState({ lists: [], tasks: [] });
  const [sharedError, setSharedError] = useState('');
  const [changing, setChanging] = useState(null);
  const sharedRequest = useRef(null);
  async function loadShared() {
    sharedRequest.current?.abort();
    const controller = new AbortController();
    sharedRequest.current = controller;
    try {
      const response = await fetch('/api/todo?shared', { signal: controller.signal });
      if (!response.ok) throw new Error('Could not load shared tasks and lists.');
      const result = await response.json();
      if (!controller.signal.aborted) {
        setShared(result);
        setSharedError('');
      }
    } catch (error) {
      if (!controller.signal.aborted) setSharedError(error.message);
    }
  }
  useEffect(() => {
    const refresh = () => { if (!document.hidden) loadShared(); };
    loadShared();
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      sharedRequest.current?.abort();
    };
  }, []);
  async function toggleShared(task) {
    setChanging(task.id);
    try {
      const response = await fetch('/api/todo?shared', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner: task.owner, id: task.sourceId, done: !task.done, expected: task.done }),
      });
      if (!response.ok) throw new Error('Could not update the assigned task.');
      const result = await response.json();
      setShared(previous => ({ ...previous, tasks: previous.tasks.map(entry => entry.id === task.id ? { ...entry, ...result } : entry) }));
      await loadShared();
    } catch (error) {
      setToast(error.message);
    } finally { setChanging(null); }
  }
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const matchesAssignee = task => !assigneeFilter ||
    (assigneeFilter === 'me' ? !task.assignee || task.assignee === profile : task.assignee === assigneeFilter);
  const state = { ...plannerState, lists: [...plannerState.lists, ...shared.lists],
    rgroups: [...plannerState.rgroups, ...(shared.rgroups || [])],
    routines: [...plannerState.routines, ...(shared.routines || [])],
    tasks: [...plannerState.tasks, ...shared.tasks].filter(task =>
      view.id === STANDUP_LIST || (matchesAssignee(task) &&
        (task.listId !== STANDUP_LIST || !task.owner || task.assignee === profile))), users,
    assignmentUsers: isAdmin ? users : [], usersError, profile };
  const [expanded, setExpanded] = useState(null);
  const [toast, setToast] = useState('');
  const [directory, setDirectory] = useState({ records: [], updated: 0, message: '' });
  const [selected, setSelected] = useState(null);
  const request = useRef(null);
  const { type, id } = view;
  const studentView = type === 'students' || type === 'student';
  const studentId = type === 'student' ? id : selected;
  const student = directory.records.find(record => record.id === studentId);
  const reference = state.tasks.find(task => task.prospect?.id === id)?.prospect;
  const activeGroup = state.rgroups.find(item => item.id === id);
  const actualView = (type === 'lists' || type === 'rgroups') && !state[type].some(item => item.id === id)
    ? { type: 'Today', id: null } : view;

  function choose(next) {
    setView(next);
    setExpanded(null);
    setSelected(null);
  }
  async function loadStudents(refresh = false) {
    if (request.current && !refresh) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setDirectory(previous => ({ ...previous, message: 'Loading students…' }));
    try {
      const response = await fetch('/api/todo?students' + (refresh ? '&refresh' : ''), { signal: controller.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load students.');
      if (!controller.signal.aborted) setDirectory({ ...result, message: '' });
    } catch (error) {
      if (!controller.signal.aborted) setDirectory(previous => ({ ...previous, message: error.message }));
    } finally { if (request.current === controller) request.current = null; }
  }
  useEffect(() => {
    if (studentView && Date.now() - directory.updated >= 600000) loadStudents();
  }, [studentView]);
  useEffect(() => () => { request.current?.abort(); request.current = null; }, []);
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timeout);
  }, [toast]);

  const open = state.tasks.filter(task => !task.done && belongs(task, actualView, today)).sort(sortOpen);
  const done = state.tasks.filter(task => task.done && belongs(task, actualView, today)).sort(sortDone);
  const completed = state.tasks.filter(task => task.done && task.doneAt === today).length;
  const total = completed + state.tasks.filter(task => !task.done && task.due && task.due <= today).length;
  const past = open.filter(task => task.due < today);
  const title = actualView !== view ? actualView.type : type === 'student' ? [student?.name || reference?.name || 'Student', student?.pid || reference?.pid].filter(Boolean).join(' · ')
    : state[type]?.find(item => item.id === id)?.name || (type === 'students' ? 'Students' : null) || actualView.type;
  const defaults = { due: type === 'Anytime' ? null : type === 'Upcoming' ? plusDays(today, 1) : today,
    assignee: assigneeFilter && assigneeFilter !== 'me' ? assigneeFilter : null,
    listId: actualView.type === 'lists' ? actualView.id : null, pri: 0 };
  function add(fields) {
    const task = newTask(fields);
    update(previous => ({ ...previous, tasks: [...previous.tasks, task] }));
    const person = users.find(item => item.id === task.assignee);
    if (studentView || !belongs(task, actualView, today) || !matchesAssignee(task)) {
      const destination = !task.due ? 'Anytime' : task.due > today ? 'Upcoming' : 'Today';
      const target = type === 'lists' && task.listId ? state.lists.find(item => item.id === task.listId)?.name : '';
      setToast(person && person.id !== id ? 'Added for ' + person.displayName : 'Added to ' + (target || destination));
    }
  }
  function row(task) {
    return <TaskRow key={task.id} task={task} state={state} today={today} editor={expanded === task.id}
      toggleDisabled={Boolean(task.owner && (!task.canComplete || changing))}
      setEditor={open => {
        setExpanded(open ? task.id : null);
        if (open && task.prospect && !directory.updated) loadStudents();
      }}
      student={directory.records.find(record => record.id === task.prospect?.id)} openStudents={() => loadStudents(true)}
      change={fields => update(previous => ({ ...previous, tasks: previous.tasks.map(item => item.id === task.id ? { ...item, ...fields } : item) }))}
      remove={() => update(previous => ({ ...previous, tasks: previous.tasks.filter(item => item.id !== task.id) }))}
      toggle={() => task.owner ? toggleShared(task) : update(previous => {
        const current = previous.tasks.find(item => item.id === task.id);
        return current ? toggleTask(previous, current, today) : previous;
      })} />;
  }
  return <div className="todo">
    <header className="todo-hero">
      <div><p>{formatDay(today, { weekday: 'long' })}</p><h1>{formatDay(today, { day: 'numeric', month: 'long' })}</h1></div>
      <div className="todo-progress">
        <div className="todo-inline">
          {isAdmin && <label className="todo-assignee-filter">
            <select aria-label="Filter tasks by assignee" value={assigneeFilter} onChange={event => {
              setAssigneeFilter(event.target.value);
              setExpanded(null);
            }}>
              <option value="">All users</option>
              <option value="me">Me</option>
              {users.map(user => <option key={user.id} value={user.id}>{user.displayName} ({user.username})</option>)}
            </select>
          </label>}
          <p>{!total ? 'Nothing planned for today' : completed === total ? 'All ' + total + ' done.' : completed + ' of ' + total + ' done today'}</p>
        </div>
        <div className="todo-progress-track" role="progressbar" aria-label="Today's progress" aria-valuenow={completed} aria-valuemax={total || 1}>
          {total > 24 ? <i className="filled" style={{ width: completed / total * 100 + '%', flex: 'none' }} /> :
            Array.from({ length: total || 1 }, (_, index) => <i key={index} className={index < completed ? 'filled' : ''} />)}
        </div>
        <small role="status">{status}</small>
        {sharedError && <small role="alert">{sharedError}</small>}
      </div>
    </header>
    <div className="todo-layout">
      <Sidebar state={state} today={today} view={actualView} choose={choose} update={update} />
      <section className="todo-main todo-stack" aria-label="To do tasks">
        <h2>{title}</h2>
        {type === 'rgroups' && activeGroup ? <Routines state={state} group={activeGroup} today={today} update={update}
          choose={groupId => choose({ type: 'rgroups', id: groupId })} /> :
          studentView ? <>
            {type === 'students' && <StudentSearch records={directory.records} choose={setSelected} reload={() => loadStudents(true)}
              status={directory.message || (!directory.updated ? 'Loading students…' : directory.records.length + ' students · Updated ' + new Date(directory.updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))} />}
            {type === 'student' && <button type="button" className="todo-fit" onClick={() => choose({ type: 'students', id: null })}>Search students</button>}
            {student && <><StudentCard student={student} close={type === 'students' ? () => setSelected(null) : undefined} />
              <TaskEntry key={student.id} student={student} state={state} defaults={defaults} add={add} /></>}
            {!student && reference && <><p className="todo-muted">{directory.message || 'Student contact details unavailable.'}</p>
              <TaskEntry key={reference.id} student={reference} state={state} defaults={defaults} add={add} /></>}
          </> : actualView.id === STANDUP_LIST ? null : <TaskEntry key={actualView.type + ':' + actualView.id} state={state} defaults={defaults} add={add} listLocked={actualView.type === 'lists'} />}
        {actualView.type === 'Today' && <>
          <Collection title="Overdue" tasks={past} row={row} action={past.some(task => !task.owner) && <button type="button" onClick={() => update(previous => ({
            ...previous, tasks: previous.tasks.map(task => matchesAssignee(task) && !task.done && task.due && task.due < today ? { ...task, due: today } : task),
          }))}>Move all to today</button>} />
          <Collection title="Due today" tasks={open.filter(task => task.due === today)} row={row} />
          <Collection title="Done today" tasks={done} row={row} />
        </>}
        {type === 'Upcoming' && <Days tasks={open} field="due" row={row} />}
        {type === 'Done' && <>
          {done.some(task => !task.owner) && <div><Confirm key={assigneeFilter} onConfirm={() => update(previous => ({
            ...previous, tasks: previous.tasks.filter(task => !task.done || !matchesAssignee(task)),
          }))}>Clear done tasks</Confirm></div>}
          <Days tasks={done} field="doneAt" row={row} />
        </>}
        {['Anytime', 'lists', 'students', 'student'].includes(type) && <>
          <Collection title={type === 'students' ? 'Open tasks about students' : 'Open tasks'} tasks={open} row={row} />
          <Collection title="Recently done" tasks={actualView.id === STANDUP_LIST ? done : done.slice(0, 15)} row={row} />
        </>}
        {!open.length && !done.length && type !== 'rgroups' && <p className="todo-muted">No tasks in this view.</p>}
      </section>
      <PlannerPanel state={state} today={today} update={update} />
    </div>
    {toast && <div className="todo-toast" role="status">{toast}</div>}
  </div>;
}

export default function TodoPage() {
  const { user } = useAuth();
  return user?.id ? <Planner key={user.id + ':' + user.isAdmin} profile={user.id} isAdmin={user.isAdmin} /> : null;
}
