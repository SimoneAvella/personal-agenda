export function getWeekDates(startDate = new Date()) {
  const weekStart = new Date(startDate);
  // Trova il lunedì della settimana (Lunedì = 1, Domenica = 0)
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() === 0 ? 6 : weekStart.getDay() - 1));
  
  const weekdays = ["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"];
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const dayName = weekdays[i];
    const dayNum = d.getDate();
    const monthNum = String(d.getMonth() + 1).padStart(2, '0');
    days.push(`${dayName} ${dayNum}/${monthNum}`);
  }
  return days;
}

export function getTodayString() {
  const d = new Date();
  const weekdays = ["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"];
  const dayNum = d.getDate();
  const monthNum = String(d.getMonth() + 1).padStart(2, '0');
  const dayIndex = d.getDay() === 0 ? 6 : d.getDay() - 1;
  return `${weekdays[dayIndex]} ${dayNum}/${monthNum}`;
}

export function parseTime(text) {
  if (!text) return null;
  const timeMatch = text.match(/\b([01]?\d|2[0-3])[:. ]([0-5]\d)\b/);
  if (timeMatch) return `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
  const hourEndMatch = text.match(/\b([01]?\d|2[0-3])\b\s*$/);
  if (hourEndMatch) return `${hourEndMatch[1].padStart(2, '0')}:00`;
  const hourStartMatch = text.match(/^\s*\b([01]?\d|2[0-3])\b/);
  if (hourStartMatch) return `${hourStartMatch[1].padStart(2, '0')}:00`;
  return null;
}

export function stripTime(text) {
  if (!text) return "";
  let cleaned = text;
  cleaned = cleaned.replace(/\b([01]?\d|2[0-3])[:. ]([0-5]\d)\b/g, "");
  cleaned = cleaned.replace(/\b([01]?\d|2[0-3])\b\s*$/, "");
  cleaned = cleaned.replace(/^\s*\b([01]?\d|2[0-3])\b/g, "");
  return cleaned.trim();
}

const WEEKDAYS_IT = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];

export function getWeekStartMonday(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (d.getDay() === 0 ? 6 : d.getDay() - 1));
  return d;
}

export function parseDayKeyToDate(dayKey, referenceDate = new Date()) {
  if (!dayKey || dayKey === "Backlog" || dayKey === "Trash") return null;
  const match = String(dayKey).match(/(\d{1,2})\/(\d{2})/);
  if (!match) return null;

  const dayNum = parseInt(match[1], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  const refYear = referenceDate.getFullYear();

  const weekdayPrefix = WEEKDAYS_IT.findIndex((name) => String(dayKey).startsWith(name));
  const candidates = [];

  for (const year of [refYear - 1, refYear, refYear + 1]) {
    const d = new Date(year, monthIdx, dayNum);
    if (d.getFullYear() === year && d.getMonth() === monthIdx && d.getDate() === dayNum) {
      candidates.push(d);
    }
  }

  if (candidates.length === 0) return null;

  const refMs = referenceDate.getTime();
  if (weekdayPrefix !== -1) {
    const jsWeekday = (weekdayPrefix + 1) % 7;
    const matchingWeekday = candidates.filter(
      (d) => d.getDay() === jsWeekday && Math.abs(d.getTime() - refMs) < 190 * 24 * 60 * 60 * 1000
    );
    if (matchingWeekday.length > 0) {
      matchingWeekday.sort((a, b) => Math.abs(a.getTime() - refMs) - Math.abs(b.getTime() - refMs));
      return matchingWeekday[0];
    }
  }

  candidates.sort((a, b) => Math.abs(a.getTime() - refMs) - Math.abs(b.getTime() - refMs));
  return candidates[0];
}
