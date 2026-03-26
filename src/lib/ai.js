import {
  addMinutes,
  endOfWeek,
  format,
  isWithinInterval,
  parseISO,
  startOfToday,
  startOfWeek,
} from "date-fns";
import {
  buildEvent,
  findBestEventMatch,
  formatEventsForPrompt,
  updateStatsForCompletion,
} from "./calendar";

async function callOpenAI({ apiKey, model, messages, responseFormat }) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      response_format: responseFormat,
    }),
  });

  if (!response.ok) {
    const details = await response.text();
    throw new Error(details || "OpenAI request failed.");
  }

  const payload = await response.json();
  return payload.choices?.[0]?.message?.content;
}

const assistantSchema = {
  type: "json_schema",
  json_schema: {
    name: "synced_chat_turn",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        reply: { type: "string" },
        actions: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              type: {
                type: "string",
                enum: [
                  "create_event",
                  "move_event",
                  "complete_event",
                  "delete_event",
                  "answer",
                ],
              },
              title: { type: "string" },
              eventQuery: { type: "string" },
              start: { type: "string" },
              end: { type: "string" },
              category: { type: "string" },
              notes: { type: "string" },
              completed: { type: "boolean" },
            },
            required: ["type"],
          },
        },
      },
      required: ["reply", "actions"],
    },
  },
};

const imageSchema = {
  type: "json_schema",
  json_schema: {
    name: "synced_image_extract",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        summary: { type: "string" },
        events: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            properties: {
              title: { type: "string" },
              start: { type: "string" },
              end: { type: "string" },
              category: { type: "string" },
              notes: { type: "string" },
            },
            required: ["title", "start", "end", "category", "notes"],
          },
        },
      },
      required: ["summary", "events"],
    },
  },
};

export async function runAssistantTurn({
  apiKey,
  model,
  userMessage,
  events,
  settings,
}) {
  const today = startOfToday();
  const thisWeek = events.filter((event) =>
    isWithinInterval(parseISO(event.start), {
      start: startOfWeek(today, { weekStartsOn: 0 }),
      end: endOfWeek(today, { weekStartsOn: 0 }),
    }),
  );

  const content = await callOpenAI({
    apiKey,
    model,
    messages: [
      {
        role: "system",
        content: [
          "You are Synced, an AI planner for a student athlete.",
          "You always have full awareness of the user's live calendar and tasks.",
          "If an event appears in context, do not claim it is missing.",
          "Prefer exact existing titles when moving, completing, or deleting events.",
          "For recurring requests, expand them into one create_event action per occurrence.",
          "If the user asks what is due this week, answer from the provided events and do not invent actions.",
          "Return concise, confident replies and only the actions that should be applied.",
          `Natural language defaults: ${JSON.stringify(settings.timeDefaults)}.`,
          `Today is ${format(today, "yyyy-MM-dd")}.`,
        ].join(" "),
      },
      {
        role: "user",
        content: JSON.stringify({
          request: userMessage,
          allEvents: formatEventsForPrompt(events),
          thisWeek: formatEventsForPrompt(thisWeek),
        }),
      },
    ],
    responseFormat: assistantSchema,
  });

  return JSON.parse(content);
}

export function applyAssistantActions({ state, actions }) {
  let nextEvents = [...state.events];
  let nextStats = state.stats;
  let summaryLines = [];

  for (const action of actions) {
    if (action.type === "create_event") {
      const start = action.start;
      const end =
        action.end ||
        addMinutes(parseISO(action.start), 60).toISOString();
      const event = buildEvent(
        {
          title: action.title || "New event",
          start,
          end,
          category: action.category || "Personal",
          notes: action.notes || "",
          source: "ai",
        },
        state.settings.keywordColors,
      );
      nextEvents.unshift(event);
      summaryLines.push(`Added ${event.title}.`);
    }

    if (action.type === "move_event") {
      const match = findBestEventMatch(nextEvents, action.eventQuery || action.title || "");
      if (match) {
        const movedStart = action.start || match.start;
        const movedEnd =
          action.end ||
          (movedStart
            ? addMinutes(parseISO(movedStart), 60).toISOString()
            : match.end);
        nextEvents = nextEvents.map((event) =>
          event.id === match.id
            ? {
                ...event,
                start: movedStart,
                end: movedEnd,
                updatedAt: new Date().toISOString(),
              }
            : event,
        );
        summaryLines.push(`Moved ${match.title}.`);
      }
    }

    if (action.type === "complete_event") {
      const match = findBestEventMatch(nextEvents, action.eventQuery || action.title || "");
      if (match) {
        const updatedEvent = {
          ...match,
          completed: action.completed ?? true,
          updatedAt: new Date().toISOString(),
        };
        nextStats = updateStatsForCompletion(
          { ...state, events: nextEvents, stats: nextStats },
          match,
          updatedEvent,
        );
        nextEvents = nextEvents.map((event) =>
          event.id === match.id
            ? updatedEvent
            : event,
        );
        summaryLines.push(
          `${action.completed === false ? "Reopened" : "Completed"} ${match.title}.`,
        );
      }
    }

    if (action.type === "delete_event") {
      const match = findBestEventMatch(nextEvents, action.eventQuery || action.title || "");
      if (match) {
        nextEvents = nextEvents.filter((event) => event.id !== match.id);
        summaryLines.push(`Removed ${match.title}.`);
      }
    }
  }

  return { nextEvents, nextStats, summary: summaryLines.join(" ") };
}

export async function parseScheduleImage({
  apiKey,
  model,
  fileDataUrl,
  settings,
}) {
  const content = await callOpenAI({
    apiKey,
    model,
    messages: [
      {
        role: "system",
        content: [
          "Extract schedule items from this image for a student planning app.",
          "Return only events that clearly appear in the image.",
          "Convert dates and times into ISO 8601 values with local offsets when possible.",
          "Use category Sports for games, practices, lifts, workouts, and travel.",
          `Natural language defaults: ${JSON.stringify(settings.timeDefaults)}.`,
        ].join(" "),
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Extract the events shown in this schedule image.",
          },
          {
            type: "image_url",
            image_url: {
              url: fileDataUrl,
            },
          },
        ],
      },
    ],
    responseFormat: imageSchema,
  });

  return JSON.parse(content);
}
