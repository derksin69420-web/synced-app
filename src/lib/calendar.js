import ICAL from "ical.js";
import {
  addDays,
  differenceInCalendarDays,
  endOfWeek,
  format,
  isSameDay,
  isWithinInterval,
  parseISO,
  startOfToday,
  startOfMonth,
  startOfWeek,
} from "date-fns";

const CATEGORY_COLORS = {
  Canvas: "#7c9bff",
  Personal: "#7ce6ff",
  Sports: "#41c7b9",
  Social: "#ff9ed9",
  Study: "#ffd166",
};

export function inferEventColor(text, keywordColors = {}) {
  const lowered = text.toLowerCase();
  for (const [keyword, color] of Object.entries(keywordColors)) {
    if (lowered.includes(keyword.toLowerCase())) {
      return color;
    }
  }
  return null;
}

export function normalizeCategory(event) {
  if (event.source === "canvas") return "Canvas";
  if (/game|practice|lift|training|scrimmage/i.test(event.title)) return "Sports";
  if (/study|exam|quiz|assignment|homework/i.test(event.title)) return "Study";
  if (/birthday|hang|party|dinner/i.test(event.title)) return "Social";
  return event.category || "Personal";
}

export function buildEvent(partial, keywordColors) {
  const color =
    partial.color ||
    inferEventColor(`${partial.title} ${partial.notes || ""}`, keywordColors) ||
    CATEGORY_COLORS[partial.category] ||
    CATEGORY_COLORS[normalizeCategory(partial)] ||
    "#7ce6ff";

  return {
    id: partial.id || crypto.randomUUID(),
    title: partial.title,
    start: partial.start,
    end: partial.end || partial.start,
    allDay: partial.allDay ?? false,
    category: partial.category || normalizeCategory(partial),
    source: partial.source || "manual",
    color,
    completed: partial.completed ?? false,
    icon: partial.icon || (partial.source === "canvas" ? "canvas" : "spark"),
    notes: partial.notes || "",
    location: partial.location || "",
    createdAt: partial.createdAt || new Date().toISOString(),
    updatedAt: partial.updatedAt || new Date().toISOString(),
  };
}

export async function parseCanvasFeed(url, keywordColors) {
  const response = await fetch(
    `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
  );
  if (!response.ok) {
    throw new Error(`Canvas sync failed with HTTP ${response.status}.`);
  }
  const text = await response.text();
  const jcal = ICAL.parse(text);
  const component = new ICAL.Component(jcal);
  const events = component.getAllSubcomponents("vevent");

  return events.map((vevent) => {
    const parsed = new ICAL.Event(vevent);
    const startDate = parsed.startDate.toJSDate();
    const endDate = parsed.endDate?.toJSDate() || parsed.startDate.toJSDate();
    const title = parsed.summary || "Canvas assignment";
    const notes = parsed.description || "";
    const allDay = parsed.startDate.isDate;
    return buildEvent(
      {
        id: `canvas-${parsed.uid || crypto.randomUUID()}`,
        title,
        start: startDate.toISOString(),
        end: endDate.toISOString(),
        allDay,
        source: "canvas",
        category: "Canvas",
        notes,
        location: parsed.location || "",
        icon: "canvas",
      },
      keywordColors,
    );
  });
}

export function sortEvents(events) {
  return [...events].sort(
    (a, b) => parseISO(a.start).getTime() - parseISO(b.start).getTime(),
  );
}

export function getMonthGrid(yearOrDate, maybeMonth) {
  const baseDate =
    yearOrDate instanceof Date
      ? yearOrDate
      : new Date(yearOrDate, maybeMonth, 1);
  const firstVisibleDay = startOfWeek(startOfMonth(baseDate), { weekStartsOn: 0 });

  return Array.from({ length: 6 }, (_, weekIndex) =>
    Array.from({ length: 7 }, (_, dayIndex) =>
      addDays(firstVisibleDay, weekIndex * 7 + dayIndex),
    ),
  );
}

export function getWeekDays(date) {
  const weekStart = startOfWeek(date, { weekStartsOn: 0 });
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export function getEventsForDay(events, date) {
  return sortEvents(
    events.filter((event) => {
      const start = parseISO(event.start);
      const end = parseISO(event.end);
      return isWithinInterval(date, { start, end }) || isSameDay(start, date);
    }),
  );
}

export function getTodayItems(events) {
  return getEventsForDay(events, startOfToday());
}

export function getWeekSummary(events) {
  const weekStart = startOfWeek(new Date(), { weekStartsOn: 0 });
  const weekEnd = endOfWeek(new Date(), { weekStartsOn: 0 });
  const completed = events.filter(
    (event) =>
      event.completed &&
      isWithinInterval(parseISO(event.updatedAt), { start: weekStart, end: weekEnd }),
  );

  const byCategory = completed.reduce((accumulator, event) => {
    accumulator[event.category] = (accumulator[event.category] || 0) + 1;
    return accumulator;
  }, {});

  const bestCategory =
    Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0]?.[0] || "everything";

  return {
    completedCount: completed.length,
    bestCategory,
    message:
      completed.length > 0
        ? `You crushed ${completed.length} tasks this week and stayed especially sharp with ${bestCategory.toLowerCase()}.`
        : "Start checking things off and your weekly recap will show up here.",
  };
}

export function getMotivationalMessage(progress) {
  if (progress >= 1) return "Locked in. Today is officially handled.";
  if (progress >= 0.75) return "You are on fire. Finish the strong way.";
  if (progress >= 0.4) return "Momentum looks good. Keep stacking wins.";
  return "Start with one thing and let the day open up.";
}

export function updateStatsForCompletion(state, previousEvent, nextEvent) {
  if (previousEvent.completed === nextEvent.completed) return state.stats;

  const xpDelta = nextEvent.completed ? 25 : -25;
  const totalCompletedDelta = nextEvent.completed ? 1 : -1;
  const stats = {
    ...state.stats,
    xp: Math.max(0, state.stats.xp + xpDelta),
    totalCompleted: Math.max(0, state.stats.totalCompleted + totalCompletedDelta),
  };

  const todayItems = getTodayItems([...state.events, ...state.canvasEvents]).map((event) =>
    event.id === nextEvent.id ? nextEvent : event,
  );

  if (todayItems.length && todayItems.every((item) => item.completed)) {
    const todayKey = format(new Date(), "yyyy-MM-dd");
    if (stats.lastPerfectDay !== todayKey) {
      const yesterdayKey = format(addDays(new Date(), -1), "yyyy-MM-dd");
      stats.streak =
        stats.lastPerfectDay === yesterdayKey ? state.stats.streak + 1 : 1;
      stats.lastPerfectDay = todayKey;
    }
  }

  return stats;
}

export function findBestEventMatch(events, query) {
  const normalizedQuery = query.toLowerCase().trim();
  if (!normalizedQuery) return null;

  const scored = events.map((event) => {
    const title = event.title.toLowerCase();
    const notes = event.notes.toLowerCase();
    let score = 0;

    if (title === normalizedQuery) score += 10;
    if (title.includes(normalizedQuery)) score += 7;
    if (`${title} ${notes}`.includes(normalizedQuery)) score += 4;

    const queryTokens = normalizedQuery.split(/\s+/);
    for (const token of queryTokens) {
      if (title.includes(token)) score += 2;
      if (notes.includes(token)) score += 1;
    }

    score += Math.max(0, 7 - Math.abs(differenceInCalendarDays(parseISO(event.start), new Date())));

    return { event, score };
  });

  return scored.sort((a, b) => b.score - a.score)[0]?.score > 0
    ? scored.sort((a, b) => b.score - a.score)[0].event
    : null;
}

export function formatEventsForPrompt(events) {
  return sortEvents(events).map((event) => ({
    id: event.id,
    title: event.title,
    start: event.start,
    end: event.end,
    category: event.category,
    source: event.source,
    completed: event.completed,
    notes: event.notes,
  }));
}

export function refreshEventColors(events, keywordColors) {
  return events.map((event) =>
    buildEvent(
      {
        ...event,
        updatedAt: event.updatedAt,
        createdAt: event.createdAt,
      },
      keywordColors,
    ),
  );
}
