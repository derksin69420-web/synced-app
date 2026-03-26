const STORAGE_KEY = "synced-app-state-v1";
const OPENAI_KEY_STORAGE = "synced_openai_key";
const WELCOME_STORAGE = "synced_welcome_complete";

const defaultState = {
  settings: {
    canvasUrl: "",
    openaiModel: "gpt-4.1-mini",
    subscription: {
      tier: "Synced Pro",
      status: "active",
      renewalDate: "2026-04-26",
    },
    keywordColors: {
      lacrosse: "#41c7b9",
      equations: "#ff6b6b",
      biology: "#8f7cff",
      history: "#f0ae63",
      chemistry: "#4da2ff",
    },
    timeDefaults: {
      morning: "09:00",
      afternoon: "14:30",
      evening: "18:00",
      night: "20:30",
    },
    profile: {
      name: "",
      school: "",
      avatar: "",
    },
  },
  ui: {
    activeTab: "today",
    calendarView: "month",
    demoMode: false,
  },
  events: [],
  canvasEvents: [],
  chatMessages: [],
  stats: {
    xp: 0,
    streak: 0,
    lastPerfectDay: null,
    totalCompleted: 0,
  },
  sync: {
    lastCanvasSync: null,
    canvasError: "",
  },
};

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState;
    const parsed = JSON.parse(raw);
    return {
      ...defaultState,
      ...parsed,
      settings: {
        ...defaultState.settings,
        ...parsed.settings,
        keywordColors: {
          ...defaultState.settings.keywordColors,
          ...parsed.settings?.keywordColors,
        },
        timeDefaults: {
          ...defaultState.settings.timeDefaults,
          ...parsed.settings?.timeDefaults,
        },
        profile: {
          ...defaultState.settings.profile,
          ...parsed.settings?.profile,
        },
        subscription: {
          ...defaultState.settings.subscription,
          ...parsed.settings?.subscription,
        },
      },
      ui: {
        ...defaultState.ui,
        ...parsed.ui,
      },
      stats: {
        ...defaultState.stats,
        ...parsed.stats,
      },
      sync: {
        ...defaultState.sync,
        ...parsed.sync,
      },
      events: parsed.events ?? defaultState.events,
      canvasEvents: parsed.canvasEvents ?? [],
      chatMessages: parsed.chatMessages ?? defaultState.chatMessages,
    };
  } catch (error) {
    console.error("Failed to load Synced state", error);
    return defaultState;
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function loadOpenAIKey() {
  return localStorage.getItem(OPENAI_KEY_STORAGE) || "";
}

export function saveOpenAIKey(key) {
  localStorage.setItem(OPENAI_KEY_STORAGE, key.trim());
}

export function loadWelcomeComplete() {
  return localStorage.getItem(WELCOME_STORAGE) === "true";
}

export function saveWelcomeComplete(value = true) {
  localStorage.setItem(WELCOME_STORAGE, String(value));
}

export { defaultState };
