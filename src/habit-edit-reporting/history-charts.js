import { checkInDate, clockOrder, defaultSettings, effects, goalRubric, isScheduled, localDate, measure, outcome, periodKey, progression, settingsAt, shift, valueUnits } from '../habit-engine/index.js';
import { esc, labelDate, selected, today, valueDisplay } from './format.js';
import { categoryFilter, renderPeriodOutcomes } from './history.js';

export const trendRanges = [13, 26, 52];
const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'short' });
const axisDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

const outcomeLabels = { empty: 'No check-ins', miss: 'Below almost goal', skip: 'Skipped', almost: 'Almost goal', met: 'Goal met',
  open: 'In progress', inactive: 'Not tracked' };

function heatmap(habit, recordsByPeriod, weeks, first, end, selectedDate, periodOutcome, recordsByDay, inspectDay) {
  const weekly = habit.period === 'week';
  const selectedPeriod = inspectDay ? selectedDate : periodKey(habit, selectedDate);
  const activeDate = selectedPeriod >= first && selectedPeriod <= end ? selectedPeriod : periodKey(habit, end);
  const dateLabel = date => (weekly ? 'Week of ' : '') + labelDate(date);
  const describe = (date, rows = recordsByPeriod.get(date) ?? []) => {
    const status = periodOutcome(date);
    if (status === 'empty') return outcomeLabels.empty;
    const count = measure(rows);
    const activity = count === 0 ? 'No check-ins' : count + (count === 1 ? ' occurrence' : ' occurrences');
    const values = rows.filter(row => !row.skip && row.valueType !== 'count' && row.valueType !== 'event')
      .map(valueDisplay);
    return outcomeLabels[status] + ' · ' + activity + (values.length ? ' · ' + values.join(', ') : '');
  };
  const summary = inspectDay ? labelDate(activeDate) + ' · Weekly: ' +
    describe(periodKey(habit, activeDate), recordsByDay.get(activeDate) ?? []) :
    dateLabel(activeDate) + ' · ' + describe(activeDate);
  const columns = Array.from({ length: weeks }, (_, week) => {
    const monday = shift(first, week * 7);
    const previous = shift(monday, -7);
    const monthNumber = localDate(monday).getMonth();
    const showMonth = week === 0 ? monthNumber === localDate(shift(monday, 7)).getMonth() :
      monthNumber !== localDate(previous).getMonth();
    const month = showMonth ? monthLabel.format(localDate(monday)) : '';
    const cells = Array.from({ length: weekly ? 1 : 7 }, (_, weekday) => {
      const date = shift(monday, weekday);
      if (date > end) return '<span class="heatmap-future" aria-hidden="true"></span>';
      const label = dateLabel(date) + ', ' + localDate(date).getFullYear() + ' · ' + describe(date);
      const active = !inspectDay && date === activeDate;
      return '<button type="button" class="heatmap-day heat-' + periodOutcome(date) +
        '" data-action="history-day" data-date="' + date + '" title="' + esc(label) + '" aria-label="' + esc(label) +
        '" aria-pressed="' + (!inspectDay && date === selectedPeriod) + '" tabindex="' + (active ? 0 : -1) + '"></button>';
    }).join('');
    const activity = weekly ? weekdayLabels.map((_, weekday) => {
      const date = shift(monday, weekday);
      if (date > end) return '<span class="heatmap-future" aria-hidden="true"></span>';
      const rows = recordsByDay.get(date) ?? [];
      const logged = rows.length > 0;
      const label = esc(labelDate(date) + ' · ' + describe(monday, rows));
      const active = inspectDay && date === activeDate;
      return '<button type="button" class="heatmap-day heat-' + (logged ? 'logged' : 'empty') +
        '" data-action="history-day" data-detail-day="true" data-date="' + date + '" title="' + label + '" aria-label="' + label +
        '" aria-pressed="' + active + '" tabindex="' + (active || !inspectDay && date === activeDate ? 0 : -1) + '"></button>';
    }).join('') : '';
    return '<div class="heatmap-week"><span class="heatmap-month">' + esc(month) + '</span>' + activity + cells + '</div>';
  }).join('');
  const labels = weekdayLabels.map((day, index) => '<span>' + (index % 2 === 0 ? day : '') + '</span>').join('') +
    (weekly ? '<span>Week</span>' : '');
  const instructions = weekly ? 'Daily check-ins and weekly goals. Use arrow keys to move between days or weeks.' :
    'Daily activity. Use arrow keys to choose a day.';
  return '<div class="chart-scroll heatmap-scroll"><div class="heatmap' + (weekly ? ' heatmap-weekly' : '') +
    '" role="group" aria-label="' + instructions + '">' +
    '<div class="heatmap-labels"><span></span>' + labels + '</div>' + columns + '</div></div>' +
    '<p class="heatmap-summary">' + esc(summary) + '</p>';
}

function heatmapLegend(showDailyActivity) {
  const items = ['empty', 'miss', 'skip', 'almost', 'met', 'open'].map(status =>
    '<span><i class="heat-' + status + '" aria-hidden="true"></i>' +
    (status === 'open' ? 'Open or untracked' : outcomeLabels[status]) + '</span>');
  if (showDailyActivity) items.unshift('<span><i class="heat-logged" aria-hidden="true"></i>Daily check-in logged</span>');
  return '<div class="heatmap-legend" aria-label="Heatmap legend">' + items.join('') + '</div>';
}

function periodOutcomes(state, id, habit, records, trackingStart, end) {
  const groups = new Map();
  const results = new Map();
  let first = periodKey(habit, trackingStart);
  const activeDate = checkInDate(habit, end);
  const daysPerPeriod = habit.period === 'week' ? 7 : 1;
  for (const row of records) {
    if (row.skip && row.period !== habit.period) continue;
    const period = periodKey(habit, row.date);
    if (period < first) first = period;
    if (!groups.has(period)) groups.set(period, []);
    groups.get(period).push(row);
  }
  return date => {
    const period = periodKey(habit, date);
    if (period < first) return 'inactive';
    if (!results.has(period)) {
      const closed = shift(period, daysPerPeriod) <= activeDate;
      const records = groups.get(period) ?? [];
      const settings = settingsAt(state, id, period);
      const status = isScheduled(settings, period) ? outcome(settings, records, closed) : 'inactive';
      results.set(period, status === 'miss' && records.length === 0 ? 'empty' : status);
    }
    return results.get(period);
  };
}

function valueSeries(records, deadline) {
  const series = new Map();
  for (const row of records) {
    if (row.skip || row.valueType === 'event') continue;
    let key = row.valueUnit ?? row.valueType;
    let value = row.value;
    if (row.valueType === 'clock') {
      key = 'Clock time';
      value = clockOrder(value, deadline || '00:00');
    } else if (key === 'minutes') {
      key = 'hours';
      value /= 60;
    }
    if (!Number.isFinite(value)) continue;
    if (!series.has(key)) series.set(key, []);
    series.get(key).push({ date: row.date, value, label: valueDisplay(row) });
  }
  return series;
}

function checkInCountSeries(state, id, habit, recordsByPeriod, start, end, trackingStart) {
  const weekly = habit.period === 'week';
  const trackingPeriod = periodKey(habit, trackingStart);
  const first = trackingPeriod > start ? trackingPeriod : start;
  const points = [];
  for (let date = first; date <= end; date = shift(date, weekly ? 7 : 1)) {
    if (!isScheduled(settingsAt(state, id, date), date) && !recordsByPeriod.has(date)) continue;
    const value = measure(recordsByPeriod.get(date) ?? []);
    points.push({ date, value, label: value + (value === 1 ? ' check-in' : ' check-ins') });
  }
  return points.length ? new Map([[weekly ? 'Check-ins per week' : 'Check-ins per day', points]]) : new Map();
}

const axisNumber = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 4 });
function axisValue(unit, value) {
  if (unit !== 'Clock time') return axisNumber.format(value);
  const minutes = (Math.round(value) % 1440 + 1440) % 1440;
  return [Math.floor(minutes / 60), minutes % 60].map(part => String(part).padStart(2, '0')).join(':');
}

function sampleRecords(state, start, end) {
  const records = [];
  for (const [index, [id, habit]] of Object.entries(state.habits).entries()) {
    const currentPeriod = periodKey(habit, end);
    const { deadline, numberGoal } = settingsAt(state, id, currentPeriod);
    const valueUnit = habit.type === 'number' ? habit.unit ?? valueUnits.number : valueUnits[habit.type];
    const clockCenter = clockOrder(deadline || '22:30', '00:00');
    const numberCenter = numberGoal ?? (valueUnit === 'hours' ? 7.5 : 4);
    const belowGoalWeek = shift(currentPeriod, -14);
    for (let date = end, day = 0; date >= start; date = shift(date, -1), day++) {
      if (habit.period === 'week' && habit.type === 'count' && date >= belowGoalWeek && date < currentPeriod) {
        if (date === belowGoalWeek) records.push({ habit: id, date, value: 1, valueType: habit.type, valueUnit });
        continue;
      }
      const variation = Math.abs(Math.imul((day + 5) * (index + 3), 0x45d9f3b) ^ Math.imul(day + index, 0x27d4eb2d));
      if (variation % 23 === 0 && date === periodKey(habit, date)) {
        records.push({ habit: id, date, skip: true, period: habit.period });
      } else if (variation % 10 < (habit.period === 'week' ? 4 : 7)) {
        let value;
        if (habit.type === 'clock') {
          value = axisValue('Clock time', clockCenter + variation % 131 - 55 + 1440);
        } else if (habit.type === 'count') {
          value = 1 + variation % 5;
        } else {
          const adjusted = Math.max(0, Math.min(10000, numberCenter + (variation % 11 - 5) / 2));
          value = Number(adjusted.toPrecision(2));
        }
        records.push({ habit: id, date, value, valueType: habit.type, valueUnit });
      }
    }
  }
  return records;
}

export function sampleCheckInJournal(state, end = today()) {
  const start = shift(periodKey({ period: 'week' }, end), -7 * (trendRanges.at(-1) - 1));
  const updated = start + 'T00:00:00.000Z';
  const goals = {
    sleep: { numberGoal: 7.5, numberAlmost: 7 },
    exercise: { goal: 9, near: 6 },
    walks: { goal: 3, near: 2 },
  };
  const settings = Object.entries(goals).map(([id, goal]) => {
    const habit = state.habits[id];
    return { ...defaultSettings(id, habit), ...goal, habit: id, period: habit.period, date: start, updated, frequency: true };
  });
  const records = sampleRecords({ ...state, settings }, start, end).map(row => ({
    ...row, id: 'sample:' + row.habit + ':' + row.date, updated,
  }));
  return { id: 'sample-check-ins', start, updated, records, settings };
}

function smoothTrend(points) {
  const days = new Map();
  for (const { x, value } of points) {
    const day = days.get(x) ?? { x, sum: 0, count: 0 };
    day.sum += value;
    day.count++;
    days.set(x, day);
  }
  const averages = [...days.values()];
  if (averages.length < 2) return [];
  const bandwidth = Math.max(1, (averages.at(-1).x - averages[0].x) / 8);
  return averages.map(({ x }) => {
    let sum = 0;
    let weights = 0;
    for (const day of averages) {
      const weight = Math.max(0, 1 - Math.abs(day.x - x) / bandwidth);
      sum += weight * day.sum / day.count;
      weights += weight;
    }
    return { x, value: sum / weights };
  });
}

function valueChart(unit, points, firstDate, lastDate, isSelected, goal, almost) {
  const width = 720;
  const left = 64;
  const right = 694;
  const top = 18;
  const bottom = 156;
  const start = localDate(firstDate);
  const end = localDate(lastDate);
  const daysFromStart = date => (Date.parse(date) - Date.parse(firstDate)) / 86400000;
  const days = daysFromStart(lastDate);
  const positions = points.map(point => ({ ...point, x: daysFromStart(point.date) }));
  const trend = smoothTrend(positions);
  const values = positions.map(point => point.value);
  if (goal !== undefined) values.push(goal);
  if (almost !== undefined) values.push(almost);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = min === max ? (unit === 'Clock time' ? 30 : Math.max(0.5, Math.abs(min) * 0.1)) : (max - min) * 0.08;
  const low = unit === 'Clock time' && min >= 0 ? Math.max(0, min - padding) : min - padding;
  const high = max + padding;
  const x = day => left + day / days * (right - left);
  const y = value => bottom - (value - low) / (high - low) * (bottom - top);
  const ticks = [low, (low + high) / 2, high].map(value =>
    '<line x1="' + left + '" x2="' + right + '" y1="' + y(value) + '" y2="' + y(value) + '"/>' +
    '<text x="' + (left - 8) + '" y="' + y(value) + '" text-anchor="end" dominant-baseline="middle">' + esc(axisValue(unit, value)) + '</text>'
  ).join('');
  const curve = trend.map(point => [x(point.x), y(point.value)]);
  let path = '';
  if (curve.length) {
    path = 'M ' + curve[0].join(' ');
    for (let i = 1; i < curve.length - 1; i++) {
      const [px, py] = curve[i];
      const [nx, ny] = curve[i + 1];
      path += ' Q ' + px + ' ' + py + ' ' + (px + nx) / 2 + ' ' + (py + ny) / 2;
    }
    path += ' L ' + curve.at(-1).join(' ');
  }
  const line = path ? '<path class="value-trend" d="' + path + '"/>' : '';
  const goalLabel = goal === undefined ? '' : 'Goal ' + axisValue(unit, goal);
  const goalLine = goalLabel ? '<line class="value-goal" x1="' + left + '" x2="' + right +
    '" y1="' + y(goal) + '" y2="' + y(goal) + '"/>' : '';
  const almostLabel = almost === undefined ? '' : 'Almost goal ' + axisValue(unit, almost);
  const almostLine = almostLabel ? '<line class="value-almost" x1="' + left + '" x2="' + right +
    '" y1="' + y(almost) + '" y2="' + y(almost) + '"/>' : '';
  const goalBand = goalLabel && almostLabel ? '<rect class="value-goal-band" x="' + left +
    '" y="' + Math.min(y(goal), y(almost)) + '" width="' + (right - left) +
    '" height="' + Math.abs(y(goal) - y(almost)) + '"/>' : '';
  const dots = positions.map(point => {
    const active = isSelected(point.date);
    return '<circle cx="' + x(point.x) + '" cy="' + y(point.value) +
      (active ? '" r="6" class="value-point-selected"' : '" r="3.5"') + '><title>' +
      esc(labelDate(point.date) + ' · ' + point.label) + '</title></circle>';
  }).join('');
  const dates = '<text x="' + left + '" y="181">' + esc(axisDate.format(start)) + '</text><text x="' + right +
    '" y="181" text-anchor="end">' + esc(axisDate.format(end)) + '</text>';
  return '<figure class="value-chart"><figcaption>' + esc(unit === 'number' || unit === 'integer' ? 'Recorded value' : unit) +
    (path ? '<span class="value-trend-key">Smoothed trend</span>' : '') +
    (goalLabel ? '<span class="value-goal-key">' + esc(goalLabel) + '</span>' : '') +
    (almostLabel ? '<span class="value-almost-key">' + esc(almostLabel) + '</span>' : '') + '</figcaption>' +
    '<div class="chart-scroll"><svg viewBox="0 0 ' + width + ' 194" role="img" aria-label="' +
    esc(unit + ' trend, ' + points.length + ' entries. Latest value ' + points.at(-1).label +
      (goalLabel ? '. ' + goalLabel : '') + (almostLabel ? '. ' + almostLabel : '')) + '">' +
    goalBand + ticks + goalLine + almostLine + line + dots + dates + '</svg></div></figure>';
}

function trendRow(state, id, habit, records, weeks, start, end, trackingStart, selection) {
  const selectedDate = selection?.date ?? end;
  const inspectDay = habit.period === 'week' && selection?.detailDay;
  const recordsByPeriod = new Map();
  const recordsByDay = new Map();
  for (const row of records) {
    if (habit.period === 'week' && !row.skip) {
      if (!recordsByDay.has(row.date)) recordsByDay.set(row.date, []);
      recordsByDay.get(row.date).push(row);
    }
    const date = periodKey(habit, row.date);
    if (!recordsByPeriod.has(date)) recordsByPeriod.set(date, []);
    recordsByPeriod.get(date).push(row);
  }
  const settings = settingsAt(state, id, periodKey(habit, checkInDate(habit, end)));
  const { deadline } = settings;
  const status = periodOutcomes(state, id, habit, records, trackingStart, end);
  const countHabit = habit.type === 'count';
  const firstTracked = [trackingStart, records[0]?.date ?? trackingStart].sort()[0];
  const series = countHabit ? checkInCountSeries(state, id, habit, recordsByPeriod, start, checkInDate(habit, end), firstTracked) :
    valueSeries(records.filter(row => row.date >= start), deadline);
  const isSelected = date => Boolean(selection) && (inspectDay && !countHabit ?
    date === selectedDate : periodKey(habit, date) === periodKey(habit, selectedDate));
  const rubric = goalRubric(settings);
  const values = [...series].map(([unit, points]) => {
    const threshold = rule => {
      if (!settings.enabled || settings.loggingOnly || !rule) return;
      if (countHabit) return rule.target;
      const criterion = rule.criterion;
      if (criterion?.type === 'clock' && unit === 'Clock time') return clockOrder(criterion.value, deadline);
      if (criterion?.type === 'number') {
        const goalUnit = habit.unit ?? valueUnits.number;
        if (goalUnit === unit) return criterion.value;
        if (goalUnit === 'minutes' && unit === 'hours') return criterion.value / 60;
      }
    };
    return valueChart(unit, points, start, end, isSelected, threshold(rubric.goal), threshold(rubric.almost));
  }).join('') ||
    '<p class="chart-empty">No recorded values in this range.</p>';
  const assigned = Object.keys(effects).filter(effect => state.assignments[effect] === id);
  const displayed = assigned.length ? assigned : [...assigned, 'mood'];
  const levels = displayed.map(effect => {
    const range = effects[effect];
    const { level } = progression(state, id, range, end);
    const label = assigned.includes(effect) ? effect[0].toUpperCase() + effect.slice(1) + ' level' : 'Potential mood level';
    return label + ' ' + level + ' / ' + range.max;
  });
  return '<article class="trend-row panel padded" data-trend-habit="' + esc(id) + '">' +
    '<h2><span aria-hidden="true">' + esc(habit.icon) + '</span> ' + esc(habit.name) + '</h2>' +
    '<p class="trend-pet-level">' + levels.join(' · ') + '</p>' +
    '<div class="trend-row-charts"><div><h3>Activity</h3>' + heatmap(habit, recordsByPeriod, weeks, start, end, selectedDate, status, recordsByDay, inspectDay) + '</div>' +
    '<div><h3>' + (countHabit ? (habit.period === 'week' ? 'Weekly totals' : 'Daily totals') : 'Check-in values') +
    '</h3>' + values + '</div></div></article>';
}

export function renderTrends(main, state, weeks, selectedDate, category = 'all', selections = new Map()) {
  const end = today();
  const start = shift(periodKey({ period: 'week' }, end), -7 * (weeks - 1));
  const byHabit = new Map();
  for (const row of state.records) {
    if (row.date > end) continue;
    if (!byHabit.has(row.habit)) byHabit.set(row.habit, []);
    byHabit.get(row.habit).push(row);
  }
  const habits = Object.entries(state.habits).filter(([, habit]) => category === 'all' || habit.category === category);
  const rows = habits.map(([id, habit]) => {
    const records = byHabit.get(id) ?? [];
    records.sort((a, b) => a.date.localeCompare(b.date) || (a.updated ?? '').localeCompare(b.updated ?? ''));
    const trackingStart = habit.start ?? state.start;
    const selection = selections.get(id);
    return trendRow(state, id, habit, records, weeks, start, end, trackingStart, selection);
  });
  main.innerHTML = '<header class="intro"><h1>Trends</h1>' +
    '<div class="trend-filters">' + categoryFilter('trend-category', category) + '<label>Range<select id="trend-range">' + trendRanges.map(range =>
      '<option value="' + range + '" ' + selected(range, weeks) + '>' + range + ' weeks</option>'
    ).join('') + '</select></label></div></header>' +
    (rows.length ? heatmapLegend(habits.some(([, habit]) => habit.period === 'week')) + rows.join('') : '<p>No habits in this category.</p>') +
    renderPeriodOutcomes(state, selectedDate, category);
}
