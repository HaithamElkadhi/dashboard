export async function universitiesApi(body, signal) {
  let response, data;
  try {
    response = await fetch('/api/universities', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { signal, cache: 'no-store' });
    data = await response.json();
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error(body ? 'Le serveur ne répond pas. Vérifiez votre connexion puis réessayez.' : 'Le répertoire est indisponible.');
  }
  if (!response.ok) throw Object.assign(new Error(data.error || 'Service indisponible.'), { status: response.status });
  return data;
}
