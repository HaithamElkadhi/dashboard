export async function checkUniversitalyVisa(account, signal) {
  if (!account.mailUser?.trim() || !account.password) {
    return 'Identifiants Universitaly incomplets.';
  }
  try {
    const response = await fetch('/api/universitaly-visa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: account.mailUser, password: account.password }),
      signal,
    });
    const result = await response.json();
    return (response.ok ? result.status : result.error) || 'Vérification indisponible.';
  } catch {
    return 'Vérification indisponible. Réessayez.';
  }
}

export async function checkStudentsInOrder(students, { signal, onStudent, onResult }) {
  const checkedAccounts = new Map();
  for (const student of students) {
    if (signal.aborted) return;
    onStudent(student);
    const outcomes = [];
    for (const account of student.accounts) {
      if (signal.aborted) return;
      if (!checkedAccounts.has(account.id)) {
        checkedAccounts.set(account.id, await checkUniversitalyVisa(account, signal));
      }
      outcomes.push({ id: account.id, username: account.mailUser, status: checkedAccounts.get(account.id) });
    }
    if (signal.aborted) return;
    onResult({ id: student.id, fullName: student.fullName, outcomes });
  }
}
export function getVisaBadge(line) {
  const status = line.split(' — ').at(-1).trim();
  if (/^(?:statut|esito|status|stato|résultat)\s*:/i.test(status)) {
    return getVisaBadge(status.slice(status.indexOf(':') + 1));
  }
  if (/\b(?:visto|visa)\b.*\b(?:rilasciato|issued|granted)\b/i.test(status)) {
    return { label: 'Délivré', color: 'bg-emerald-100 text-emerald-800' };
  }
  if (/\b(?:visto|visa)\b.*\b(?:negato|rifiutato|refused|denied)\b/i.test(status)) {
    return { label: 'Refusé', color: 'bg-red-100 text-red-800' };
  }
  if (/^identifiants/i.test(status)) return { label: 'Identifiants', color: 'bg-orange-100 text-orange-800' };
  if (/^délai|^timeout/i.test(status)) return { label: 'Timeout', color: 'bg-orange-100 text-orange-800' };
  if (/^captcha/i.test(status)) return { label: 'CAPTCHA', color: 'bg-orange-100 text-orange-800' };
  if (/^statut non vérifié/i.test(status)) return { label: 'Indéterminé', color: 'bg-amber-100 text-amber-800' };
  return { label: 'Erreur', color: 'bg-slate-100 text-slate-800' };
}

