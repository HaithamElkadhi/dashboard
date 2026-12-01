import { useCallback, useEffect, useState } from 'react';
import {
  saveTicket,
  deleteTicket,
  fetchTasks,
} from '../lib/airtable.js';


export function useTasksData() {
  const [tasks, setTasks] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    setStatus('loading');
    setError(null);
    try {
      const nextTasks = await fetchTasks();
      const now = new Date();
      setTasks(nextTasks);
      setLastUpdated(now);
      setStatus('ready');
    } catch (err) {
      setError(err.message || 'Erreur inconnue');
      setStatus('error');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const saveTicketRecord = useCallback(async (input, recordId, activity) => {
    const saved = await saveTicket(input, recordId, activity);
    setTasks((prev) => recordId ? prev.map((t) => t.id === recordId ? saved : t) : [saved, ...prev]);
    return saved;
  }, []);

  const deleteTicketRecord = useCallback(async (recordId, expected) => {
    const result = await deleteTicket(recordId, expected);
    setTasks(prev => prev.filter(t => t.id !== recordId));
    return result;
  }, []);
  return {
    deleteTicketRecord,
    saveTicketRecord,
    tasks,
    status,
    error,
    lastUpdated,
    refresh: load,
  };
}
