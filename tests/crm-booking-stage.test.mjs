import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingStage, mainBooking } from '../src/lib/facebookAdsMatching.js';

const now = new Date(2026, 11, 28, 15, 0).getTime();
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();

test('a planned booking is coming until its time, then past until its result is noted', () => {
  assert.equal(bookingStage({ bookingStatus: 'Scheduled', dateTime: at(28, 16) }, now), 'upcoming');
  assert.equal(bookingStage({ bookingStatus: 'Scheduled', dateTime: at(28, 14) }, now), 'past');
  assert.equal(bookingStage({ dateTime: at(27, 10) }, now), 'past');
  assert.equal(bookingStage({ bookingStatus: 'Scheduled', dateTime: null }, now), 'upcoming');
});

test('a booking without a fixed time lasts the whole day', () => {
  assert.equal(bookingStage({ bookingStatus: 'Scheduled', dateTime: at(28, 0), noTime: true }, now), 'upcoming');
  assert.equal(bookingStage({ bookingStatus: 'Scheduled', dateTime: at(27, 0), noTime: true }, now), 'past');
});

test('a noted result wins over the date', () => {
  for (const [status, stage] of [['Completed', 'done'], ['No-show', 'absent'], ['Cancelled', 'cancelled']])
    for (const day of [20, 30]) assert.equal(bookingStage({ bookingStatus: status, dateTime: at(day, 10) }, now), stage);
});

test('a cancelled booking only counts when the lead has no other one', () => {
  const cancelled = { id: 'c', bookingStatus: 'Cancelled' }, done = { id: 'd', bookingStatus: 'Completed' };
  assert.equal(mainBooking([cancelled, done]).id, 'd');
  assert.equal(mainBooking([cancelled]).id, 'c');
});
