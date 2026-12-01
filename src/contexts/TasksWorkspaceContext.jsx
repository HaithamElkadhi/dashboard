import { createContext, useCallback, useContext, useState } from 'react';
import { useTasksData } from '../hooks/useTasksData.js';

// Legacy workspace data supports Ticketing and stays separate from To do.
const TasksWorkspaceContext = createContext(null);

export function TasksWorkspaceProvider({ children }) {
  const data = useTasksData();
  const [toast, setToast] = useState('');
  const showToast = useCallback((message) => {
    setToast(message);
    setTimeout(() => setToast(''), 4500);
  }, []);
  const hideToast = useCallback(() => setToast(''), []);

  const value = {
    ...data,
    toast,
    showToast,
    hideToast,
  };

  return (
    <TasksWorkspaceContext.Provider value={value}>
      {children}
    </TasksWorkspaceContext.Provider>
  );
}

export function useTasksWorkspace() {
  const ctx = useContext(TasksWorkspaceContext);
  if (!ctx) {
    throw new Error('useTasksWorkspace must be used within TasksWorkspaceProvider');
  }
  return ctx;
}
