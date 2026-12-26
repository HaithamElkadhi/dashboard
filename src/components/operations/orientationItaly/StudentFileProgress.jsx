// Completion of the student file, same percentage as Orientation — Italy.
export default function StudentFileProgress({ completion }) {
  const { pct, missing, hasScore } = completion;
  const todo = hasScore ? missing : [...missing, 'Diploma average'];
  return (
    <div>
      <div className="flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-sm font-semibold tabular-nums text-text-strong">{pct}%</span>
      </div>
      {todo.length > 0 && <p className="mt-1.5 text-xs text-text-muted">Missing: {todo.join(', ')}</p>}
    </div>
  );
}
