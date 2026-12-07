const records = new Map();
const locks = new Map();
const listeners = new Set();
let settings;
const initialTargets = [20, 50, 20, null, 3, 5, null, 10];
const metadata = { fromCache: false };
const roster = [1, 2, 3].flatMap(team => [1, 2].map(person => ({
  code: 'CS ' + String((team - 1) * 2 + person).padStart(3, '0'),
  name: 'CS DEMO ' + team + '.' + person,
  team: 'DMF ' + team,
})));
const snapshot = (id, value) => ({ id, data: () => value, exists: () => value !== undefined, metadata });
const collectionSnapshot = entries => ({ docs: Array.from(entries, ([id, value]) => snapshot(id, value)), metadata });
function watch(read, next) {
  const notify = () => next(read());
  listeners.add(notify);
  queueMicrotask(() => { if (listeners.has(notify)) notify(); });
  return () => listeners.delete(notify);
}
function publish() {
  for (const notify of [...listeners]) notify();
}

export async function connect() {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  for (const { code } of roster.filter((_, index) => index % 2 === 0)) {
    records.set(date + '|' + code, { date, csCode: code, reportStatus: 'sent', attendance: 'Hadir', numbers: [15, 40, 8, 0, 3, 2, 0, 8] });
  }
}
export const watchWorkspace = next => watch(() => snapshot('demo', { active: true, roster }), next);
export const watchTargets = next => watch(() => snapshot('targets', settings), next);
export const watchTargetDays = next => watch(() => collectionSnapshot(locks), next);
export const watchRecord = (_section, key, next) => watch(() => snapshot(key, records.get(key)), next);
export function watchDaily({ date, csCode, dates, startDate, endDate }, next) {
  return watch(() => collectionSnapshot([...records].filter(([, record]) =>
    (!date || record.date === date) && (!csCode || record.csCode === csCode) &&
    (!dates || dates.includes(record.date)) && (!startDate || record.date >= startDate) &&
    (!endDate || record.date <= endDate))), next);
}
export async function saveRecord(_section, key, patch) {
  records.set(key, { ...records.get(key), ...patch });
  if (!locks.has(patch.date)) {
    const values = [...(settings?.values ?? initialTargets)];
    if (new Date(patch.date).getUTCDay() === 4) values[1] = settings?.thursdayTarget ?? 300;
    locks.set(patch.date, { date: patch.date, values });
  }
  publish();
  return locks.get(patch.date).values;
}
export async function saveTargets(values, thursdayTarget) {
  settings = { values, thursdayTarget };
  publish();
}
