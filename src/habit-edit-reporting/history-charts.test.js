import assert from 'node:assert/strict';
import test from 'node:test';
import { dateKey, materialize, periodKey, settingsAt, shift } from '../habit-engine/index.js';
import { renderTrends, sampleCheckInJournal } from './history-charts.js';

const today = dateKey();
const monday = shift(periodKey({ period: 'week' }, today), -7);
function render(records, habitId, start = monday, selectedDate = monday, inspectedHabit) {
  const state = materialize([{ id: 'test', updated: '1', start, records }], today);
  const view = {};
  renderTrends(view, state, 13, selectedDate, 'all', new Map([[habitId, { date: selectedDate, detailDay: inspectedHabit === habitId }]]));
  return view.innerHTML.split('data-trend-habit="' + habitId + '"')[1].split('</article>')[0];
}
const cell = (markup, date) => markup.match(new RegExp('<button[^>]+data-date="' + date + '"[^>]*>'))?.[0];

test('daily heatmaps use goal outcomes and value charts retain individual check-ins', () => {
  const dates = [-2, -1, 0, 1, 2, 3, 4].map(days => shift(monday, days));
  const times = ['22:00', '22:00', '23:20', '22:00', '23:45', '22:00'];
  const records = dates.slice(0, -1).map((date, index) => ({
    id: String(index), date, habit: 'bedtime', value: times[index], valueType: 'clock',
    ...(index === 3 && { skip: true, period: 'day' }),
  }));
  const bedtime = render(records, 'bedtime', dates[0]);
  assert.match(cell(bedtime, shift(dates[0], -1)), /heat-inactive/);
  assert.match(cell(bedtime, dates[0]), /heat-met/);
  assert.match(cell(bedtime, monday), /heat-almost/);
  assert.match(cell(bedtime, dates[3]), /heat-skip/);
  assert.match(cell(bedtime, dates[4]), /heat-miss.*Below almost goal.*23:45/);
  assert.match(bedtime, /class="heatmap-summary"[^>]*>[^<]+Almost goal[^<]+23:20/);
  assert.match(cell(bedtime, dates[6]), /heat-empty.*No check-ins/);
  assert.match(cell(bedtime, today), /heat-open/);
  assert.equal((bedtime.match(/class="value-trend"/g) ?? []).length, 1);
  assert.match(bedtime, /class="value-goal-key">Goal 23:00</);
  assert.match(bedtime, /class="value-almost-key">Almost goal 23:30</);
  assert.match(bedtime, /class="value-goal-band"[^>]+height="[1-9]/);
  assert.match(bedtime, /class="value-goal"[^>]+y1="([^"]+)" y2="\1"/);
  assert.equal((bedtime.match(/<circle /g) ?? []).length, 5);
});

test('weekly habits show days with check-ins above the weekly outcomes', () => {
  const records = [
    { id: 'first', date: shift(monday, 1), habit: 'exercise', value: 1, valueType: 'count' },
    { id: 'second', date: shift(monday, 3), habit: 'exercise', value: 1, valueType: 'count' },
  ];
  const exercise = render(records, 'exercise');
  assert.equal((exercise.match(/<button[^>]+data-action="history-day"(?! data-detail-day)/g) ?? []).length, 13);
  assert.equal((exercise.match(/heatmap-day heat-logged/g) ?? []).length, 2);
  assert.match(exercise, /heat-logged[^>]+Almost goal.*1 occurrence/);
  assert.match(exercise.match(/<button[^>]+data-action="history-day" data-date="[^"]+"[^>]*Week of [^>]+2 occurrences[^>]*>/)?.[0], /heat-almost.*Week of .*2 occurrences/);
  const inspected = render(records, 'exercise', monday, shift(monday, 1), 'exercise');
  assert.match(inspected, /heatmap-summary[^>]+>[^<]+Weekly: Almost goal · 1 occurrence/);
  assert.match(exercise, /heat-open[^>]+Week of [^>]+In progress/);
  assert.match(exercise, /Weekly totals/);
  assert.match(exercise, /class="value-goal-key">Goal 3</);
  assert.match(exercise, /class="value-almost-key">Almost goal 2</);
  assert.match(exercise, /Check-ins per week trend, 2 entries. Latest value 0 check-ins/);
  assert.match(exercise, /<title>[^<]+ · 2 check-ins<\/title>/);
});

test('daily Count habits combine check-ins on the same day and chart zeros on empty days', () => {
  const markup = render([
    { id: 'one', date: monday, habit: 'walks', value: 1, valueType: 'count' },
    { id: 'two', date: monday, habit: 'walks', value: 2, valueType: 'count' },
  ], 'walks');
  assert.match(markup, /Daily totals/);
  assert.match(markup, /<title>[^<]+ · 3 check-ins<\/title>/);
  assert.match(markup, /Latest value 0 check-ins/);
});

test('selecting a heatmap cell only changes that habit and highlights its matching chart point', () => {
  const tuesday = shift(monday, 1);
  const state = materialize([{ id: 'selection', updated: '1', start: monday, records: [
    { id: 'bed', habit: 'bedtime', date: monday, value: '23:45', valueType: 'clock' },
    { id: 'sleep', habit: 'sleep', date: tuesday, value: 7, valueType: 'number' },
  ] }], today);
  const view = {};
  const selections = new Map([['sleep', { date: tuesday }]]);
  renderTrends(view, state, 13, tuesday, 'all', selections);
  const sleepBefore = view.innerHTML.split('data-trend-habit="sleep"')[1].split('</article>')[0];
  selections.set('bedtime', { date: monday });
  renderTrends(view, state, 13, monday, 'all', selections);
  const sleepAfter = view.innerHTML.split('data-trend-habit="sleep"')[1].split('</article>')[0];
  assert.equal(sleepAfter, sleepBefore);
  const bedtime = view.innerHTML.split('data-trend-habit="bedtime"')[1].split('</article>')[0];
  assert.match(bedtime, /class="value-point-selected"><title>[^<]+23:45/);
});

test('the smoothed trend curves through unevenly spaced dates', () => {
  const records = [[0, 2], [1, 6], [4, 6]].map(([offset, value], index) => ({
    id: String(index), date: shift(monday, offset), habit: 'sleep', value,
    valueType: 'number', valueUnit: 'hours',
  }));
  const markup = render(records, 'sleep');
  assert.doesNotMatch(markup, /class="value-goal"/);
  const [, path] = markup.match(/class="value-trend" d="([^"]+)"/);
  const dots = [...markup.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)].map(match => match.slice(1).map(Number));
  assert.ok(path.startsWith('M ' + dots[0].join(' ')));
  assert.ok(path.includes(' Q ' + dots[1].join(' ')));
  assert.ok(path.endsWith(' L ' + dots[2].join(' ')));
});

test('multiple check-ins on just one day show dots without a trend line', () => {
  const records = [5, 7].map(value => ({
    id: String(value), date: monday, habit: 'sleep', value, valueType: 'number', valueUnit: 'hours',
  }));
  const markup = render(records, 'sleep');
  assert.equal((markup.match(/<circle /g) ?? []).length, 2);
  assert.doesNotMatch(markup, /class="value-trend"/);
});

test('sample goals show empty and below-goal periods without changing live defaults', () => {
  const live = materialize([], today);
  const demo = materialize([sampleCheckInJournal(live, today)], today);
  const view = {};
  renderTrends(view, demo, 13, today);
  const chart = id => view.innerHTML.split('data-trend-habit="' + id + '"')[1].split('</article>')[0];
  for (const id of ['bedtime', 'sleep', 'exercise', 'walks']) {
    assert.match(chart(id), /heatmap-day heat-empty/, id);
    assert.match(chart(id), /heatmap-day heat-miss/, id);
  }
  assert.match(chart('hunger'), /heatmap-day heat-empty/);
  assert.doesNotMatch(chart('hunger'), /heatmap-day heat-miss/);
  assert.equal(settingsAt(demo, 'sleep', today).numberGoal, 7.5);
  assert.equal(settingsAt(live, 'sleep', today).numberGoal, null);
});
