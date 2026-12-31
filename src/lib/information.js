// "Information": the JEEXPERT documents shared with the whole team. Created by scripts/setup-information.mjs.
export const INFORMATION_TABLE = 'tblK6YpM8lYZVV3dr';
export const INFORMATION_FILE_FIELD = 'fldtfY7L3ZKPCzNFX';
/** Same limit as an email: every document can be sent. */
export const MAX_DOCUMENT_BYTES = 3 * 1024 * 1024;
export const MAX_NAME = 120, MAX_DESCRIPTION = 1000;

const OFFICE = 'application/vnd.openxmlformats-officedocument.';
const ZIP = '504b0304', OLE = 'd0cf11e0a1b11ae1';
// `start`: first bytes (hex) every real file of that kind has. `view`: a browser shows it by itself, without risk.
// Never add html, svg, programs or Office files with macros.
const KINDS = {
  pdf: { label: 'PDF', badge: 'PDF', color: '#B91C1C', type: 'application/pdf', start: '255044462d', view: true },
  docx: { label: 'Word', badge: 'DOC', color: '#1D4ED8', type: `${OFFICE}wordprocessingml.document`, start: ZIP },
  doc: { label: 'Word', badge: 'DOC', color: '#1D4ED8', type: 'application/msword', start: OLE },
  xlsx: { label: 'Excel', badge: 'XLS', color: '#15803D', type: `${OFFICE}spreadsheetml.sheet`, start: ZIP },
  xls: { label: 'Excel', badge: 'XLS', color: '#15803D', type: 'application/vnd.ms-excel', start: OLE },
  csv: { label: 'CSV', badge: 'CSV', color: '#15803D', type: 'text/csv; charset=utf-8' },
  pptx: { label: 'PowerPoint', badge: 'PPT', color: '#C2410C', type: `${OFFICE}presentationml.presentation`, start: ZIP },
  ppt: { label: 'PowerPoint', badge: 'PPT', color: '#C2410C', type: 'application/vnd.ms-powerpoint', start: OLE },
  jpg: { label: 'Image', badge: 'JPG', color: '#7E22CE', type: 'image/jpeg', start: 'ffd8ff', view: true },
  jpeg: { label: 'Image', badge: 'JPG', color: '#7E22CE', type: 'image/jpeg', start: 'ffd8ff', view: true },
  png: { label: 'Image', badge: 'PNG', color: '#7E22CE', type: 'image/png', start: '89504e470d0a1a0a', view: true },
  webp: { label: 'Image', badge: 'IMG', color: '#7E22CE', type: 'image/webp', start: '52494646', view: true },
  gif: { label: 'Image', badge: 'GIF', color: '#7E22CE', type: 'image/gif', start: '47494638', view: true },
  txt: { label: 'Texte', badge: 'TXT', color: '#475569', type: 'text/plain; charset=utf-8', view: true },
  zip: { label: 'ZIP', badge: 'ZIP', color: '#A16207', type: 'application/zip', start: ZIP },
};
export const ACCEPTED_FILES = Object.keys(KINDS).map(extension => `.${extension}`).join(',');
export const ACCEPTED_TEXT = 'PDF, Word, Excel, PowerPoint, images, texte, CSV ou ZIP';
export function fileKind(filename) {
  const extension = /\.([a-z0-9]+)$/i.exec(filename || '')?.[1].toLowerCase();
  return Object.hasOwn(KINDS, extension || '') ? KINDS[extension] : undefined;
}

export function formatSize(bytes) {
  return bytes < 1000 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}
export const nameFromFile = filename => (fileKind(filename) ? filename.replace(/\.[^.]+$/, '') : filename).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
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
