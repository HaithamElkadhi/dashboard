import { useEffect, useRef, useState } from 'react';
import { clean, day, emptyState, generateDueRoutines, isTyping, removeLegacyPeople } from './model.js';

export function usePlanner(profile, isTodayView, isAdmin) {
  const key = 'jeexpert:todo:' + profile + (isAdmin ? '' : ':own');
  const [backup] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  });
  const [state, setState] = useState(() => backup?.state?.v === 1 ? removeLegacyPeople(backup.state) : emptyState());
  const [today, setToday] = useState(day);
  const [ready, setReady] = useState(false);
  const [remoteVersion, setRemoteVersion] = useState(0);
  const [status, setStatus] = useState('Connecting…');
  const current = useRef(state);
  const revision = useRef(backup?.revision ?? 0);
  const baseline = useRef(backup?.base ?? (state.updated === revision.current ? state : null));
  const online = useRef(false);
  const busy = useRef(false);
  const timer = useRef(null);
  const mounted = useRef(false);
  const deferred = useRef(null);
  const controller = useRef(null);
  const dirty = () => current.current.updated > revision.current;

  function display(next) {
    current.current = next;
    setState(next);
    try { localStorage.setItem(key, JSON.stringify({ state: next, revision: revision.current, base: baseline.current })); } catch { /* Online save is still available. */ }
  }

  function rebase(remote) {
    const base = baseline.current;
    if (!remote || !base) return false;
    const latest = current.current;
    const oldTasks = new Map(base.tasks.map(task => [task.id, task]));
    const remoteTasks = new Map(remote.tasks.map(task => [task.id, task]));
    const tasks = latest.tasks.map(task => {
      const before = oldTasks.get(task.id);
      const after = remoteTasks.get(task.id);
      if (!before || !after || task.done !== before.done || task.doneAt !== before.doneAt) return task;
      return { ...task, done: after.done, doneAt: after.doneAt,
        repeat: task.repeat === before.repeat ? after.repeat : task.repeat };
    });
    const localIds = new Set(tasks.map(task => task.id));
    tasks.push(...remote.tasks.filter(task => !oldTasks.has(task.id) && !localIds.has(task.id)));
    const log = { ...remote.log };
    for (const date of new Set([...Object.keys(base.log), ...Object.keys(latest.log)])) {
      const delta = (latest.log[date] || 0) - (base.log[date] || 0);
      if (delta) log[date] = Math.max(0, (log[date] || 0) + delta);
    }
    revision.current = remote.updated;
    baseline.current = remote;
    display({ ...latest, tasks, log, updated: Math.max(Date.now(), latest.updated, remote.updated + 1) });
    schedule();
    return true;
  }

  function accept(remote, force = false) {
    if (!remote && !force) return;
    if (isTyping()) {
      deferred.current = { remote, force };
      return;
    }
    deferred.current = null;
    revision.current = remote?.updated ?? 0;
    baseline.current = remote;
    display(clean(removeLegacyPeople(remote ?? emptyState()), day()));
    setRemoteVersion(version => version + 1);
    setReady(true);
    setStatus('All changes saved');
  }

  function schedule() {
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 700);
  }

  async function save() {
    if (!online.current || busy.current || !dirty() || !mounted.current) return;
    busy.current = true;
    const snapshot = current.current;
    setStatus('Saving…');
    try {
      const response = await fetch('/api/todo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: snapshot, expected: revision.current }), signal: controller.current.signal,
      });
      const result = await response.json();
      if (!mounted.current) return;
      if (response.status === 409) {
        if (rebase(result.state)) return;
        if ((result.state?.updated ?? 0) >= current.current.updated) accept(result.state, true);
        else {
          revision.current = result.state?.updated ?? 0;
          setStatus('Saving…');
          schedule();
        }
      } else {
        if (!response.ok) throw new Error(result.error);
        revision.current = snapshot.updated;
        baseline.current = snapshot;
        display(current.current);
        setStatus(dirty() ? 'Saving…' : 'All changes saved');
        if (dirty()) schedule();
      }
    } catch {
      if (mounted.current) setStatus('Saving in this browser only');
    } finally { busy.current = false; }
  }

  function update(transform) {
    const previous = current.current;
    const next = transform(previous);
    if (next === previous) return;
    display({ ...next, updated: Math.max(Date.now(), previous.updated + 1, revision.current + 1) });
    if (online.current) {
      setStatus('Saving…');
      schedule();
    } else setStatus('Saving in this browser only');
  }

  useEffect(() => {
    mounted.current = true;
    controller.current = new AbortController();
    const signal = controller.current.signal;
    let fetching = false;
    async function sync() {
      if (signal.aborted || fetching || busy.current) return;
      fetching = true;
      try {
        const response = await fetch('/api/todo', { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
        if (!response.ok) throw new Error('Can’t connect');
        const { state: remote } = await response.json();
        if (signal.aborted || busy.current) return;
        online.current = true;
        const remoteTime = remote?.updated ?? 0;
        if (dirty() && remoteTime > revision.current && rebase(remote)) return;
        if (remoteTime > current.current.updated) accept(remote);
        else {
          revision.current = remoteTime;
          baseline.current = remote;
          if (dirty()) schedule();
          else setStatus('All changes saved');
        }
      } catch {
        if (!signal.aborted) setStatus('Saving in this browser only');
      } finally {
        fetching = false;
        if (!signal.aborted && !deferred.current) setReady(true);
      }
    }
    function checkDay() {
      if (!isTyping()) setToday(day());
    }
    function onFocusOut() {
      queueMicrotask(() => {
        if (signal.aborted || isTyping()) return;
        if (deferred.current) {
          const pending = deferred.current;
          if (pending.force || pending.remote?.updated > current.current.updated) accept(pending.remote, pending.force);
          else {
            deferred.current = null;
            setReady(true);
          }
        }
        checkDay();
      });
    }
    function onVisible() {
      if (document.visibilityState === 'visible') {
        checkDay();
        sync();
      }
    }
    sync();
    const polling = setInterval(() => { if (!document.hidden) sync(); }, 30000);
    const rollover = setInterval(checkDay, 60000);
    document.addEventListener('visibilitychange', onVisible);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      mounted.current = false;
      controller.current.abort();
      clearTimeout(timer.current);
      clearInterval(polling);
      clearInterval(rollover);
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, [key]);

  useEffect(() => {
    if (!ready || deferred.current) return;
    const cleaned = clean(current.current, today);
    if (cleaned !== current.current) display(cleaned);
    update(previous => generateDueRoutines(previous, today));
  }, [ready, today, remoteVersion, isTodayView]);

  return { state, today, status, update };
}
