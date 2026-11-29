import { checkInDate, effects, goalRubric, habitCategories, isScheduled, measure, periodKey, progression, qualifyingCount, rowsFor, settingsAt } from '../habit-engine/index.js';
import { esc, today } from './format.js';

function dailyProgress(count, target) {
  return count >= target ? '<span class="habit-checkmark" role="img" aria-label="Complete">✓</span>' : count + '/' + target;
}

export function categoryTabs(category, prefix, action) {
  const tabs = Object.entries(habitCategories).map(([id, name]) => {
    const active = id === category;
    return '<button type="button" role="tab" id="' + prefix + '-tab-' + id +
      '" aria-controls="' + prefix + '-category-content" aria-selected="' + active + '" tabindex="' + (active ? 0 : -1) +
      '" data-action="' + action + '" data-category="' + id + '">' + name + '</button>';
  }).join('');
  return '<div class="checkin-tabs" role="tablist" aria-label="Habit categories">' + tabs + '</div>';
}

export function renderCheckIns(container, state, category = 'health') {
  const cards = Object.entries(state.habits).filter(([, habit]) => habit.category === category).map(([id, habit]) => {
    const currentDate = today();
    const date = checkInDate(habit, currentDate);
    const settings = settingsAt(state, id, periodKey(habit, date));
    if (!settings.enabled || !isScheduled(settings, date)) return '';
    const rows = rowsFor(state, id, date);
    const skip = rows.find(row => row.skip);
    const logged = measure(rows);
    const qualifying = qualifyingCount(settings, rows);
    const { goal } = goalRubric(settings);
    const criterion = goal.criterion;
    let target = '';
    if (criterion?.type === 'clock') target = ' · by ' + criterion.value;
    if (criterion?.type === 'number') target = ' · ' + (criterion.comparison === 'at-most' ? '≤ ' : '≥ ') + criterion.value;
    const period = habit.period === 'week' ? ' this week' : (date === currentDate ? ' today' : ' yesterday');
    const loggedDetail = logged ? logged + ' logged' + period : 'No check-ins logged' + period;
    const progress = qualifying + ' / ' + goal.target;
    const detail = skip ? 'Skipped' + period : settings.loggingOnly ? loggedDetail :
      criterion ? loggedDetail + ' · ' + progress + ' meet goal' + target : progress + period;
    const quick = habit.type === 'count' && !skip;
    const action = skip ? 'resume' : quick ? 'quick' : 'log';
    const button = skip ? 'Resume' : quick ? '+1' : 'Log';
    let status;
    let goalLine = '';
    if (habit.period === 'week' || skip || settings.loggingOnly) {
      status = esc(detail);
    } else {
      status = (date === currentDate ? 'Check-in: ' : 'Check-in (yesterday): ') + dailyProgress(logged, goal.target);
      if (criterion) goalLine = '<p>Goal: ' + dailyProgress(qualifying, goal.target) + '</p>';
    }
    const { streak } = progression(state, id, effects.weather);
    const streakUnit = habit.period === 'week' ? 'week' : 'day';
    const streakLine = streak ? '<p>' + streak + ' ' + streakUnit + ' streak</p>' : '';
    return '<article class="habit panel"><span class="habit-icon ' + esc(id) + '" aria-hidden="true">' + esc(habit.icon) + '</span><div class="habit-copy"><h3>' +
      esc(habit.name) + '</h3><p>' + status +
      '</p>' + goalLine + streakLine + '</div><div class="habit-actions"><button class="primary" data-action="' + action + '" data-habit="' + esc(id) + '">' + button +
      '</button>' + (quick ? '<button class="link" data-action="log" data-habit="' + esc(id) + '">Log</button>' : '') +
      (skip ? '' : '<button class="link muted" data-action="skip" data-habit="' + esc(id) + '">Skip</button>') + '</div></article>';
  }).join('') || '<div class="panel empty">No ' + habitCategories[category].toLowerCase() +
    ' habits scheduled today. <a href="#settings">Manage habits</a></div>';
  container.innerHTML = categoryTabs(category, 'checkins', 'check-in-category') +
    '<div role="tabpanel" id="checkins-category-content" aria-labelledby="checkins-tab-' + category + '">' + cards + '</div>';
}
