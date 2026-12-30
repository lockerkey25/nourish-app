import assert from 'node:assert/strict';
import test from 'node:test';
import { sendUnloggedAlerts } from '../src/mealReminders.ts';

const at = (hour) => new Date(2026, 11, 17, hour, 30);
const lee = { resident_id: 1, name: 'Mrs. Lee', meal_id: 7, meal_type: 'breakfast', meal_date: '2026-12-17' };

function fakes(rows = [lee]) {
  const saved = new Map();
  const sent = [];
  const asked = [];
  return {
    sent,
    asked,
    store: {
      getItem: async (key) => saved.get(key) ?? null,
      setItem: async (key, value) => void saved.set(key, value),
    },
    getUnlogged: async (mealType) => {
      asked.push(mealType);
      return rows.filter((row) => row.meal_type === mealType);
    },
    notify: async (message) => void sent.push(message),
  };
}

test('asks nothing before the first cutoff', async () => {
  const f = fakes();
  await sendUnloggedAlerts(at(9), f);
  assert.deepEqual(f.asked, []);
});

test('says the record is missing, not that the resident did not eat', async () => {
  const f = fakes();
  await sendUnloggedAlerts(at(10), f);
  assert.equal(f.sent.length, 1);
  assert.match(f.sent[0].body, /No breakfast record for Mrs\. Lee/);
  assert.doesNotMatch(f.sent[0].body, /did not eat/);
});

test('alerts once per meal, however often the app is opened', async () => {
  const f = fakes();
  await sendUnloggedAlerts(at(10), f);
  await sendUnloggedAlerts(at(11), f);
  assert.equal(f.sent.length, 1);
});

test('tries again after the server could not be reached', async () => {
  const f = fakes();
  await sendUnloggedAlerts(at(10), { ...f, getUnlogged: async () => { throw new Error('offline'); } });
  await sendUnloggedAlerts(at(10), f);
  assert.equal(f.sent.length, 1);
});

test('tries again after a notification failed to show', async () => {
  const f = fakes();
  await sendUnloggedAlerts(at(10), { ...f, notify: async () => { throw new Error('no'); } });
  await sendUnloggedAlerts(at(10), f);
  assert.equal(f.sent.length, 1);
});

test('two checks at the same moment send one alert', async () => {
  const f = fakes();
  await Promise.all([sendUnloggedAlerts(at(10), f), sendUnloggedAlerts(at(10), f)]);
  assert.equal(f.sent.length, 1);
});
