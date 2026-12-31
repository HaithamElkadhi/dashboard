// The Documents page shown as folders and files.
import { fileKind, formatSize } from './information.js';

export const DOCUMENT_FOLDERS = { Academic: 'Admission', Scholarship: 'Scholarship', Visa: 'Visa' };
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024; // same limit as api/student-documents.js
export const UPLOAD_ACCEPT = '.pdf,.png,.jpg,.jpeg,.webp,.doc,.docx';
/** Pages that open a student folder: its "back" link returns there. */
export const FOLDER_ORIGINS = { admission: ['/admission', 'Admission'], students: ['/prospects', 'Students'] };
export function studentFolderUrl(studentId, { folder, from } = {}) {
  const params = new URLSearchParams({ studentId });
  if (folder) params.set('folder', folder);
  if (from) params.set('from', from);
  return `/operations/documents?${params}`;
}
const TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

/** The type the server expects, read from the name: Windows sometimes gives none for Word files. */
export const uploadType = filename => { const type = fileKind(filename)?.type; return TYPES.has(type) ? type : ''; };

/** Why this file cannot be added, or ''. */
export function uploadProblem(file) {
  if (!uploadType(file.name)) return `${file.name} : format non accepté (PDF, image ou Word).`;
  if (!file.size) return `${file.name} : le fichier est vide.`;
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} : ${formatSize(file.size)}, le maximum est 3 Mo.`;
  return '';
}

const plain = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Files of a folder, or of every folder when none is open, matching the search. By name, like a real folder. */
export function filesIn(documents, folder, query = '') {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return documents.filter(doc => (!folder || doc.source === folder) && words.every(word => plain(`${doc.name} ${doc.files[0]?.filename || ''}`).includes(word)))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
}
/** A small picture of the file, made by Airtable for images and PDFs. */
export const thumbnailOf = file => [file?.thumbnails?.large?.url].find(url => /^https:\/\//i.test(url || '')) || '';
