import assert from 'node:assert/strict';
import test from 'node:test';
import { materialize } from '../habit-engine/index.js';
import { googleSession } from './google.js';

test('profile discovery and journal queries keep the original and named profiles separate', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const request = new URL(url);
    calls.push({ request, options });
    if (options.method === 'POST') return Response.json({ id: 'fresh' });
    if (request.searchParams.get('spaces') === 'appDataFolder') {
      return Response.json({ files: [{ id: 'entry-file', name: 'entry' }] });
    }
    return Response.json({ files: [
      { id: 'legacy', name: 'Habit Tamagotchi', appProperties: { habitTamagotchiV1: 'true' } },
      { id: 'named', name: 'habit-tamagotchi-aerry-2611' },
      { id: 'ignored', name: 'habit-tamagotchi-invalid name' },
    ] });
  });
  const google = googleSession('mock-token');
  const [original, named] = await google.profiles();
  assert.deepEqual(original, { id: 'legacy', name: 'Original', legacy: true });
  assert.deepEqual(named, { id: 'named', name: 'aerry-2611' });
  await google.journal(original);
  await google.journal(named);
  assert.match(calls[1].request.searchParams.get('q'), /value='operation'/);
  assert.match(calls[2].request.searchParams.get('q'), /value='operation:named'/);
  await google.append(named, { id: 'entry' }, () => 'entry-file', () => {});
  assert.match(calls[3].options.body, /"habitTamagotchiV1":"operation:named"/);
  await assert.rejects(google.createProfile('bad_name'), /letters/);
  await assert.rejects(google.createProfile('AERRY-2611'), /already exists/);
  assert.deepEqual(await google.createProfile('new-2'), { id: 'fresh', name: 'new-2' });
  assert.match(calls.at(-1).options.body, /"name":"habit-tamagotchi-new-2"/);
});

test('Sheets reuses the original Health tab and routes Work and Family check-ins', async t => {
  const date = '2026-11-27';
  const legacySpreadsheet = {
    sheets: [{ properties: { sheetId: 4, title: 'Habit records', gridProperties: { rowCount: 1000, columnCount: 26 } } }],
  };
  let requests;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options.method === 'POST') requests = JSON.parse(options.body).requests;
    return Response.json(options.method === 'GET' ? legacySpreadsheet : {});
  });

  const state = materialize([
    { id: '1', updated: '1', start: date, habits: [
      { id: 'focus', name: 'Focus', period: 'day', type: 'count', goal: 1, near: 0 },
      { id: 'dinner', name: 'Family dinner', category: 'family', period: 'day', type: 'count', goal: 1, near: 0 },
    ], records: [
      { id: 'sleep-entry', habit: 'sleep', date, value: 7.5, valueType: 'number' },
      { id: 'focus-entry', habit: 'focus', date, value: 1, valueType: 'count' },
      { id: 'dinner-entry', habit: 'dinner', date, value: 1, valueType: 'count' },
    ] },
    { id: '2', updated: '2', start: date, habits: [{ id: 'focus', category: 'work' }] },
  ], date);
  assert.equal(state.habits.sleep.category, 'health');
  assert.equal(state.habits.focus.category, 'work');
  await googleSession('mock-token').publish('mock-sheet', state);

  const rename = requests.find(request => request.updateSheetProperties?.fields === 'title');
  assert.deepEqual(rename.updateSheetProperties.properties, { sheetId: 4, title: 'Health habits' });
  const work = requests.find(request => request.addSheet?.properties.title === 'Work habits').addSheet.properties.sheetId;
  const family = requests.find(request => request.addSheet?.properties.title === 'Family habits').addSheet.properties.sheetId;
  const recordIds = sheetId => requests.find(request => request.updateCells?.range.sheetId === sheetId)
    .updateCells.rows.slice(1).map(row => row.values[0].userEnteredValue.stringValue);
  assert.deepEqual(recordIds(4), ['sleep-entry']);
  assert.deepEqual(recordIds(work), ['focus-entry']);
  assert.deepEqual(recordIds(family), ['dinner-entry']);
});
