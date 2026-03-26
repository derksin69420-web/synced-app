import {
  addDays,
  addMinutes,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  set,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";

export function toDate(value) {
  return value instanceof Date ? value : parseISO(value);
}

export function formatDayLabel(date) {
  return format(toDate(date), "EEE, MMM d");
}

export function formatTimeRange(event) {
  if (event.allDay) return "All day";
  return `${format(toDate(event.start), "h:mm a")} - ${format(
    toDate(event.end),
    "h:mm a",
  )}`;
}

export function getMonthGrid(date) {
  const start = startOfWeek(startOfMonth(date), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(date), { weekStartsOn: 0 });
  const days = [];
  let current = start;

  while (current <= end) {
    days.push({
      date: current,
      inMonth: isSameMonth(current, date),
      isToday: isSameDay(current, new Date()),
    });
    current = addDays(current, 1);
  }

  return days;
}

export function getWeekDays(date) {
  const start = startOfWeek(date, { weekStartsOn: 0 });
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function isEventOnDay(event, date) {
  const start = toDate(event.start);
  const end = toDate(event.end);
  const dayStart = startOfDay(date);
  const dayEnd = endOfDay(date);
  return start <= dayEnd && end >= dayStart;
}

export function startOfDayIso(date = new Date()) {
  return startOfDay(date).toISOString();
}

export function buildDateFromNaturalLanguage(parsedDate, parsedTime = "09:00") {
  const [hours, minutes] = parsedTime.split(":").map(Number);
  return set(parsedDate, {
    hours,
    minutes,
    seconds: 0,
    milliseconds: 0,
  });
}

export function createDefaultEnd(start, minutes = 60) {
  return addMinutes(start, minutes);
}
