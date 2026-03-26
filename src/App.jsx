import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Camera,
  Check,
  Flame,
  Home,
  MessageSquareText,
  RefreshCcw,
  Settings as SettingsIcon,
  Sparkles,
  Trophy,
  Upload,
} from "lucide-react";
import {
  addDays,
  addMonths,
  addWeeks,
  format,
  isSameDay,
  isSameMonth,
  parseISO,
  subMonths,
  subWeeks,
} from "date-fns";
import {
  loadOpenAIKey,
  loadState,
  loadWelcomeComplete,
  saveOpenAIKey,
  saveState,
  saveWelcomeComplete,
} from "./lib/storage";
import {
  buildEvent,
  refreshEventColors,
  getEventsForDay,
  getMotivationalMessage,
  getMonthGrid,
  getTodayItems,
  getWeekDays,
  getWeekSummary,
  parseCanvasFeed,
  sortEvents,
  updateStatsForCompletion,
} from "./lib/calendar";
import {
  createDemoPayload,
  parseScheduleImageDemo,
  runDemoAssistantTurn,
} from "./lib/demo";
import { formatDayLabel, formatTimeRange } from "./lib/date";
import {
  applyAssistantActions,
  parseScheduleImage,
  runAssistantTurn,
} from "./lib/ai";

const navItems = [
  { id: "chat", label: "Chat", icon: MessageSquareText },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "today", label: "Today", icon: Home },
  { id: "stats", label: "Stats", icon: Trophy },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

const celebrationMessages = [
  "Locked in",
  "You’re on fire",
  "Everything handled",
  "Day complete",
];

function App() {
  const [state, setState] = useState(loadState);
  const [apiKey, setApiKey] = useState(loadOpenAIKey);
  const [welcomeKey, setWelcomeKey] = useState(loadOpenAIKey);
  const [showWelcome, setShowWelcome] = useState(!loadWelcomeComplete());
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [pendingReview, setPendingReview] = useState(null);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isCanvasLoading, setIsCanvasLoading] = useState(false);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const fileInputRef = useRef(null);

  const allEvents = useMemo(
    () => sortEvents([...state.events, ...state.canvasEvents]),
    [state.events, state.canvasEvents],
  );

  const todayItems = useMemo(() => getTodayItems(allEvents), [allEvents]);
  const completedToday = todayItems.filter((item) => item.completed).length;
  const progress = todayItems.length ? completedToday / todayItems.length : 0;
  const weekSummary = useMemo(() => getWeekSummary(allEvents), [allEvents]);

  useEffect(() => {
    saveState(state);
  }, [state]);

  useEffect(() => {
    if (!state.settings.canvasUrl) return;
    refreshCanvas(false);
  }, [state.settings.canvasUrl]);

  useEffect(() => {
    if (progress === 1 && todayItems.length > 0) {
      setCelebrate(true);
      const timer = setTimeout(() => setCelebrate(false), 2200);
      return () => clearTimeout(timer);
    }
  }, [progress, todayItems.length]);

  function updateState(partial) {
    setState((current) => ({ ...current, ...partial }));
  }

  function updateSettings(nextSettings) {
    setState((current) => ({
      ...current,
      settings: {
        ...current.settings,
        ...nextSettings,
      },
      events: nextSettings.keywordColors
        ? refreshEventColors(current.events, nextSettings.keywordColors)
        : current.events,
      canvasEvents: nextSettings.keywordColors
        ? refreshEventColors(current.canvasEvents, nextSettings.keywordColors)
        : current.canvasEvents,
    }));
  }

  async function refreshCanvas(showToast = true) {
    if (!state.settings.canvasUrl) return;
    setIsCanvasLoading(true);
    try {
      const canvasEvents = await parseCanvasFeed(
        state.settings.canvasUrl,
        state.settings.keywordColors,
      );
      setState((current) => ({
        ...current,
        canvasEvents,
        sync: {
          ...current.sync,
          lastCanvasSync: new Date().toISOString(),
          canvasError: "",
        },
        chatMessages: showToast
          ? [
              ...current.chatMessages,
              {
                id: crypto.randomUUID(),
                role: "assistant",
                content: `Canvas refreshed. ${canvasEvents.length} assignments are in sync.`,
                createdAt: new Date().toISOString(),
              },
            ]
          : current.chatMessages,
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        sync: {
          ...current.sync,
          canvasError: error.message,
        },
      }));
    } finally {
      setIsCanvasLoading(false);
    }
  }

  function toggleEventCompletion(eventId) {
    setState((current) => {
      let nextStats = current.stats;
      const nextEvents = current.events.map((event) => {
        if (event.id !== eventId) return event;
        const nextEvent = {
          ...event,
          completed: !event.completed,
          updatedAt: new Date().toISOString(),
        };
        nextStats = updateStatsForCompletion(current, event, nextEvent);
        return nextEvent;
      });

      return {
        ...current,
        events: nextEvents,
        stats: nextStats,
      };
    });
  }

  async function handleChatSubmit(event) {
    event.preventDefault();
    const value = chatInput.trim();
    if (!value || isChatLoading) return;

    if (pendingReview) {
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: "Confirm or cancel the draft below first, then I can handle the next request.",
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      return;
    }

    const userMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: value,
      createdAt: new Date().toISOString(),
    };

    setState((current) => ({
      ...current,
      chatMessages: [...current.chatMessages, userMessage],
    }));
    setChatInput("");

    if (!apiKey && !state.ui.demoMode) {
      setState((current) => ({
        ...current,
        ui: { ...current.ui, activeTab: "chat" },
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content:
              "Add your OpenAI API key to unlock AI planning, schedule parsing, and smart edits.",
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      setShowWelcome(true);
      return;
    }

    setIsChatLoading(true);
    try {
      const result = state.ui.demoMode && !apiKey
        ? await runDemoAssistantTurn({
            userMessage: value,
            events: allEvents,
            keywordColors: state.settings.keywordColors,
          })
        : await runAssistantTurn({
            apiKey,
            model: state.settings.openaiModel,
            userMessage: value,
            events: allEvents,
            settings: state.settings,
          });

      if (!result.actions.length) {
        setState((current) => ({
          ...current,
          chatMessages: [
            ...current.chatMessages,
            {
              id: crypto.randomUUID(),
              role: "assistant",
              content: result.reply,
              createdAt: new Date().toISOString(),
            },
          ],
        }));
      } else {
        setPendingReview({
          type: "chat",
          reply: result.reply,
          actions: result.actions,
          previewItems: describeActionPreview(result.actions, allEvents),
        });
        setState((current) => ({
          ...current,
          ui: {
            ...current.ui,
            activeTab: "chat",
          },
          chatMessages: [
            ...current.chatMessages,
            {
              id: crypto.randomUUID(),
              role: "assistant",
              content: `${result.reply} Review the draft below and confirm before I make any changes.`,
              createdAt: new Date().toISOString(),
            },
          ],
        }));
      }
    } catch (error) {
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: `I hit a snag while processing that request: ${error.message}`,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      setIsChatLoading(false);
    }
  }

  async function handleImageUpload(file) {
    if (!file) {
      return;
    }

    if (pendingReview) {
      setState((current) => ({
        ...current,
        ui: {
          ...current.ui,
          activeTab: "chat",
        },
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: "Confirm or cancel the current draft first, then upload the next schedule image.",
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      return;
    }

    if (!file.type.startsWith("image/")) {
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: "That file is not an image. Upload a photo or screenshot of the schedule.",
            createdAt: new Date().toISOString(),
          },
        ],
      }));
      return;
    }

    if (!apiKey && !state.ui.demoMode) {
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content:
              "Add your OpenAI API key first and I can turn schedule photos into events.",
            createdAt: new Date().toISOString(),
          },
        ],
        ui: {
          ...current.ui,
          activeTab: "chat",
        },
      }));
      setShowWelcome(true);
      return;
    }

    setIsImageLoading(true);
    setState((current) => ({
      ...current,
      ui: {
        ...current.ui,
        activeTab: "chat",
      },
      chatMessages: [
        ...current.chatMessages,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `Received "${file.name}". I’m reading the schedule and preparing the events now.`,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    try {
      const fileDataUrl = await readFileAsDataUrl(file);
      const parsed = state.ui.demoMode && !apiKey
        ? await parseScheduleImageDemo(state.settings.keywordColors)
        : await parseScheduleImage({
            apiKey,
            model: state.settings.openaiModel,
            fileDataUrl,
            settings: state.settings,
          });
      const newEvents = parsed.events.map((event) =>
        buildEvent(
          {
            ...event,
            source: "image",
            icon: "camera",
          },
          state.settings.keywordColors,
        ),
      );

      if (newEvents.length > 0) {
        setPendingReview({
          type: "image",
          reply: parsed.summary,
          events: newEvents,
          previewItems: newEvents.map((previewEvent) =>
            `${previewEvent.title} • ${formatPreviewWindow(previewEvent)}`,
          ),
        });
      }
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content:
              newEvents.length > 0
                ? `${parsed.summary} I staged ${newEvents.length} events from that image. Confirm below if they look right.`
                : `${parsed.summary} I could read the image, but I did not find any schedule items clear enough to add.`,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
    } catch (error) {
      setState((current) => ({
        ...current,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: `I couldn't parse that schedule image yet: ${error.message}`,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
    } finally {
      setIsImageLoading(false);
    }
  }

  function handleConfirmPending() {
    if (!pendingReview) return;

    if (pendingReview.type === "chat") {
      const { nextEvents, nextStats, summary } = applyAssistantActions({
        state,
        actions: pendingReview.actions,
      });
      setState((current) => ({
        ...current,
        events: nextEvents,
        stats: nextStats,
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: summary || "The draft changes are live.",
            createdAt: new Date().toISOString(),
          },
        ],
      }));
    }

    if (pendingReview.type === "image") {
      setState((current) => ({
        ...current,
        events: sortEvents([...pendingReview.events, ...current.events]),
        chatMessages: [
          ...current.chatMessages,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: `Confirmed. I added ${pendingReview.events.length} events from the uploaded schedule.`,
            createdAt: new Date().toISOString(),
          },
        ],
      }));
    }

    setPendingReview(null);
  }

  function handleCancelPending() {
    if (!pendingReview) return;

    setState((current) => ({
      ...current,
      chatMessages: [
        ...current.chatMessages,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: "No changes made. The draft was canceled.",
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setPendingReview(null);
  }

  function handleProfileImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    readFileAsDataUrl(file).then((avatar) => {
      updateSettings({
        profile: {
          ...state.settings.profile,
          avatar,
        },
      });
    });
  }

  function handleWelcomeContinue(submittedKey) {
    const nextKey = submittedKey.trim();
    if (!nextKey) return;

    saveOpenAIKey(nextKey);
    saveWelcomeComplete(true);
    setApiKey(nextKey);
    setWelcomeKey(nextKey);
    setShowWelcome(false);
    setState((current) => ({
      ...current,
      ui: {
        ...current.ui,
        demoMode: false,
      },
      chatMessages: current.chatMessages.length
        ? current.chatMessages
        : [
            {
              id: crypto.randomUUID(),
              role: "assistant",
              content: "You’re all set. Ask me what is due this week or tell me what to add.",
              createdAt: new Date().toISOString(),
            },
          ],
    }));
  }

  function handleTryDemo() {
    const demo = createDemoPayload(state.settings.keywordColors);
    saveWelcomeComplete(true);
    setShowWelcome(false);
    setState((current) => ({
      ...current,
      events: demo.events,
      canvasEvents: demo.canvasEvents,
      chatMessages: [
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            "Demo mode is ready. Ask what is due this week, add a study session, or upload a schedule image to try the full flow.",
          createdAt: new Date().toISOString(),
        },
      ],
      stats: demo.stats,
      settings: {
        ...current.settings,
        profile: demo.profile,
      },
      ui: {
        ...current.ui,
        activeTab: "chat",
        demoMode: true,
      },
    }));
  }

  function renderScreen() {
    switch (state.ui.activeTab) {
      case "chat":
        return (
          <ChatScreen
            state={state}
            pendingReview={pendingReview}
            chatInput={chatInput}
            setChatInput={setChatInput}
            onSubmit={handleChatSubmit}
            loading={isChatLoading}
            onUploadClick={() => fileInputRef.current?.click()}
            uploadLoading={isImageLoading}
            onConfirmPending={handleConfirmPending}
            onCancelPending={handleCancelPending}
          />
        );
      case "calendar":
        return (
          <CalendarScreen
            currentDate={currentDate}
            selectedDate={selectedDate}
            setSelectedDate={setSelectedDate}
            view={state.ui.calendarView}
            setView={(calendarView) =>
              setState((current) => ({
                ...current,
                ui: { ...current.ui, calendarView },
              }))
            }
            events={allEvents}
            onNavigate={(direction) => {
              const move =
                state.ui.calendarView === "month"
                  ? direction === "next"
                    ? addMonths
                    : subMonths
                  : direction === "next"
                    ? addWeeks
                    : subWeeks;
              setCurrentDate((date) => move(date, 1));
            }}
          />
        );
      case "stats":
        return (
          <StatsScreen
            stats={state.stats}
            weekSummary={weekSummary}
            progress={progress}
            settings={state.settings}
          />
        );
      case "settings":
        return (
          <SettingsScreen
            settings={state.settings}
            apiKey={apiKey}
            isDemoMode={state.ui.demoMode}
            sync={state.sync}
            isCanvasLoading={isCanvasLoading}
            onRefreshCanvas={() => refreshCanvas(true)}
            onUpdateSettings={updateSettings}
            onProfileImageChange={handleProfileImage}
            onApiKeySave={(nextKey) => {
              saveOpenAIKey(nextKey);
              saveWelcomeComplete(true);
              setApiKey(nextKey.trim());
              setWelcomeKey(nextKey.trim());
              setState((current) => ({
                ...current,
                ui: {
                  ...current.ui,
                  demoMode: false,
                },
              }));
            }}
          />
        );
      case "today":
      default:
        return (
          <TodayScreen
            items={todayItems}
            progress={progress}
            onToggleEvent={toggleEventCompletion}
            celebrate={celebrate}
          />
        );
    }
  }

  return (
    <div className="app-shell">
      <div className="ambient ambient-left" />
      <div className="ambient ambient-right" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onClick={(event) => {
          event.target.value = "";
        }}
        onChange={(event) => handleImageUpload(event.target.files?.[0])}
      />
      {showWelcome ? (
        <WelcomeModal
          apiKeyValue={welcomeKey}
          onApiKeyChange={setWelcomeKey}
          onContinue={handleWelcomeContinue}
          onTryDemo={handleTryDemo}
        />
      ) : null}
      <main className="app-card">
        <header className="topbar">
          <div>
            <p className="eyebrow">Student life organizer</p>
            <h1>Synced</h1>
          </div>
          <div className="topbar-actions">
            <div className="pill">
              <Flame size={16} />
              <span>{state.stats.streak} day streak</span>
            </div>
            <div className="pill pill-xp">
              <Sparkles size={16} />
              <span>{state.stats.xp} XP</span>
            </div>
          </div>
        </header>

        <section className="screen">{renderScreen()}</section>

        <nav className="bottom-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = state.ui.activeTab === item.id;
            return (
              <button
                key={item.id}
                className={`nav-button ${active ? "active" : ""}`}
                onClick={() =>
                  setState((current) => ({
                    ...current,
                    ui: { ...current.ui, activeTab: item.id },
                  }))
                }
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </main>
    </div>
  );
}

function ChatScreen({
  state,
  pendingReview,
  chatInput,
  setChatInput,
  onSubmit,
  loading,
  onUploadClick,
  uploadLoading,
  onConfirmPending,
  onCancelPending,
}) {
  return (
    <div className="screen-stack">
      <div className="hero-panel">
        <div>
          <p className="eyebrow">AI assistant</p>
          <h2>Plan around classes, practice, and life in one place.</h2>
        </div>
        <div className="hero-actions">
          <button className="secondary-button" onClick={onUploadClick}>
            <Camera size={16} />
            {uploadLoading ? "Reading image..." : "Upload schedule"}
          </button>
        </div>
      </div>

      <div className="quick-grid">
        <div className="quick-card">
          <span>Try asking</span>
          <strong>Add lacrosse practice every Tuesday and Thursday at 6pm until May</strong>
        </div>
        <div className="quick-card">
          <span>Or ask</span>
          <strong>What do I have due this week?</strong>
        </div>
      </div>

      {pendingReview ? (
        <div className="review-card">
          <div>
            <p className="eyebrow">
              {pendingReview.type === "image" ? "Upload received" : "Draft changes"}
            </p>
            <h3>
              {pendingReview.type === "image"
                ? "Review these events before they are added."
                : "Review these planner changes before they go live."}
            </h3>
            <p className="supporting">{pendingReview.reply}</p>
          </div>
          <div className="review-list">
            {pendingReview.previewItems.map((item) => (
              <div key={item} className="review-item">
                {item}
              </div>
            ))}
          </div>
          <div className="inline-actions">
            <button className="primary-button" onClick={onConfirmPending}>
              Confirm changes
            </button>
            <button className="ghost-button" onClick={onCancelPending}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      <div className="chat-log">
        {state.chatMessages.length ? (
          state.chatMessages.map((message) => (
            <div
              key={message.id}
              className={`chat-bubble ${message.role === "user" ? "user" : "assistant"}`}
            >
              <span>{message.role === "user" ? "You" : "Synced AI"}</span>
              <p>{message.content}</p>
            </div>
          ))
        ) : (
          <div className="empty-card">
            <strong>Hey! I’m your AI assistant.</strong>
            <span>Try saying “What do I have due this week?” or “Add study session tomorrow at 3pm.”</span>
          </div>
        )}
      </div>

      <form className="chat-form" onSubmit={onSubmit}>
        <textarea
          value={chatInput}
          onChange={(event) => setChatInput(event.target.value)}
          placeholder="Ask Synced to plan, summarize, or update your schedule..."
          rows={3}
        />
        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? "Thinking..." : "Send"}
        </button>
      </form>
    </div>
  );
}

function CalendarScreen({
  currentDate,
  selectedDate,
  setSelectedDate,
  view,
  setView,
  events,
  onNavigate,
}) {
  const monthGrid = getMonthGrid(currentDate);
  const weekDays = getWeekDays(currentDate);
  const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const selectedDayEvents = getEventsForDay(events, selectedDate);
  const weekEventCount = weekDays.reduce(
    (count, day) => count + getEventsForDay(events, day).length,
    0,
  );

  return (
    <div className="screen-stack">
      <div className="calendar-header">
        <div>
          <p className="eyebrow">Calendar</p>
          <h2>{format(currentDate, view === "month" ? "MMMM yyyy" : "MMM d, yyyy")}</h2>
        </div>
        <div className="calendar-actions">
          <button className="ghost-button" onClick={() => onNavigate("prev")}>
            Back
          </button>
          <button className="ghost-button" onClick={() => onNavigate("next")}>
            Next
          </button>
        </div>
      </div>

      <div className="segmented">
        {["month", "week", "day"].map((tab) => (
          <button
            key={tab}
            className={view === tab ? "active" : ""}
            onClick={() => setView(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {view === "month" && (
        events.length ? (
          <div className="month-board">
            <div className="weekday-row">
              {weekdayLabels.map((label) => (
                <div key={label} className="weekday-label">
                  {label}
                </div>
              ))}
            </div>
            <div className="month-grid">
              {monthGrid.flat().map((day) => {
                const eventsForDay = getEventsForDay(events, day);
                const dayEvents = eventsForDay.slice(0, 3);
                const inMonth = isSameMonth(day, currentDate);
                return (
                  <button
                    key={day.toISOString()}
                    className={`day-cell ${inMonth ? "" : "muted"} ${
                      isSameDay(day, selectedDate) ? "selected" : ""
                    }`}
                    onClick={() => setSelectedDate(day)}
                  >
                    <div className="day-number">
                      <span>{format(day, "d")}</span>
                      {isSameDay(day, new Date()) ? <i className="today-dot" /> : null}
                    </div>
                    <div className="day-events">
                      {dayEvents.map((event) => (
                        <div
                          key={event.id}
                          className="event-pill"
                          style={{ "--event-color": event.color }}
                        >
                          <span>{event.icon === "canvas" ? "◈" : "•"}</span>
                          <span>{event.title}</span>
                        </div>
                      ))}
                      {eventsForDay.length > 3 ? (
                        <div className="more-events">
                          +{eventsForDay.length - 3} more
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="empty-card">
            <strong>Nothing scheduled yet.</strong>
            <span>Tell Synced what you are up to or connect your Canvas calendar to fill this in.</span>
          </div>
        )
      )}

      {view === "week" && (
        weekEventCount ? (
          <div className="week-grid">
            {weekDays.map((day) => (
              <div key={day.toISOString()} className="week-column">
                <button className="week-head" onClick={() => setSelectedDate(day)}>
                  <span>{format(day, "EEE")}</span>
                  <strong>{format(day, "d")}</strong>
                </button>
                <div className="week-list">
                  {getEventsForDay(events, day).length ? (
                    getEventsForDay(events, day).map((event) => (
                      <EventCard key={event.id} event={event} compact />
                    ))
                  ) : (
                    <div className="mini-empty">Open space.</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-card">
            <strong>Nothing scheduled this week.</strong>
            <span>Tell me what you are up to and I will map out the week.</span>
          </div>
        )
      )}

      {view === "day" && (
        <div className="day-panel">
          <div className="selected-label">
            <p>{formatDayLabel(selectedDate)}</p>
          </div>
          <div className="timeline-list">
            {selectedDayEvents.length ? (
              selectedDayEvents.map((event) => (
                <EventCard key={event.id} event={event} />
              ))
            ) : (
              <div className="empty-card">
                <strong>This day is open.</strong>
                <span>Add a study block, practice, or personal reminder to fill it in.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TodayScreen({ items, progress, onToggleEvent, celebrate }) {
  return (
    <div className="screen-stack">
      <div className="today-hero">
        <div className="progress-ring" style={{ "--progress": progress }}>
          <div className="progress-inner">
            <strong>{Math.round(progress * 100)}%</strong>
            <span>done</span>
          </div>
        </div>
        <div>
          <p className="eyebrow">My day</p>
          <h2>{format(new Date(), "EEEE, MMMM d")}</h2>
          <p className="supporting">{getMotivationalMessage(progress)}</p>
        </div>
      </div>

      {celebrate && (
        <div className="celebration-banner">
          <Sparkles size={18} />
          <span>
            {celebrationMessages[Math.floor(Math.random() * celebrationMessages.length)]}
          </span>
        </div>
      )}

      <div className="task-list">
        {items.length ? (
          items.map((item) => (
            <button
              key={item.id}
              className={`task-row ${item.completed ? "completed" : ""}`}
              onClick={() => item.source !== "canvas" && onToggleEvent(item.id)}
            >
              <div className="task-check">
                {item.completed ? <Check size={16} /> : null}
              </div>
              <div className="task-copy">
                <strong>{item.title}</strong>
                <span>{formatTimeRange(item)}</span>
              </div>
              <div className="task-tag" style={{ background: item.color }}>
                {item.category}
              </div>
            </button>
          ))
        ) : (
          <div className="empty-card">
            <strong>You’re all clear!</strong>
            <span>Add something new or check your Canvas sync to pull in upcoming work.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function StatsScreen({ stats, weekSummary, progress, settings }) {
  return (
    <div className="screen-stack">
      <div className="stats-grid">
        <div className="stat-card">
          <Flame size={18} />
          <strong>{stats.streak}</strong>
          <span>Current streak</span>
        </div>
        <div className="stat-card">
          <Sparkles size={18} />
          <strong>{stats.xp}</strong>
          <span>Total XP</span>
        </div>
        <div className="stat-card">
          <Check size={18} />
          <strong>{stats.totalCompleted}</strong>
          <span>Tasks completed</span>
        </div>
        <div className="stat-card">
          <Trophy size={18} />
          <strong>{Math.round(progress * 100)}%</strong>
          <span>Today done</span>
        </div>
      </div>

      <div className="panel">
        <p className="eyebrow">Weekly summary</p>
        <h2>{weekSummary.message}</h2>
        <p className="supporting">
          {settings.profile.name
            ? `${settings.profile.name}, keep leaning into your routine.`
            : "Keep the streak moving and this board gets even better."}
        </p>
      </div>
    </div>
  );
}

function SettingsScreen({
  settings,
  apiKey,
  isDemoMode,
  sync,
  isCanvasLoading,
  onRefreshCanvas,
  onUpdateSettings,
  onProfileImageChange,
  onApiKeySave,
}) {
  return (
    <div className="screen-stack">
      <div className="panel">
        <p className="eyebrow">Canvas sync</p>
        <label className="field">
          <span>Canvas iCal URL</span>
          <input
            type="url"
            value={settings.canvasUrl}
            onChange={(event) =>
              onUpdateSettings({ canvasUrl: event.target.value })
            }
            placeholder="https://canvas.instructure.com/calendar.ics?..."
          />
        </label>
        <div className="inline-actions">
          <button className="primary-button" onClick={onRefreshCanvas}>
            <RefreshCcw size={16} />
            {isCanvasLoading ? "Syncing..." : "Refresh Canvas"}
          </button>
          {sync.lastCanvasSync && (
            <span className="muted-copy">
              Last synced {format(parseISO(sync.lastCanvasSync), "MMM d, h:mm a")}
            </span>
          )}
        </div>
        {sync.canvasError ? <p className="error-copy">{sync.canvasError}</p> : null}
      </div>

      <div className="panel">
        <p className="eyebrow">AI access</p>
        <div className="subscription-card">
          <div>
            <strong>{settings.subscription.tier}</strong>
            <p className="supporting">
              Add your OpenAI API key once and Synced will use it for chat planning and schedule image parsing.
            </p>
          </div>
          <div className="subscription-meta">
            <span className={`status-badge ${apiKey ? "active" : "pending"}`}>
              {apiKey ? "connected" : isDemoMode ? "demo mode" : "needs key"}
            </span>
            <span className="muted-copy">
              Renews {format(parseISO(settings.subscription.renewalDate), "MMM d, yyyy")}
            </span>
          </div>
        </div>
        <label className="field">
          <span>OpenAI API key</span>
          <input
            type="password"
            value={apiKey}
            onChange={(event) => onApiKeySave(event.target.value)}
            placeholder="sk-..."
          />
        </label>
      </div>

      <div className="panel">
        <p className="eyebrow">Time defaults</p>
        <div className="two-column">
          {Object.entries(settings.timeDefaults).map(([label, value]) => (
            <label key={label} className="field">
              <span>{label}</span>
              <input
                type="time"
                value={value}
                onChange={(event) =>
                  onUpdateSettings({
                    timeDefaults: {
                      ...settings.timeDefaults,
                      [label]: event.target.value,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      </div>

      <div className="panel">
        <p className="eyebrow">Keyword colors</p>
        <div className="keyword-list">
          {Object.entries(settings.keywordColors).map(([keyword, color]) => (
            <label key={keyword} className="keyword-row">
              <span>{keyword}</span>
              <input
                type="color"
                value={color}
                onChange={(event) =>
                  onUpdateSettings({
                    keywordColors: {
                      ...settings.keywordColors,
                      [keyword]: event.target.value,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      </div>

      <div className="panel">
        <p className="eyebrow">Profile</p>
        <div className="profile-row">
          <label className="avatar-upload">
            {settings.profile.avatar ? (
              <img src={settings.profile.avatar} alt="Profile" />
            ) : (
              <Upload size={18} />
            )}
            <input type="file" accept="image/*" hidden onChange={onProfileImageChange} />
          </label>
          <div className="profile-fields">
            <label className="field">
              <span>Name</span>
              <input
                type="text"
                value={settings.profile.name}
                onChange={(event) =>
                  onUpdateSettings({
                    profile: {
                      ...settings.profile,
                      name: event.target.value,
                    },
                  })
                }
              />
            </label>
            <label className="field">
              <span>School</span>
              <input
                type="text"
                value={settings.profile.school}
                onChange={(event) =>
                  onUpdateSettings({
                    profile: {
                      ...settings.profile,
                      school: event.target.value,
                    },
                  })
                }
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

function WelcomeModal({ apiKeyValue, onApiKeyChange, onContinue, onTryDemo }) {
  return (
    <div className="welcome-overlay">
      <div className="welcome-modal">
        <p className="eyebrow">Welcome to Synced</p>
        <h2>Your AI-powered student life organizer</h2>
        <p className="supporting">
          Paste your OpenAI API key to unlock chat planning and schedule image parsing, or jump straight into Demo Mode.
        </p>
        <label className="field">
          <span>OpenAI API key</span>
          <input
            type="password"
            value={apiKeyValue}
            onChange={(event) => onApiKeyChange(event.target.value)}
            placeholder="sk-..."
          />
        </label>
        <div className="inline-actions">
          <button className="primary-button" onClick={() => onContinue(apiKeyValue)}>
            Save key and continue
          </button>
          <button className="secondary-button" onClick={onTryDemo}>
            Try Demo
          </button>
        </div>
      </div>
    </div>
  );
}

function EventCard({ event, compact = false }) {
  return (
    <div className={`event-card ${compact ? "compact" : ""}`}>
      <div className="event-accent" style={{ background: event.color }} />
      <div>
        <p>{event.title}</p>
        <span>
          {event.icon === "canvas" ? "◈ Canvas" : event.category} • {formatTimeRange(event)}
        </span>
      </div>
    </div>
  );
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
  });
}

function describeActionPreview(actions, events) {
  return actions.map((action, index) => {
    if (action.type === "create_event") {
      return `Add ${action.title || "new event"} • ${formatPreviewWindow(action)}`;
    }

    if (action.type === "move_event") {
      const match = statefulMatch(events, action);
      return `Move ${match?.title || action.eventQuery || action.title || "event"} • ${formatPreviewWindow(action)}`;
    }

    if (action.type === "complete_event") {
      const match = statefulMatch(events, action);
      return `${action.completed === false ? "Reopen" : "Complete"} ${match?.title || action.eventQuery || action.title || "event"}`;
    }

    if (action.type === "delete_event") {
      const match = statefulMatch(events, action);
      return `Remove ${match?.title || action.eventQuery || action.title || "event"}`;
    }

    return `Draft change ${index + 1}`;
  });
}

function statefulMatch(events, action) {
  return events.find((event) => {
    const query = (action.eventQuery || action.title || "").toLowerCase();
    return query && event.title.toLowerCase().includes(query);
  });
}

function formatPreviewWindow(eventLike) {
  const start = eventLike.start ? parseISO(eventLike.start) : null;
  const end = eventLike.end ? parseISO(eventLike.end) : null;

  if (!start || Number.isNaN(start.getTime())) {
    return "time to be confirmed";
  }

  if (!end || Number.isNaN(end.getTime())) {
    return format(start, "EEE, MMM d • h:mm a");
  }

  return `${format(start, "EEE, MMM d • h:mm a")} - ${format(end, "h:mm a")}`;
}

export default App;
