// "Information": the JEEXPERT documents shared with the whole team. Created by scripts/setup-information.mjs.
export const INFORMATION_TABLE = 'tblK6YpM8lYZVV3dr';
export const INFORMATION_FILE_FIELD = 'fldtfY7L3ZKPCzNFX';
/** Same limit as an email: every document can be sent. */
export const MAX_DOCUMENT_BYTES = 3 * 1024 * 1024;
export const MAX_NAME = 120, MAX_DESCRIPTION = 1000;

export function formatSize(bytes) {
  return bytes < 1000 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}
export const nameFromFile = filename => filename.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
export const documentUrl = (id, download = false) => `/api/information?file=${encodeURIComponent(id)}${download ? '&download=1' : ''}`;

const plain = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function filterDocuments(documents, query) {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return documents.filter(item => { const text = plain([item.name, item.description, item.filename, item.addedBy].join(' ')); return words.every(word => text.includes(word)); });
}
export async function informationApi(body, signal) {
  const response = await fetch('/api/information', { signal, cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Service indisponible. Réessayez.');
  return result;
}
