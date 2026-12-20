import { weatherNames, weatherOverlayFile } from './pet-display/web/scene.js';
import { checkInDate, copyHabitSettings, defaultSettings, habitCategories, materialize, rowsFor, sceneState, shift } from './habit-engine/index.js';
import { createHabitEditor, showDialog } from './habit-edit-reporting/editor.js';
import { renderCheckIns } from './habit-edit-reporting/check-ins.js';
import { esc, labelDate, today } from './habit-edit-reporting/format.js';
import { historyPageSize, renderHistory } from './habit-edit-reporting/history.js';
import { renderTrends, sampleCheckInJournal, trendRanges } from './habit-edit-reporting/history-charts.js';
import { habitDialog, renderSettings, submitSettings } from './habit-edit-reporting/settings.js';
import { createPetPanel } from './pet-display/web/panel.js';
import { cacheGoogleConnection, connectGoogle, googleSession, restoreGoogleConnection, sheetsExportVersion, validProfileName } from './integrations/google.js';

const main = document.querySelector('#main');
const footer = document.querySelector('#sync');
const editor = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const prefix = 'habit-tamagotchi:';
const petKey = prefix + 'pet';
let weatherPreview;
let nightPreview;
let petChoice = localStorage.getItem(petKey) === 'hedgehog' ? 'hedgehog' : 'pig';
let account = 'guest';
let email = '';
let session;
let googleConnection;
let expirationTimer;
let activeProfile;
let profiles = [];
let loadingProfiles = false;
let syncStatus = '';
let syncing = false;
let syncTimer;
let undo;
let historicalDate = today();
let visibleHistoryCount = historyPageSize;
let checkInCategory = 'health';
let settingsHabitCategory = 'health';
let historyCategory = 'all';
const trendSelections = new Map();
let trendCategory = 'all';
let trendWeeks = trendRanges[0];
let testMode = false;
let testOperations;
let testDate = today();
let scene;
let state;

function key(suffix) {
  const scope = activeProfile && !activeProfile.legacy ? account + ':profile:' + activeProfile.id : account;
  return prefix + scope + ':' + suffix;
}
function profilePreferenceKey() { return prefix + account + ':selected-profile'; }
function checkInsAvailable() { return Boolean(session && activeProfile); }
function selectedHistoryDate() { return testMode ? testDate : historicalDate; }
function googleClientId() {
  return document.querySelector('meta[name=google-client-id]').content || localStorage.getItem(prefix + 'client');
}
function setGoogleConnection(connection) {
  clearTimeout(expirationTimer);
  googleConnection = connection;
  account = connection ? 'google:' + connection.sub : 'guest';
  email = connection?.email ?? '';
  clearTimeout(syncTimer);
  activeProfile = connection?.activeProfile;
  profiles = [];
  loadingProfiles = false;
  session = connection?.token ? googleSession(connection.token) : undefined;
  cacheGoogleConnection(connection);
  if (session) expirationTimer = setTimeout(expireGoogleConnection, Math.max(0, connection.expiresAt - Date.now()));
}
function expireGoogleConnection() {
  if (!session) return;
  const { token, ...profile } = googleConnection;
  testMode = false;
  setGoogleConnection(profile);
  if (!testMode && editor.open) editor.close();
  reload();
  render();
}
function operations() {
  const stem = key('op:');
  return Object.keys(localStorage).filter(name => name.startsWith(stem))
    .map(name => JSON.parse(localStorage.getItem(name))).filter(Boolean);
}
function materializeProfile(ops, profile = activeProfile) {
  return materialize(ops, today(), { reducedStarters: Boolean(profile && !profile.legacy) });
}
function reload() {
  state = testMode ? materialize(testOperations) : materializeProfile(operations());
  scene = sceneState(checkInsAvailable() ? state : materialize([]));
}
function save(fields, inverse) {
  if (!checkInsAvailable()) throw new Error('Connect Google and choose a habit profile first.');
  const id = crypto.randomUUID();
  const op = { id, updated: new Date().toISOString(), start: state.start, ...fields };
  if (testMode) testOperations.push(op);
  else {
    localStorage.setItem(key('op:' + id), JSON.stringify(op));
    localStorage.setItem(key('dirty'), 'true');
  }
  undo = inverse;
  reload();
  render();
  if (!testMode) queueSync();
}
function say(message) {
  notice.replaceChildren(document.createTextNode(message));
  if (undo) {
    const button = document.createElement('button');
    button.dataset.action = 'undo';
    button.textContent = 'Undo';
    notice.append(' ', button);
  }
}
function queueSync() {
  clearTimeout(syncTimer);
  if (session && activeProfile) syncTimer = setTimeout(synchronize, 650);
  renderStatus();
}
function renderStatus() {
  const testToggle = checkInsAvailable() ? '<button type="button" class="link muted test-data-toggle" data-action="toggle-test-data">' +
    (testMode ? 'Exit test data' : 'Load test data') + '</button>' : '';
  if (testMode) {
    footer.innerHTML = '<span>Test data · changes stay in this preview</span>' + testToggle;
    return;
  }
  const pending = localStorage.getItem(key('dirty'));
  let message = '';
  if (session) message = syncStatus || (activeProfile ? (pending ? 'Changes waiting to sync' : 'Synced to Google') : 'Choose a habit profile');
  else if (account !== 'guest') message = 'Google session expired · reconnect to sync this profile';
  const profileControls = session ? '<label class="profile-picker">Profile <select id="habit-profile"' +
    (loadingProfiles ? ' disabled' : '') + '><option value="">Choose a profile</option>' +
    profiles.map(profile => '<option value="' + esc(profile.id) + '"' + (activeProfile?.id === profile.id ? ' selected' : '') +
      '>' + esc(profile.name) + '</option>').join('') + '</select></label>' +
    '<button class="link" data-action="new-profile"' + (loadingProfiles ? ' disabled' : '') + '>New profile</button>' : '';
  footer.innerHTML = profileControls + (message ? '<span>' + esc(message) + '</span>' : '') +
    (checkInsAvailable() ? ' <a target="_blank" rel="noopener" href="https://docs.google.com/spreadsheets/d/' +
      encodeURIComponent(activeProfile.id) + '/edit">Open spreadsheet</a>' : '') +
    (session ? ' <button class="link" data-action="retry">' + (activeProfile ? 'Sync now' : 'Refresh profiles') + '</button>' :
      account !== 'guest' ? ' <button class="link" data-action="google">Reconnect Google</button>' : '') + testToggle;
}
async function synchronize({ readOnly = false } = {}) {
  if (!session || !activeProfile || syncing || loadingProfiles) return;
  if (googleConnection.expiresAt <= Date.now()) {
    expireGoogleConnection();
    return;
  }
  syncing = true;
  const currentSession = session;
  const profile = activeProfile;
  const operationKey = key('op:');
  syncStatus = 'Syncing…';
  renderStatus();
  async function run() {
    const journal = await currentSession.journal(profile);
    if (session !== currentSession) return;
    const known = new Map(operations().map(op => [op.id, op]));
    const missing = [...journal].filter(([id]) => !known.has(id));
    for (let i = 0; i < missing.length; i += 8) {
      await Promise.all(missing.slice(i, i + 8).map(async ([id, file]) => {
        const op = await currentSession.download(file);
        if (op.id !== id) throw new Error('A Google app record did not match its ID.');
        localStorage.setItem(operationKey + id, JSON.stringify(op));
      }));
    }
    if (session !== currentSession) return;
    if (readOnly) {
      syncStatus = '';
      if (missing.length) reload();
      if (!missing.length || editor.open || main.contains(document.activeElement) && document.activeElement.matches('input, select')) renderStatus();
      else render();
      return;
    }
    const snapshot = operations();
    for (const op of snapshot) {
      if (!journal.has(op.id)) await currentSession.append(profile, op,
        id => localStorage.getItem(key('drive:' + id)),
        (id, file) => localStorage.setItem(key('drive:' + id), file));
    }
    if (session !== currentSession) return;
    const exportVersion = localStorage.getItem(key('sheets-export-version'));
    if (exportVersion !== sheetsExportVersion || missing.length || snapshot.some(op => !journal.has(op.id)) || localStorage.getItem(key('dirty'))) {
      const exportState = materializeProfile(snapshot, profile);
      exportState.settings = [
        ...Object.entries(exportState.habits).map(([id, habit]) => ({
          habit: id, period: habit.period, date: habit.start ?? '0000-01-01', ...defaultSettings(id, habit),
        })),
        ...exportState.settings,
      ];
      await currentSession.publish(profile.id, exportState);
      if (session !== currentSession) return;
      localStorage.setItem(key('sheets-export-version'), sheetsExportVersion);
    }
    if (operations().length === snapshot.length) localStorage.removeItem(key('dirty'));
    syncStatus = '';
    reload();
    if (editor.open || main.contains(document.activeElement) && document.activeElement.matches('input, select')) renderStatus();
    else render();
  }
  try {
    if (navigator.locks) await navigator.locks.request(key('sync'), run);
    else await run();
    if (session === currentSession && localStorage.getItem(key('dirty'))) queueSync();
  } catch (error) {
    if (session !== currentSession) return;
    if (error.status === 401) expireGoogleConnection();
    else {
      syncStatus = 'Sync paused · ' + error.message;
      renderStatus();
    }
  } finally {
    syncing = false;
  }
}
function signIn() {
  if (syncing || loadingProfiles) return;
  const clientId = googleClientId();
  if (!clientId) {
    openDialog('Connect Google', '<p>Enter the Web OAuth client ID for this installation. Local and Google profiles have separate histories.</p>' +
      '<label>OAuth client ID<input name="client" required pattern="[A-Za-z0-9.-]+[.]apps[.]googleusercontent[.]com"></label>', form => {
      localStorage.setItem(prefix + 'client', form.get('client'));
      signIn();
    }, 'Connect');
    return;
  }
  connectGoogle(clientId).then(async authorization => {
    const connected = googleSession(authorization.token);
    const profile = await connected.profile();
    if (syncing) return;
    if (!profile.sub) throw new Error('Google did not return an account ID.');
    setGoogleConnection({ ...authorization, clientId, sub: profile.sub, email: profile.email ?? 'Google account' });
    testMode = false;
    undo = undefined;
    reload();
    render();
    await discoverProfiles();
  }).catch(error => say(error.message));
}
function activateProfile(profile) {
  trendSelections.clear();
  clearTimeout(syncTimer);
  activeProfile = profile;
  googleConnection.activeProfile = profile;
  cacheGoogleConnection(googleConnection);
  if (profile) localStorage.setItem(profilePreferenceKey(), profile.id);
  undo = undefined;
  visibleHistoryCount = historyPageSize;
  notice.replaceChildren();
  syncStatus = '';
  reload();
  render();
}

async function discoverProfiles() {
  if (!session || syncing || loadingProfiles) return;
  const currentSession = session;
  loadingProfiles = true;
  syncStatus = 'Finding profiles…';
  renderStatus();
  try {
    const found = await currentSession.profiles();
    if (session !== currentSession) return;
    profiles = found;
    const preferred = localStorage.getItem(profilePreferenceKey());
    activateProfile(found.find(profile => profile.id === preferred) ?? found[0]);
  } catch (error) {
    if (session === currentSession) {
      if (error.status === 401) expireGoogleConnection();
      else syncStatus = error.message;
    }
    return;
  } finally {
    if (session === currentSession) {
      loadingProfiles = false;
      renderStatus();
    }
  }
  if (!activeProfile && !editor.open) createProfileDialog();
  else if (activeProfile) await synchronize({ readOnly: !localStorage.getItem(key('dirty')) });
}

function createProfileDialog() {
  if (!session || loadingProfiles || syncing) return;
  openDialog('New habit profile',
    '<label>Profile name<input name="profile" required maxlength="80" pattern="[A-Za-z0-9\\-]+" placeholder="aerry-2611"></label>' +
    '<p>Use letters, numbers, and hyphens. Your spreadsheet will be named habit-tamagotchi- followed by the profile name.</p>' +
    (activeProfile ? '<label class="check"><input type="checkbox" name="copy-habits"> Copy habit settings from ' +
      esc(activeProfile.name) + '</label>' : ''),
    form => {
      const name = form.get('profile');
      if (!validProfileName(name)) throw new Error('Use 1–80 letters, numbers, or hyphens.');
      if (profiles.some(profile => profile.name.toLowerCase() === name.toLowerCase())) {
        throw new Error('A profile with that name already exists.');
      }
      const copy = activeProfile && form.has('copy-habits') ? copyHabitSettings(materializeProfile(operations())) : undefined;
      createProfile(name, copy);
    }, 'Create profile');
}

async function createProfile(name, copy) {
  if (!session || loadingProfiles || syncing) return;
  const currentSession = session;
  loadingProfiles = true;
  syncStatus = 'Creating profile…';
  renderStatus();
  try {
    const profile = await currentSession.createProfile(name);
    if (session !== currentSession) return;
    profiles = [...profiles, profile];
    activateProfile(profile);
    if (copy) {
      const op = { ...copy, id: crypto.randomUUID(), updated: new Date().toISOString(), start: today() };
      localStorage.setItem(key('op:' + op.id), JSON.stringify(op));
      reload();
      render();
    }
    localStorage.setItem(key('dirty'), 'true');
  } catch (error) {
    if (session === currentSession) {
      if (error.status === 401) expireGoogleConnection();
      else {
        syncStatus = '';
        say(error.message);
      }
    }
    return;
  } finally {
    if (session === currentSession) {
      loadingProfiles = false;
      renderStatus();
    }
  }
  await synchronize();
}

async function switchProfile(id) {
  const profile = profiles.find(candidate => candidate.id === id);
  if (!session || !profile || loadingProfiles || syncing || profile.id === activeProfile?.id) {
    renderStatus();
    return;
  }
  activateProfile(profile);
  document.getElementById('habit-profile')?.focus({ preventScroll: true });
  await synchronize({ readOnly: !localStorage.getItem(key('dirty')) });
}

function disconnect() {
  if (syncing || loadingProfiles) return say('Google sync is in progress.');
  setGoogleConnection();
  testMode = false;
  syncStatus = '';
  undo = undefined;
  notice.replaceChildren();
  reload();
  render();
}

const openDialog = (title, body, submit, button) => showDialog(editor, title, body, submit, button);
const pet = createPetPanel(main, () => ({
  ...scene,
  pet: petChoice,
  weather: weatherPreview ?? scene.weather,
  night: nightPreview ?? scene.night,
  treatScope: testMode ? 'test:' + today() : key('treats:' + today()),
  treats: checkInsAvailable() ? state.rewardDates : undefined,
  date: today(),
}));
const { log, logDialog, removeRow, skipPeriod } = createHabitEditor({
  readState: () => state,
  save,
  say,
  showDialog: openDialog,
  onReward: pet.playEarned,
});

function home(previousCanvas) {
  main.append(document.querySelector('#home').content.cloneNode(true));
  main.querySelector('#today-date').textContent = labelDate(today());
  const google = main.querySelector('[data-action=google]');
  if (session) {
    google.textContent = 'Google connected';
    google.dataset.action = 'settings';
  } else if (googleConnection) {
    google.textContent = 'Reconnect Google';
  }
  pet.render(previousCanvas);
  renderCheckIns(main.querySelector('#cards'), state, checkInCategory);
  const previews = [undefined, ...weatherNames.map((_, index) => index + 1)].map(level =>
    '<button type="button" class="link" data-action="weather-preview" data-level="' + (level ?? '') +
    '" aria-pressed="' + (level === weatherPreview) + '">' +
    (level === undefined ? 'Auto' : level + ' · ' + weatherNames[level - 1]) + '</button>');
  const lighting = [[undefined, 'Auto'], [false, 'Day'], [true, 'Night']].map(([night, label]) =>
    '<button type="button" class="link" data-action="lighting-preview" data-mode="' + (night ?? '') +
    '" aria-pressed="' + (night === nightPreview) + '">' + label + '</button>');
  const overlay = weatherOverlayFile(weatherPreview ?? scene.weather, nightPreview ?? scene.night);
  main.insertAdjacentHTML('beforeend', '<div class="weather-previews" role="group" aria-label="Weather preview">' +
    '<strong>Weather preview</strong>' + previews.join('') +
    (weatherPreview === undefined ? '' : '<small>' + (overlay ? 'Overlay level ' + (Number(overlay.match(/level(\d+)/)[1]) + 1) : 'No overlay available') + '</small>') + '</div>' +
    '<div class="weather-previews" role="group" aria-label="Day and night preview"><strong>Lighting preview</strong>' +
    lighting.join('') + '</div>');
}

function connectPrompt(message) {
  if (session) return '<section class="panel padded"><p>Choose or create a habit profile to get started.</p></section>';
  return '<section class="panel padded"><p>' + message + '</p><button type="button" class="soft" data-action="google">' +
    (googleConnection ? 'Reconnect Google' : 'Connect Google') + '</button></section>';
}

function selectCheckInCategory(category) {
  if (!checkInsAvailable() || !Object.hasOwn(habitCategories, category)) return;
  checkInCategory = category;
  const cards = main.querySelector('#cards');
  renderCheckIns(cards, state, checkInCategory);
  cards.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
}

function selectSettingsHabitCategory(category) {
  if (!Object.hasOwn(habitCategories, category)) return;
  settingsHabitCategory = category;
  render();
  document.getElementById('settings-habits-tab-' + category)?.focus({ preventScroll: true });
}

function render() {
  const previousCanvas = main.querySelector('canvas');
  main.replaceChildren();
  const page = ['#history', '#trends', '#settings'].includes(location.hash) ? location.hash : '#home';
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === page) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (!checkInsAvailable()) {
    const title = { '#home': esc(labelDate(today())), '#history': 'History', '#trends': 'Trends', '#settings': 'Settings' }[page];
    main.innerHTML = '<header class="intro"><h1' + (page === '#home' ? ' id="today-date"' : '') + '>' +
      title + (page === '#home' ? '' : '<span>.</span>') + '</h1></header>' +
      connectPrompt('Connect Google to use Habit Tamagotchi.');
  } else if (page === '#history') renderHistory(main, state, visibleHistoryCount, historyCategory);
  else if (page === '#trends') {
    renderTrends(main, state, trendWeeks, selectedHistoryDate(), trendCategory, trendSelections);
    for (const heatmap of main.querySelectorAll('.heatmap-scroll')) {
      const activeDay = heatmap.querySelector('[tabindex="0"]');
      if (activeDay) heatmap.scrollLeft = Math.max(0, activeDay.offsetLeft - heatmap.clientWidth + 24);
    }
  }
  else if (page === '#settings') renderSettings(main, state, Boolean(session), email, petChoice, settingsHabitCategory);
  else home(previousCanvas);
  if (testMode) main.querySelector('.intro')?.insertAdjacentHTML('afterend', '<p class="test-data-status">Test mode · sample check-ins</p>');
  renderStatus();
}

function chooseHistoryDay(date, row, detailDay) {
  const habitId = row.dataset.trendHabit;
  trendSelections.set(habitId, { date, detailDay: Boolean(detailDay) });
  const scrollLeft = row.querySelector('.heatmap-scroll').scrollLeft;
  if (testMode) testDate = date;
  else historicalDate = date;
  render();
  const updatedRow = [...main.querySelectorAll('.trend-row')].find(trend => trend.dataset.trendHabit === habitId);
  updatedRow.querySelector('.heatmap-scroll').scrollLeft = scrollLeft;
  const cell = updatedRow.querySelector('[data-action="history-day"][aria-pressed="true"]');
  cell?.focus({ preventScroll: true });
  cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const { action, habit: id, id: recordId } = target.dataset;
  const date = id ? checkInDate(state.habits[id], today()) : undefined;
  const record = recordId ? state.records.find(row => row.id === recordId) : undefined;
  try {
    switch (action) {
      case 'google': signIn(); break;
      case 'disconnect': disconnect(); break;
      case 'add-habit': habitDialog(state, openDialog, save, say, undefined, settingsHabitCategory); break;
      case 'edit-habit': habitDialog(state, openDialog, save, say, id); break;
      case 'settings': location.hash = 'settings'; break;
      case 'retry': if (activeProfile) synchronize(); else discoverProfiles(); break;
      case 'new-profile': createProfileDialog(); break;
      case 'cancel': editor.close(); break;
      case 'settings-habit-category': selectSettingsHabitCategory(target.dataset.category); break;
      case 'check-in-category': selectCheckInCategory(target.dataset.category); break;
      case 'quick': log(id, date, { value: 1 }, undefined, true); break;
      case 'log': logDialog(id, date, undefined, true); break;
      case 'log-weekday': logDialog(id, target.dataset.date, undefined, false); break;
      case 'backfill': logDialog(id, selectedHistoryDate(), undefined, false); break;
      case 'edit': if (record) logDialog(record.habit, record.date, record, false); break;
      case 'history-day': chooseHistoryDay(target.dataset.date, target.closest('.trend-row'), target.dataset.detailDay); break;
      case 'older-check-ins': {
        const firstOlderIndex = visibleHistoryCount;
        visibleHistoryCount += historyPageSize;
        render();
        main.querySelectorAll('.history-list article')[firstOlderIndex]?.querySelector('button')?.focus();
        break;
      }
      case 'toggle-test-data':
        if (!checkInsAvailable()) break;
        testMode = !testMode;
        trendSelections.clear();
        if (testMode && !testOperations) testOperations = [sampleCheckInJournal(materialize([]))];
        visibleHistoryCount = historyPageSize;
        undo = undefined;
        notice.replaceChildren();
        reload();
        render();
        footer.querySelector('.test-data-toggle').focus({ preventScroll: true });
        break;
      case 'skip': skipPeriod(id, date); break;
      case 'skip-history': skipPeriod(id, selectedHistoryDate()); break;
      case 'resume': removeRow(rowsFor(state, id, date).find(row => row.skip)); break;
      case 'remove': removeRow(record); break;
      case 'weather-preview': {
        const { level } = target.dataset;
        weatherPreview = level === '' ? undefined : Number(level);
        render();
        main.querySelector('[data-action="weather-preview"][data-level="' + level + '"]')?.focus({ preventScroll: true });
        break;
      }
      case 'lighting-preview': {
        const { mode } = target.dataset;
        nightPreview = mode === '' ? undefined : mode === 'true';
        render();
        main.querySelector('[data-action="lighting-preview"][data-mode="' + mode + '"]')?.focus({ preventScroll: true });
        break;
      }
      case 'undo':
        if (undo) {
          save(undo);
          say('Change undone.');
        }
        break;
    }
  } catch (error) {
    say(error.message);
  }
});
footer.addEventListener('change', event => {
  if (event.target.id === 'habit-profile') switchProfile(event.target.value);
});
main.addEventListener('change', event => {
  const { id, value, validity } = event.target;
  if (id === 'pet-choice' && (value === 'pig' || value === 'hedgehog')) {
    petChoice = value;
    localStorage.setItem(petKey, petChoice);
    return;
  }
  if (id === 'history-date' && value && validity.valid) {
    if (testMode) testDate = value;
    else historicalDate = value;
  }
  else if (id === 'history-category') {
    historyCategory = value;
    visibleHistoryCount = historyPageSize;
  }
  else if (id === 'trend-category') trendCategory = value;
  else if (id === 'trend-range' && trendRanges.includes(Number(value))) trendWeeks = Number(value);
  else return;
  render();
  document.getElementById(id)?.focus({ preventScroll: true });
});
main.addEventListener('keydown', event => {
  const { action, category } = event.target.dataset;
  if (action === 'check-in-category' || action === 'settings-habit-category') {
    const categories = Object.keys(habitCategories);
    const index = categories.indexOf(category);
    const options = {
      ArrowLeft: categories[(index + categories.length - 1) % categories.length],
      ArrowRight: categories[(index + 1) % categories.length],
      Home: categories[0],
      End: categories.at(-1),
    };
    if (!Object.hasOwn(options, event.key)) return;
    event.preventDefault();
    const select = action === 'check-in-category' ? selectCheckInCategory : selectSettingsHabitCategory;
    select(options[event.key]);
    return;
  }
  if (event.target.dataset.action !== 'history-day') return;
  const offsets = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  if (!Object.hasOwn(offsets, event.key)) return;
  event.preventDefault();
  const date = shift(event.target.dataset.date, offsets[event.key]);
  const row = event.target.closest('.trend-row');
  const detailDay = event.target.dataset.detailDay;
  const lane = detailDay ? '[data-detail-day]' : ':not([data-detail-day])';
  if (row.querySelector('[data-action="history-day"][data-date="' + date + '"]' + lane)) chooseHistoryDay(date, row, detailDay);
});
main.addEventListener('submit', event => submitSettings(event, save, say));
addEventListener('hashchange', () => {
  pet.reset();
  render();
});
addEventListener('storage', event => {
  if (event.key?.startsWith(key('op:'))) {
    reload();
    if (!editor.open && !main.contains(document.activeElement)) render();
  }
});
addEventListener('online', queueSync);
function refreshCheckIns() {
  if (!testMode && !document.hidden) synchronize({ readOnly: true });
}
document.addEventListener('visibilitychange', refreshCheckIns);
let lastDate = today();
setInterval(() => {
  if (checkInsAvailable()) scene = sceneState(state);
  if (lastDate !== today()) {
    lastDate = today();
    reload();
    if (!editor.open && !main.contains(document.activeElement)) render();
  }
}, 30000);
setGoogleConnection(restoreGoogleConnection(googleClientId()));
reload();
render();
if (session) discoverProfiles();
