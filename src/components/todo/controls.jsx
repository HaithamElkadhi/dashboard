import { STANDUP_LIST } from '../../lib/standup.js';
import { useState } from 'react';
import { formatDay, uid } from './model.js';

export function Confirm({ children, prompt = 'Click again to confirm', onConfirm }) {
  const [armed, setArmed] = useState(false);
  return <button type="button" className="todo-danger" onBlur={() => setArmed(false)} onClick={() => {
    if (armed) { setArmed(false); onConfirm(); }
    else setArmed(true);
  }}>{armed ? prompt : children}</button>;
}

export function TaskFields({ value, change, state, clearDate = false, hideList = false }) {
  return <div className="todo-fields">
    <label>Assigned to<select value={value.assignee || ''} onChange={e => change({ assignee: e.target.value || null })}>
      <option value="">Me</option>{state.assignmentUsers.map(item => <option key={item.id} value={item.id}>{item.displayName} ({item.username})</option>)}
      {value.assignee && !state.assignmentUsers.some(user => user.id === value.assignee) && <option value={value.assignee}>{value.assignee === state.profile ? 'Me' : 'Unavailable user'}</option>}
    </select>{state.usersError && <small>Could not load dashboard users.</small>}</label>
    {!hideList && value.listId !== STANDUP_LIST && <label>List<select value={value.listId || ''} onChange={e => change({ listId: e.target.value || null })}>
      <option value="">No list</option>{state.lists.filter(item => item.id !== STANDUP_LIST).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>}
    {Object.hasOwn(value, 'due') && <label>Date<span className="todo-inline">
      <input type="date" value={value.due || ''} onChange={e => change({ due: e.target.value || null, repeatDay: undefined })} />
      {clearDate && value.due && <button type="button" onClick={() => change({ due: null, repeatDay: undefined })}>Clear</button>}
    </span></label>}
    <label>Priority<select value={value.pri} onChange={e => change({ pri: Number(e.target.value) })}>
      {['None', 'Low', 'Medium', 'High'].map((name, index) => <option key={name} value={index}>{name}</option>)}
    </select></label>
  </div>;
}

export function Steps({ items, change, checkable = false }) {
  const [text, setText] = useState('');
  function add() {
    if (!text.trim()) return;
    change([...items, { id: uid(), t: text.trim(), ...(checkable && { d: false }) }]);
    setText('');
  }
  function edit(id, patch) { change(items.map(item => item.id === id ? { ...item, ...patch } : item)); }
  return <div className="todo-stack">
    {items.map(item => <div key={item.id} className="todo-inline">
      {checkable && <input type="checkbox" aria-label={'Complete ' + item.t} checked={item.d} onChange={e => edit(item.id, { d: e.target.checked })} />}
      <input aria-label={checkable ? 'Step text' : 'Routine task text'} value={item.t} onChange={e => edit(item.id, { t: e.target.value })} />
      <button type="button" aria-label={'Remove ' + item.t} onClick={() => change(items.filter(entry => entry.id !== item.id))}>×</button>
    </div>)}
    <div className="todo-inline">
      <input aria-label={checkable ? 'New step' : 'New routine task'} placeholder={checkable ? 'Add a step' : 'Add a routine task'} value={text} onChange={event => setText(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          add();
        }
      }} />
      <button type="button" disabled={!text.trim()} onClick={add}>{checkable ? 'Add step' : 'Add routine task'}</button>
    </div>
  </div>;
}

export const fieldText = value => Array.isArray(value) ? value.map(fieldText).join(', ') : typeof value === 'object' && value ? value.name || value.email || '' : String(value ?? '');

export function StudentContact({ student }) {
  const whatsapp = /^https:\/\//i.test(student.whatsapp || '') ? student.whatsapp : '';
  return <div className="todo-inline todo-muted">
    {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>}
    {student.phone && <span>{fieldText(student.phone)}</span>}
    {student.email && <span>{fieldText(student.email)}</span>}
  </div>;
}

export function TaskRow({ task, state, today, editor, setEditor, change, toggle, toggleDisabled, remove, student, openStudents }) {
  const list = state.lists.find(item => item.id === task.listId);
  const person = state.users.find(item => item.id === task.assignee);
  return <article className="todo-task">
    <div className="todo-task-line">
      <label className="todo-check-target">
        <input className={'todo-check todo-priority-' + task.pri} aria-label={(task.done ? 'Reopen ' : 'Complete ') + task.title} type="checkbox" checked={task.done} onChange={toggle} disabled={toggleDisabled} />
      </label>
      <button type="button" className="todo-task-title" aria-expanded={editor} onClick={() => setEditor(!editor)}>
        <span className={task.done ? 'todo-checked' : ''}>{task.title}</span>
        <span className="todo-chips">
          {task.due && <small className={!task.done && task.due < today ? 'todo-danger' : ''}>{formatDay(task.due)}</small>}
          {list && <small><i style={{ background: list.color }} />{list.name}</small>}
          {task.assignee && <small>{task.assignee === state.profile ? 'Me' : person?.displayName || 'Unavailable user'}</small>}
          {task.prospect && <small>{task.prospect.name} {task.prospect.pid}</small>}
          {task.routine && <small>↻ Routine</small>}
          {task.repeat && <small>↻ {task.repeat}</small>}
          {task.subs.length > 0 && <small>{task.subs.filter(item => item.d).length}/{task.subs.length} steps</small>}
        </span>
      </button>
    </div>
    {editor && task.owner && <div className="todo-editor todo-stack">
      {task.notes && <p className="whitespace-pre-wrap">{task.notes}</p>}
      {task.subs.map(step => <label key={step.id} className="todo-inline"><input type="checkbox" checked={step.d} disabled />{step.t}</label>)}
      <button type="button" className="todo-fit" onClick={() => setEditor(false)}>Close</button>
    </div>}
    {editor && !task.owner && <div className="todo-editor todo-stack" onKeyDown={event => { if (event.key === 'Escape') setEditor(false); }}>
      <label>Title<input value={task.title} onChange={e => change({ title: e.target.value })} /></label>
      <label>Notes<textarea value={task.notes} onChange={e => change({ notes: e.target.value })} /></label>
      <TaskFields value={task} change={change} state={state} clearDate />
      <label>Repeat<select value={task.repeat} onChange={e => change({ repeat: e.target.value, repeatDay: undefined })}>
        {['Never', 'Every day', 'Weekdays', 'Every week', 'Every month'].map((text, index) =>
          <option key={text} value={['', 'daily', 'weekdays', 'weekly', 'monthly'][index]}>{text}</option>)}
      </select></label>
      <div className="todo-stack"><strong>Steps</strong><Steps checkable items={task.subs} change={subs => change({ subs })} /></div>
      {task.prospect && <section><strong>{task.prospect.name} · {task.prospect.pid}</strong>
        {student ? <StudentContact student={student} /> : <button type="button" onClick={openStudents}>Look up contact details</button>}
      </section>}
      <div className="todo-inline"><Confirm onConfirm={remove}>Delete</Confirm><button type="button" onClick={() => setEditor(false)}>Close</button></div>
    </div>}
  </article>;
}
