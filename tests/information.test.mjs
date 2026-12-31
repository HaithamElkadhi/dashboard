import test from 'node:test';
import assert from 'node:assert/strict';
import { operationHandlers } from '../api/operations.js';
import proxy from '../api/proxy.js';
import { BASE_ID } from '../src/lib/config.js';
import { validateMailInput } from '../src/lib/mailing.js';
import { composeWithDocument } from '../src/lib/mailingCompose.js';
import { INFORMATION_TABLE, INFORMATION_FILE_FIELD, MAX_DOCUMENT_BYTES, fileKind, filterDocuments, formatSize, nameFromFile } from '../src/lib/information.js';
import { commercialPath } from '../src/lib/commercialAccess.js';

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AIRTABLE_API_KEY: 'test', RESEND_API_KEY: 'test', RESEND_FROM: 'Team <team@example.com>', NODE_ENV: 'production', APP_ORIGIN: 'https://dashboard.example' };
const PDF = Buffer.from('%PDF-1.7 test');
const URL_PDF = 'https://v5.airtableusercontent.com/doc';
const doc = (id, owner, extra = {}) => ({ id, createdTime: '2026-12-31T09:00:00.000Z', fields: { Name: `Doc ${id}`, Description: 'Texte', 'Added By': 'Nada', 'Added By ID': owner, File: [{ id: 'att1', filename: 'Brochure été.pdf', size: PDF.length, type: 'application/pdf', url: URL_PDF }], ...extra } });

function mock({ role = 'Editor', uploadFails = false, fileUrl = URL_PDF, filename = 'Brochure été.pdf' } = {}) {
  const calls = [];
  const store = { recMine: doc('recMine', 'recUser'), recOther: doc('recOther', 'recSomebody'), recEmpty: doc('recEmpty', 'recUser', { File: undefined }) };
  store.recOther.createdTime = '2026-12-31T10:00:00.000Z';
  for (const record of Object.values(store)) if (record.fields.File) Object.assign(record.fields.File[0], { url: fileUrl, filename });
  globalThis.fetch = async (url, init = {}) => {
    url = String(url); const method = init.method || 'GET'; calls.push({ url, method, body: init.body });
    const ok = body => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) });
    const fail = status => ({ ok: false, status, headers: new Headers(), json: async () => ({}), text: async () => '{}' });
    if (url.includes('tblJ85bJE0loqwNvU')) return ok({ records: [{ id: 'recSession', fields: { user: ['recUser'], expires_at: new Date(Date.now() + 60000).toISOString() } }] });
    if (url.endsWith('/recUser')) return ok({ id: 'recUser', fields: { username: 'amal', display_name: 'Amal', role, is_active: true } });
    if (url === fileUrl) return new Response(PDF);
    if (url.includes('content.airtable.com')) { if (uploadFails) return fail(500); store.recNew.fields.File = doc('x').fields.File; return ok({}); }
    if (url.includes('api.resend.com')) return ok({ id: 'provider-id' });
    if (url.includes(INFORMATION_TABLE)) {
      const id = url.match(/\/(rec\w+)$/)?.[1];
      if (method === 'POST') { store.recNew = { id: 'recNew', createdTime: '2026-12-31T11:00:00.000Z', fields: JSON.parse(init.body).fields }; return ok(store.recNew); }
      if (id && !store[id]) return fail(404);
      if (method === 'DELETE') { delete store[id]; return ok({ deleted: true }); }
      if (method === 'PATCH') { Object.assign(store[id].fields, JSON.parse(init.body).fields); return ok(store[id]); }
      return ok(id ? store[id] : { records: Object.values(store) });
    }
    return ok({ records: [] });
  };
  return calls;
}
async function call(handler, method, url, body) {
  const headers = { host: 'dashboard.example', origin: 'https://dashboard.example', cookie: `jeexpert_session=${'ab'.repeat(32)}` };
  const response = { code: 200, headers: {}, setHeader(key, value) { this.headers[key.toLowerCase()] = value; }, status(code) { this.code = code; return this; }, json(value) { this.body = value; }, send(value) { this.body = value; }, end(value) { this.body = value; } };
  await handler({ method, url, headers, body }, response, env);
  return response;
}
const info = (method, body, query = '') => call(operationHandlers.information, method, `/api/information${query}`, body);
const add = (patch = {}) => info('POST', { action: 'add', name: ' Brochure ', description: ' Nos services ', filename: 'Brochure.pdf', content: PDF.toString('base64'), ...patch });
const writes = calls => calls.filter(item => item.method !== 'GET' && !item.url.includes('tblJ85bJE0loqwNvU'));

test('lists newest first, with who, when and size, without private links or unfinished uploads', async () => {
  mock();
  const { body, code } = await info('GET');
  assert.equal(code, 200);
  assert.deepEqual(body.documents.map(item => item.id), ['recOther', 'recMine']);
  assert.deepEqual(body.documents[1], { id: 'recMine', name: 'Doc recMine', description: 'Texte', filename: 'Brochure été.pdf', size: PDF.length, addedBy: 'Nada', addedAt: '2026-12-31T09:00:00.000Z', canEdit: true });
  assert.equal(body.documents[0].canEdit, false);
  assert.equal(body.canAdd, true);
  assert.ok(!JSON.stringify(body).includes('airtableusercontent'));
});

test('every role reads; only Admin and Editor add', async () => {
  for (const [role, allowed] of [['Admin', true], ['Editor', true], ['Commercial', false], ['View', false]]) {
    let calls = mock({ role });
    const list = await info('GET');
    assert.equal(list.code, 200, role); assert.equal(list.body.canAdd, allowed, role);
    assert.equal((await info('GET', null, '?file=recMine')).code, 200, role);
    calls = mock({ role });
    assert.equal((await add()).code, allowed ? 200 : 403, role);
    if (!allowed) assert.equal(writes(calls).length, 0, role);
  }
});

test('adding stores the text, the author from the session and the file', async () => {
  const calls = mock();
  const { body } = await add({ addedBy: 'Somebody else' });
  assert.deepEqual(JSON.parse(writes(calls)[0].body).fields, { Name: 'Brochure', Description: 'Nos services', 'Added By': 'Amal', 'Added By ID': 'recUser' });
  const upload = calls.find(item => item.url.includes('content.airtable.com'));
  assert.ok(upload.url.endsWith(`/recNew/${INFORMATION_FILE_FIELD}/uploadAttachment`));
  assert.equal(JSON.parse(upload.body).contentType, 'application/pdf');
  assert.equal(body.document.id, 'recNew');
  assert.equal(body.document.canEdit, true);
});

test('refuses a missing name, a wrong or unsafe file, and more than 3 MB', async () => {
  const calls = mock();
  const big = Buffer.concat([PDF, Buffer.alloc(MAX_DOCUMENT_BYTES)]).toString('base64');
  for (const patch of [{ name: ' ' }, { name: 'a'.repeat(121) }, { description: 'a'.repeat(1001) }, { description: 5 }, { content: Buffer.from('<html>').toString('base64') }, { content: 'pas du base64' }, { content: '' }, { content: big }, { filename: '../a.pdf' }, { filename: 'a.exe' }, { filename: 'a.html' }, { filename: 'a.svg' }, { filename: 'a.docm' }, { filename: 'a' }, { filename: 'a.docx' }, { filename: 'a.png' }, { filename: 'a.txt', content: Buffer.from('a\0b').toString('base64') }]) assert.equal((await add(patch)).code, 400, JSON.stringify(patch).slice(0, 60));
  assert.equal(writes(calls).length, 0);
});

const ZIP = 'PK\x03\x04rest', OLE = '\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1rest';
const SAMPLES = [['a.docx', ZIP], ['a.doc', OLE], ['a.xlsx', ZIP], ['a.xls', OLE], ['a.pptx', ZIP], ['a.ppt', OLE], ['a.zip', ZIP], ['a.PNG', '\x89PNG\r\n\x1A\nrest'], ['a.jpg', '\xFF\xD8\xFFrest'], ['a.jpeg', '\xFF\xD8\xFFrest'], ['a.webp', 'RIFF1234WEBPrest'], ['a.gif', 'GIF89arest'], ['a.txt', 'Bonjour'], ['a.csv', 'a;b']];
test('Word, Excel, PowerPoint, images, text and ZIP are accepted when the content matches the extension', async () => {
  for (const [filename, start] of SAMPLES) {
    const calls = mock();
    const { code, body } = await add({ filename, content: Buffer.from(start, 'latin1').toString('base64') });
    assert.equal(code, 200, `${filename} ${body.error}`);
    assert.equal(JSON.parse(calls.find(item => item.url.includes('content.airtable.com')).body).contentType, fileKind(filename).type);
  }
});

test('only what a browser shows safely opens in it; the rest is always downloaded', async () => {
  for (const [filename, type, place] of [['a.png', 'image/png', 'inline'], ['a.txt', 'text/plain; charset=utf-8', 'inline'], ['a.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'attachment'], ['a.zip', 'application/zip', 'attachment'], ['a.html', 'application/octet-stream', 'attachment'], ['a.svg', 'application/octet-stream', 'attachment']]) {
    mock({ filename });
    const { headers } = await info('GET', null, '?file=recMine');
    assert.equal(headers['content-type'], type); assert.ok(headers['content-disposition'].startsWith(place), filename);
  }
});

test('a failed upload leaves no empty document behind', async () => {
  const calls = mock({ uploadFails: true });
  const { code, body } = await add();
  assert.equal(code, 503); assert.match(body.error, /pas été ajouté/);
  assert.ok(calls.some(item => item.method === 'DELETE' && item.url.endsWith('/recNew')));
});

test('an Editor changes and deletes only their own documents, an Admin all of them', async () => {
  for (const [role, id, code] of [['Editor', 'recMine', 200], ['Editor', 'recOther', 403], ['Admin', 'recOther', 200], ['Commercial', 'recMine', 403], ['View', 'recMine', 403]]) {
    for (const body of [{ action: 'update', id, name: 'Nouveau', description: '' }, { action: 'delete', id }]) {
      const calls = mock({ role });
      assert.equal((await info('POST', body)).code, code, `${role} ${body.action} ${id}`);
      assert.equal(writes(calls).length, code === 200 ? 1 : 0);
    }
  }
  mock();
  assert.equal((await info('POST', { action: 'delete', id: 'recGone' })).code, 404);
  assert.equal((await info('POST', { action: 'delete', id: '../x' })).code, 400);
  assert.equal((await info('POST', { action: 'other', id: 'recMine' })).code, 400);
});

test('the file is served by the app, to open or to download', async () => {
  mock();
  const open = await info('GET', null, '?file=recMine');
  assert.deepEqual(Buffer.from(open.body), PDF);
  assert.equal(open.headers['content-type'], 'application/pdf');
  assert.equal(open.headers['x-content-type-options'], 'nosniff');
  assert.match(open.headers['content-disposition'], /^inline; filename="Brochure _t_\.pdf"; filename\*=UTF-8''Brochure%20%C3%A9t%C3%A9\.pdf$/);
  assert.match((await info('GET', null, '?file=recMine&download=1')).headers['content-disposition'], /^attachment;/);
  assert.equal((await info('GET', null, '?file=recGone')).code, 404);
  mock({ fileUrl: 'https://localhost/private' });
  assert.equal((await info('GET', null, '?file=recMine')).code, 503);
});

test('the generic Airtable route cannot add a file to a document', async () => {
  const calls = mock();
  const { code } = await call(proxy, 'POST', `/api/proxy?__p=${encodeURIComponent(`${BASE_ID}/recOther/${INFORMATION_FILE_FIELD}/uploadAttachment`)}&__host=content`, { file: 'x' });
  assert.equal(code, 403); assert.equal(writes(calls).length, 0);
});

const mail = { subject: 'Bonjour', body: 'Voici', cc: '', fromKey: 'default', recipient: { email: 'a@example.com' } };
const send = attachments => call(operationHandlers.mailing, 'POST', '/api/mailing', { action: 'send', idempotencyKey: 'unique-request-1234', ...mail, attachments });
test('Mailing sends the stored PDF; the browser gives only its id', async () => {
  for (const role of ['Editor', 'Commercial']) {
    const calls = mock({ role });
    const response = await send([{ infoDocument: 'recOther', filename: 'autre nom.pdf' }]);
    assert.equal(response.code, 200, JSON.stringify(response.body));
    assert.deepEqual(JSON.parse(calls.find(item => item.url.includes('api.resend.com')).body).attachments, [{ filename: 'Brochure été.pdf', content: PDF.toString('base64') }]);
  }
  const calls = mock();
  assert.equal((await send([{ infoDocument: 'recGone', filename: 'a.pdf' }])).code, 400);
  assert.ok(!calls.some(item => item.url.includes('resend')));
  for (const attachments of [[{ infoDocument: '../x', filename: 'a.pdf' }], [{ infoDocument: 'recA', filename: 'a.pdf', content: 'YQ==' }], [{ infoDocument: 'recA', filename: 'a.pdf' }, { infoDocument: 'recA', filename: 'a.pdf' }]]) assert.throws(() => validateMailInput({ ...mail, attachments }));
});

test('the email opens with the document attached and a text to adjust', () => {
  const draft = composeWithDocument({ id: 'recA', name: 'Brochure 2027', filename: 'b.pdf', size: 10 });
  assert.equal(draft.subject, 'Brochure 2027');
  assert.match(draft.body, /^Bonjour \{\{firstName\}\},\n\nVous trouverez en pièce jointe : Brochure 2027\./);
  assert.deepEqual(draft.attachments, [{ infoDocument: 'recA', filename: 'b.pdf', size: 10 }]);
});

test('search ignores accents and case, in the name, description, file and author', () => {
  const list = [{ name: 'Frais de service', description: 'Étapes', filename: 'a.pdf', addedBy: 'Nada' }, { name: 'Guide', description: '', filename: 'visa.pdf', addedBy: 'Amal' }];
  const found = query => filterDocuments(list, query).map(item => item.name);
  assert.deepEqual(found(' ETAPES '), ['Frais de service']);
  assert.deepEqual(found('visa amal'), ['Guide']);
  assert.equal(found('').length, 2); assert.equal(found('zzz').length, 0);
});

test('sizes and suggested names are readable', () => {
  assert.deepEqual([500, 49346, 2657284, 1048000].map(formatSize), ['1 Ko', '48 Ko', '2,5 Mo', '1 Mo']);
  assert.equal(nameFromFile('JEEXPERT_Frais_de-service.PDF'), 'JEEXPERT Frais de service');
  assert.equal(nameFromFile('Tarifs_2027.v2.xlsx'), 'Tarifs 2027.v2');
  assert.deepEqual(['a.pdf', 'a.docx', 'a.xls', 'a.jpeg', 'a.exe'].map(name => fileKind(name)?.label), ['PDF', 'Word', 'Excel', 'Image', undefined]);
});

test('the Information page is open to a Commercial', () => assert.equal(commercialPath('/information'), true));
