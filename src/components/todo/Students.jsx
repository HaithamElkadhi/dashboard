import { useId, useState } from 'react';
import { fieldText, StudentContact, TaskFields } from './controls.jsx';

const quick = ['Call', 'WhatsApp', 'Email', 'Request documents', 'Check application', 'Book consultation', 'Follow up'];

export function TaskEntry({ state, defaults, add, student, listLocked = false }) {
  const [values, setValues] = useState({});
  const value = { ...defaults, title: student ? 'Follow up with ' + student.name : '', notes: '', ...values };
  const change = patch => setValues(previous => ({ ...previous, ...patch }));
  return <form className="todo-card todo-stack" onSubmit={event => {
    event.preventDefault();
    if (!value.title.trim()) return;
    add({ ...value, title: value.title.trim(), ...(student && { prospect: { id: student.id, name: student.name, pid: student.pid } }) });
    setValues({ title: student ? 'Follow up with ' + student.name : '', listId: value.listId, due: value.due });
  }}>
    {student && <div className="todo-inline">{quick.map(title => <button key={title} type="button"
      onClick={() => change({ title: title + (title === 'Follow up' ? ' with ' : ' ') + student.name })}>{title}</button>)}</div>}
    <div className="todo-add-line">
      <input aria-label="Task title" placeholder="Add a task…" value={value.title} onChange={event => change({ title: event.target.value })} required />
      <button className="todo-primary" type="submit">{student ? 'Add task for ' + student.name.split(' ')[0] : 'Add task'}</button>
    </div>
    <TaskFields value={value} state={state} change={change} hideList={listLocked} />
    {student && <label>Notes<textarea value={value.notes} onChange={event => change({ notes: event.target.value })} /></label>}
  </form>;
}

export function StudentSearch({ records, status, reload, choose }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(-1);
  const matches = records.filter(record => [record.name, record.pid, record.email, record.phone].some(value =>
    fieldText(value).toLowerCase().includes(query.trim().toLowerCase()))).slice(0, 50);
  function select(record) {
    setExpanded(false);
    setQuery('');
    setIndex(-1);
    choose(record.id);
  }
  return <section className="todo-card todo-stack">
    <div className="todo-inline todo-spread"><p role="status" className="todo-muted">{status}</p>
      <button type="button" onClick={reload}>Refresh</button></div>
    <div className="todo-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false); }}>
      <input role="combobox" aria-label="Search students" aria-autocomplete="list" aria-expanded={expanded}
        aria-controls={expanded ? id : undefined} aria-activedescendant={expanded && matches[index] ? id + '-' + index : undefined}
        value={query} placeholder="Search by name, Prospect ID, email or phone"
        onFocus={() => setExpanded(true)} onChange={event => { setExpanded(true); setIndex(-1); setQuery(event.target.value); }}
        onKeyDown={event => {
          if (event.key === 'Escape') { setExpanded(false); return; }
          if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault();
            setExpanded(true);
            setIndex(Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
          } else if (event.key === 'Enter' && expanded && matches[index]) select(matches[index]);
        }} />
      {expanded && <div id={id} role="listbox" className="todo-search-results">
        {matches.map((record, row) => <div key={record.id} id={id + '-' + row} role="option" aria-selected={row === index}
          onMouseDown={event => event.preventDefault()} onClick={() => select(record)}>
          <strong>{record.name || record.pid}</strong><small>{[record.pid, fieldText(record.situation), fieldText(record.country)].filter(Boolean).join(' · ')}</small>
        </div>)}
        {!matches.length && <p>No matching students.</p>}
      </div>}
    </div>
  </section>;
}

export function StudentCard({ student, close }) {
  const details = [['Status', student.status], ['Sales rep', student.representative], ['Interest', student.interest], ['Last contact', student.lastContact], ['Country', student.country]];
  const situations = Array.isArray(student.situation) ? student.situation : [student.situation];
  return <section className="todo-card todo-stack">
    <div className="todo-inline todo-spread"><strong>{student.name} · {student.pid}</strong>
      {close && <button type="button" aria-label="Pick another student" onClick={close}>×</button>}</div>
    <div className="todo-chips">{situations.filter(Boolean).map(situation => <small key={fieldText(situation)} data-situation={fieldText(situation)}>{fieldText(situation)}</small>)}</div>
    <StudentContact student={student} />
    <dl className="todo-fields">{details.filter(([, value]) => fieldText(value)).map(([label, value]) => <div key={label}>
      <dt className="todo-muted">{label}</dt><dd>{fieldText(value)}</dd>
    </div>)}</dl>
  </section>;
}
