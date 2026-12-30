import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.jsx';
import { bookingAgent, defaultAgentId, indexLeadAgents, leadAgent } from '../lib/bookings/agents.js';

async function read(name) {
  const response = await fetch(`/api/facebook-ads?${name}`, { cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Impossible de charger les agents.');
  return data[name];
}

/** The team and the agents of the CRM leads, to know and choose who a booking or a commission is for. */
export function useBookingAgents({ enabled = true } = {}) {
  const { user } = useAuth();
  const [data, setData] = useState({ users: [], agents: [] });
  const [status, setStatus] = useState('loading');
  const pending = useRef(null);
  const load = useCallback(() => {
    setStatus('loading');
    const run = Promise.all([read('users'), read('agents')]).then(([users, agents]) => ({ users, agents }));
    pending.current = run;
    run.then(next => { if (pending.current === run) { setData(next); setStatus('ready'); } })
      .catch(() => { if (pending.current === run) setStatus('error'); });
    return run;
  }, []);
  useEffect(() => { if (enabled) load(); return () => { pending.current = null; }; }, [enabled, load]);
  const index = useMemo(() => indexLeadAgents(data.agents), [data]);
  return {
    me: user, users: data.users, status, reload: load,
    agentOf: useCallback(booking => bookingAgent(booking, index), [index]),
    leadAgentOf: useCallback(booking => leadAgent(booking, index), [index]),
    defaultFor: useCallback(draft => defaultAgentId(draft, index, data.users, user), [index, data, user]),
    /** Same as defaultFor, once the lists have arrived. Throws when they cannot be read. */
    resolveDefault: async draft => { const next = await (pending.current || load()); return defaultAgentId(draft, indexLeadAgents(next.agents), next.users, user); },
  };
}
