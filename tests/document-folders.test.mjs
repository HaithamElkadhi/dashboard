import test from 'node:test';
import assert from 'node:assert/strict';
import { filesIn, studentFolderUrl, thumbnailOf, uploadProblem, uploadType } from '../src/lib/documentFolders.js';

const doc = (source, name, filename) => ({ source, name, files: filename ? [{ filename }] : [] });
test('a folder lists its own files by name; a search from the top looks in every folder', () => {
  const documents = [doc('Visa', 'Relevé 10', 'r10.pdf'), doc('Visa', 'Relevé 2', 'r2.pdf'), doc('Academic', 'Diplôme', 'releve-bac.pdf'), doc('Academic', 'Passeport')];
  assert.deepEqual(filesIn(documents, 'Visa').map(item => item.name), ['Relevé 2', 'Relevé 10']);
  assert.deepEqual(filesIn(documents, '', 'releve').map(item => item.name), ['Diplôme', 'Relevé 2', 'Relevé 10']);
  assert.deepEqual(filesIn(documents, 'Academic', 'passeport').length, 1);
});
test('only files the server accepts are sent', () => {
  assert.equal(uploadProblem({ name: 'cv.PDF', size: 10 }), '');
  assert.match(uploadType('lettre.docx'), /wordprocessingml/);
  assert.match(uploadProblem({ name: 'notes.xlsx', size: 10 }), /format/);
  assert.match(uploadProblem({ name: 'scan.pdf', size: 4 * 1024 * 1024 }), /3 Mo/);
  assert.match(uploadProblem({ name: 'vide.pdf', size: 0 }), /vide/);
});
test('thumbnails are shown only from a secure address', () => {
  assert.equal(thumbnailOf({ thumbnails: { large: { url: 'https://example.com/a.png' } } }), 'https://example.com/a.png');
  assert.equal(thumbnailOf({ thumbnails: { large: { url: 'javascript:alert(1)' } } }), '');
  assert.equal(thumbnailOf(undefined), '');
});
test('the address of a student folder says which folder to open and where to go back', () => {
  assert.equal(studentFolderUrl('recA'), '/operations/documents?studentId=recA');
  assert.equal(studentFolderUrl('recA', { folder: 'Academic', from: 'admission' }), '/operations/documents?studentId=recA&folder=Academic&from=admission');
});
