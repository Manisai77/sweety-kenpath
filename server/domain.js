export const SLOTS = Object.freeze(['Morning (fasting)', 'After breakfast', 'After lunch', 'After dinner']);

export function todayIn(zone = 'Asia/Kolkata', now = new Date()) {
  const fields = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now).map(x => [x.type, x.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export function reportRanges(date) {
  if (!validDate(date)) throw new Error('Invalid report date');
  const [year, month] = date.split('-').map(Number);
  const iso = (day) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
  const previousStart = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  return { daily: [date, date], monthToDate: [iso(1), date], monthly: [previousStart, iso(0)] };
}
export function validateReading(input, today) {
  const { date, slot, glucose } = input ?? {};
  if (!validDate(date)) return 'Please select a valid date.';
  if (date > today) return 'Date cannot be in the future.';
  if (!Number.isInteger(slot) || slot < 1 || slot > 4) return 'Please choose one of the four time slots.';
  if (glucose === '' || glucose == null) return 'Please enter a glucose value.';
  if (!Number.isInteger(glucose) || glucose < 40 || glucose > 600) return 'Value must be a whole number between 40 and 600 mg/dL.';
  return null;
}

