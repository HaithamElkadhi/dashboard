import test from 'node:test';
import assert from 'node:assert/strict';
import { invoiceFromPaiement, receiptFromPaiement } from '../src/lib/financeDocs/fromPaiement.js';
import { describeInvoices } from '../src/lib/mailingStudentAttachments.js';
import { createPaiement } from '../src/lib/airtable.js';
import { FIN } from '../src/lib/config.js';

const line = (paiement) => invoiceFromPaiement(paiement).items[0].description;

test('invoice line shows the purpose, the comment, or both, never internal notes', () => {
  const comment = 'note interne';
  assert.equal(line({ purpose: ['Frais visa'], comment }), 'Frais visa');
  assert.equal(line({ purpose: [], purposeComment: ' 2e tranche ', comment }), '2e tranche');
  assert.equal(line({ purpose: ['Frais visa'], purposeComment: '2e tranche', comment }), 'Frais visa — 2e tranche');
  assert.equal(line({ purpose: [], comment }), 'Payment');
  assert.equal(receiptFromPaiement({ purposeComment: '2e tranche' }).paymentReason, '2e tranche');
});

test('mailing invoice description includes the comment', () => {
  const [invoice] = describeInvoices([{ id: 'recPay', fields: {
    [FIN.prospects]: ['recStudent'], [FIN.purpose]: ['Frais visa'], [FIN.purposeComment]: '2e tranche',
  } }], { id: 'recStudent', fields: {} });
  assert.equal(invoice.description, 'Frais visa — 2e tranche');
});

test('the comment is saved to its own Airtable field and read back', async (t) => {
  let sent;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: 'recPay', fields: sent.fields }), { status: 200 });
  });
  const created = await createPaiement({ purposeComment: '2e tranche', comment: 'note' });
  assert.equal(sent.fields[FIN.purposeComment], '2e tranche');
  assert.equal(created.purposeComment, '2e tranche');
  assert.equal(created.comment, 'note');
});
