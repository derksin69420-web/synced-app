import { addDays, set } from "date-fns";
import { buildEvent } from "./calendar";

export function createDemoPayload(keywordColors) {
  const now = new Date();
  const baseMorning = set(now, { hours: 9, minutes: 0, seconds: 0, milliseconds: 0 });
  const baseAfternoon = set(now, { hours: 15, minutes: 0, seconds: 0, milliseconds: 0 });
  const baseEvening = set(now, { hours: 18, minutes: 0, seconds: 0, milliseconds: 0 });

  const demoCanvasEvents = [
    buildEvent(
      {
        title: "Mechanics Homework 07",
        start: addDays(baseAfternoon, 1).toISOString(),
        end: addDays(set(baseAfternoon, { hours: 16, minutes: 0 }), 1).toISOString(),
        category: "Canvas",
        source: "canvas",
        notes: "Finish force diagrams and submit to Canvas.",
        icon: "canvas",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Spanish Quiz",
        start: addDays(baseMorning, 2).toISOString(),
        end: addDays(set(baseMorning, { hours: 10, minutes: 0 }), 2).toISOString(),
        category: "Canvas",
        source: "canvas",
        notes: "Vocabulary unit 6 quiz.",
        icon: "canvas",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Computing Lab 4",
        start: addDays(baseAfternoon, 4).toISOString(),
        end: addDays(set(baseAfternoon, { hours: 17, minutes: 0 }), 4).toISOString(),
        category: "Canvas",
        source: "canvas",
        notes: "Upload the intro computing lab write-up.",
        icon: "canvas",
      },
      keywordColors,
    ),
  ];

  const demoEvents = [
    buildEvent(
      {
        title: "Lacrosse practice",
        start: addDays(baseEvening, 0).toISOString(),
        end: addDays(set(baseEvening, { hours: 19, minutes: 30 }), 0).toISOString(),
        category: "Sports",
        source: "manual",
        notes: "Stick work and team install.",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Lift session",
        start: addDays(set(now, { hours: 7, minutes: 30, seconds: 0, milliseconds: 0 }), 1).toISOString(),
        end: addDays(set(now, { hours: 8, minutes: 30, seconds: 0, milliseconds: 0 }), 1).toISOString(),
        category: "Sports",
        source: "manual",
        notes: "Lower body focus.",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Study session",
        start: addDays(baseAfternoon, 0).toISOString(),
        end: addDays(set(baseAfternoon, { hours: 16, minutes: 30 }), 0).toISOString(),
        category: "Study",
        source: "manual",
        notes: "Review equations before practice.",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Email professor",
        start: addDays(set(now, { hours: 11, minutes: 0, seconds: 0, milliseconds: 0 }), 0).toISOString(),
        end: addDays(set(now, { hours: 11, minutes: 20, seconds: 0, milliseconds: 0 }), 0).toISOString(),
        category: "Personal",
        source: "manual",
        notes: "Ask about office hours.",
      },
      keywordColors,
    ),
  ];

  return {
    events: demoEvents,
    canvasEvents: demoCanvasEvents,
    chatMessages: [],
    profile: {
      name: "Alex Carter",
      school: "SMU",
      avatar: "",
    },
    stats: {
      xp: 120,
      streak: 2,
      lastPerfectDay: null,
      totalCompleted: 4,
    },
  };
}

export async function runDemoAssistantTurn({ userMessage, events, keywordColors }) {
  const lowered = userMessage.toLowerCase();

  if (lowered.includes("what do i have due this week")) {
    const dueThisWeek = events
      .filter((event) => event.source === "canvas")
      .slice(0, 4)
      .map((event) => event.title);

    return {
      reply: dueThisWeek.length
        ? `This week you have ${dueThisWeek.join(", ")} coming up.`
        : "You do not have any Canvas items due this week yet.",
      actions: [],
    };
  }

  const addMatch = lowered.match(/(?:add|i have)\s(.+?)\s(?:tomorrow|today)(?:\sat\s)(\d{1,2})(?::(\d{2}))?\s?(am|pm)/i);
  if (addMatch) {
    const [, title, hourRaw, minuteRaw, meridiem] = addMatch;
    let hours = Number(hourRaw);
    if (meridiem.toLowerCase() === "pm" && hours !== 12) hours += 12;
    if (meridiem.toLowerCase() === "am" && hours === 12) hours = 0;
    const minutes = Number(minuteRaw || "0");
    const dayOffset = lowered.includes("tomorrow") ? 1 : 0;
    const start = addDays(
      set(new Date(), { hours, minutes, seconds: 0, milliseconds: 0 }),
      dayOffset,
    );
    const end = addDays(
      set(new Date(), { hours: hours + 1, minutes, seconds: 0, milliseconds: 0 }),
      dayOffset,
    );

    return {
      reply: `I drafted ${title} for review.`,
      actions: [
        {
          type: "create_event",
          title: title.trim().replace(/^\w/, (letter) => letter.toUpperCase()),
          start: start.toISOString(),
          end: end.toISOString(),
          category: "Study",
          notes: "Created in demo mode.",
        },
      ],
    };
  }

  return {
    reply:
      "Demo mode can answer due-this-week questions and stage simple events like 'add study session tomorrow at 3pm'.",
    actions: [],
  };
}

export async function parseScheduleImageDemo(keywordColors) {
  const now = new Date();
  const events = [
    buildEvent(
      {
        title: "Lacrosse practice",
        start: addDays(set(now, { hours: 18, minutes: 0, seconds: 0, milliseconds: 0 }), 2).toISOString(),
        end: addDays(set(now, { hours: 19, minutes: 30, seconds: 0, milliseconds: 0 }), 2).toISOString(),
        category: "Sports",
        source: "image",
        notes: "Demo extraction from uploaded schedule image.",
        icon: "camera",
      },
      keywordColors,
    ),
    buildEvent(
      {
        title: "Away game vs TCU",
        start: addDays(set(now, { hours: 14, minutes: 0, seconds: 0, milliseconds: 0 }), 4).toISOString(),
        end: addDays(set(now, { hours: 16, minutes: 0, seconds: 0, milliseconds: 0 }), 4).toISOString(),
        category: "Sports",
        source: "image",
        notes: "Demo extraction from uploaded schedule image.",
        icon: "camera",
      },
      keywordColors,
    ),
  ];

  return {
    summary: "Demo mode read the image and drafted a likely practice block plus game day events.",
    events,
  };
}
