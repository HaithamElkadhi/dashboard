import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, updateBooking } from '../src/lib/airtable.js';
import { BK } from '../src/lib/config.js';

const NOON = '2026-12-25T11:00:00.000Z';
const QUARTER_PAST = '2026-12-25T11:15:00.000Z';
const ONLINE = 'Online';
const IN_PERSON = 'En présence';
const originals = { fetch: globalThis.fetch, window: globalThis.window };
let records;
let writes;

const record = (id, dateTime, mode, extra = {}) => ({ id, fields: {
  [BK.studentName]: `Student ${id}`, [BK.dateTime]: dateTime, [BK.mode]: mode, [BK.bookingStatus]: 'Scheduled', ...extra } });
const input = (dateTime, mode, extra = {}) => ({ studentName: 'New Student', dateTime, mode, bookingStatus: 'Scheduled', noTime: false, ...extra });

beforeEach(() => {
  records = [];
  writes = [];
  globalThis.window = new EventTarget();
  globalThis.fetch = async (url, options = {}) => {
    if (options.method) {
      const { fields } = JSON.parse(options.body);
      writes.push({ method: options.method, fields });
      return Response.json({ id: 'recSaved', fields });
    }
    return Response.json({ records });
  };
});
afterEach(() => { Object.assign(globalThis, originals); });

for (const [existing, wanted] of [[ONLINE, IN_PERSON], [IN_PERSON, ONLINE], [IN_PERSON, IN_PERSON], [ONLINE, ONLINE]]) {
  test(`a time booked ${existing} cannot be booked ${wanted}`, async () => {
    records = [record('rec1', NOON, existing)];
    await assert.rejects(createBooking(input(NOON, wanted)), /créneau est déjà pris.*Student rec1/);
    assert.equal(writes.length, 0);
  });
}

test('the next slot is free, unless the earlier booking lasts longer', async () => {
  records = [record('rec1', NOON, ONLINE)];
  await createBooking(input(QUARTER_PAST, IN_PERSON));
  assert.equal(writes.length, 1);
  records = [record('rec1', NOON, ONLINE, { [BK.duration]: 30 })];
  await assert.rejects(createBooking(input(QUARTER_PAST, IN_PERSON)), /déjà pris/);
});

test('cancelled, completed, no-show and untimed bookings do not hold a time', async () => {
  records = ['Cancelled', 'Completed', 'No-show'].map((status) => record(status, NOON, ONLINE, { [BK.bookingStatus]: status }));
  records.push(record('untimed', NOON, IN_PERSON, { [BK.noTime]: true }));
  await createBooking(input(NOON, ONLINE));
  assert.equal(writes.length, 1);
});

test('several visits without a fixed time can share a day', async () => {
  records = [record('rec1', NOON, IN_PERSON, { [BK.noTime]: true })];
  await createBooking(input(NOON, IN_PERSON, { noTime: true }));
  assert.equal(writes.length, 1);
});

test('a booking cannot be moved or restored onto a taken time', async () => {
  records = [record('rec1', NOON, ONLINE), record('rec2', QUARTER_PAST, IN_PERSON),
    record('rec3', NOON, IN_PERSON, { [BK.bookingStatus]: 'Cancelled' })];
  await assert.rejects(updateBooking('rec2', { dateTime: NOON }), /déjà pris/);
  await assert.rejects(updateBooking('rec3', { bookingStatus: 'Scheduled' }), /déjà pris/);
  assert.equal(writes.length, 0);
});

test('bookings that already overlap can still be edited, cancelled or moved away', async () => {
  records = [record('rec1', NOON, ONLINE), record('rec2', NOON, IN_PERSON)];
  await updateBooking('rec2', { notes: 'x' });
  await updateBooking('rec2', { studentName: 'Renamed', dateTime: NOON, noTime: false, bookingStatus: 'Scheduled' });
  await updateBooking('rec2', { bookingStatus: 'Cancelled' });
  await updateBooking('rec2', { dateTime: QUARTER_PAST });
  assert.equal(writes.length, 4);
});
