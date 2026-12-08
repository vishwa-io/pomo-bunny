const ALARM_NAME = "pomoBunnySessionEnd";
const STORAGE_KEY = "pomoBunnyFloatingOpen";
const STATE_KEY = "pomoBunnyState";
const TIMER_KEY = "pomoBunnyTimerText";
const MONO_KEY = "pomoBunnyMonoTheme";
const DARK_KEY = "pomoBunnyDarkMode";
const YAY_UNTIL_KEY = "pomoBunnyYayUntil";
const VOLUME_KEY = "pomoBunnyNoiseVolume";
const REDUCED_MOTION_KEY = "pomoBunnyReducedMotion";
const YAY_DURATION_MS = 4000;

const DEFAULT_STATE = {
  phase: "focus",
  running: false,
  endTime: null,
  remainingSec: 25 * 60,
  completedSessions: 0,
  cycleSessionsDone: 0,
  sessionsBeforeLongBreak: 4,
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  autoBreak: false,
  autoStartFocus: false,
  tasks: [],
  selectedTaskId: null,
  addingTask: false
};

function formatTime(sec) {
  const safe = Math.max(0, Math.ceil(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function getPhaseDurationSec(st) {
  if (st.phase === "short") return (st.shortBreakMin || 5) * 60;
  if (st.phase === "long") return (st.longBreakMin || 15) * 60;
  return (st.focusMin || 25) * 60;
}

function getCurrentRemaining(st) {
  if (st.running && st.endTime) {
    return Math.max(0, Math.ceil((st.endTime - Date.now()) / 1000));
  }
  return st.remainingSec;
}

async function syncAlarmForState(st) {
  await chrome.alarms.clear(ALARM_NAME);
  if (st.running && st.endTime && st.endTime > Date.now()) {
    chrome.alarms.create(ALARM_NAME, { when: st.endTime });
  }
}

async function ensureOffscreenDocument() {
  if (!chrome.offscreen || !chrome.offscreen.createDocument) return;
  const offscreenUrl = chrome.runtime.getURL("offscreen.html");
  if ("getContexts" in chrome.runtime) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl]
    });
    if (contexts.length > 0) return;
  }
  try {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Play cheerful brown noise when a Pomodoro session finishes"
    });
  } catch (err) {
    if (!String(err?.message || "").includes("Only a single offscreen")) {
      console.warn("Offscreen document error:", err);
    }
  }
}

async function triggerCheerfulSound() {
  const res = await chrome.storage.local.get([VOLUME_KEY]);
  const volume = typeof res[VOLUME_KEY] === "number" ? res[VOLUME_KEY] : 0.5;
  await ensureOffscreenDocument();
  chrome.runtime.sendMessage({ type: "PLAY_CHEERFUL_BROWN_NOISE", volume }).catch(() => {});
}

function showSessionNotification(finishedPhase, nextPhase) {
  if (!chrome.notifications) return;
  const title =
    finishedPhase === "focus"
      ? "Focus session complete!"
      : finishedPhase === "long"
      ? "Long break finished!"
      : "Short break finished!";
  const message =
    nextPhase === "focus"
      ? "Time to hop back into Focus."
      : nextPhase === "long"
      ? "You earned a Long Break."
      : "Time for a Short Break.";

  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("blue-assets/Yay_bunny.gif"),
    title,
    message,
    priority: 1
  });
}

function advancePhase(st, { autoStartNext = false, credited = false } = {}) {
  const finishedPhase = st.phase;
  const targetSessions = Math.max(1, Number(st.sessionsBeforeLongBreak) || 4);

  if (st.phase === "focus") {
    if (credited) {
      st.completedSessions += 1;
      st.cycleSessionsDone += 1;
    }
    st.phase = st.cycleSessionsDone >= targetSessions ? "long" : "short";
  } else if (st.phase === "long") {
    st.cycleSessionsDone = 0;
    st.phase = "focus";
  } else {
    st.phase = "focus";
  }

  st.remainingSec = getPhaseDurationSec(st);

  const shouldAutoStart =
    autoStartNext &&
    ((st.phase !== "focus" && st.autoBreak) || (st.phase === "focus" && st.autoStartFocus));

  if (shouldAutoStart) {
    st.running = true;
    st.endTime = Date.now() + st.remainingSec * 1000;
  } else {
    st.running = false;
    st.endTime = null;
  }

  return finishedPhase;
}

async function handleSessionCompleted(st) {
  const finishedPhase = advancePhase(st, { autoStartNext: true, credited: true });
  const yayUntil = Date.now() + YAY_DURATION_MS;

  await chrome.storage.local.set({
    [STATE_KEY]: st,
    [TIMER_KEY]: formatTime(getCurrentRemaining(st)),
    [YAY_UNTIL_KEY]: yayUntil
  });
  await syncAlarmForState(st);
  showSessionNotification(finishedPhase, st.phase);
  await triggerCheerfulSound();
}

async function reconcileState() {
  const res = await chrome.storage.local.get([STATE_KEY]);
  const st = { ...DEFAULT_STATE, ...(res[STATE_KEY] || {}) };

  if (st.running && st.endTime && Date.now() >= st.endTime) {
    await handleSessionCompleted(st);
    return;
  }

  await chrome.storage.local.set({
    [STATE_KEY]: st,
    [TIMER_KEY]: formatTime(getCurrentRemaining(st))
  });
  await syncAlarmForState(st);
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const existing = await chrome.storage.local.get([
    STATE_KEY,
    MONO_KEY,
    DARK_KEY,
    STORAGE_KEY,
    VOLUME_KEY,
    REDUCED_MOTION_KEY
  ]);

  const initPayload = {};
  if (details.reason === "install" || !existing[STATE_KEY]) {
    initPayload[STATE_KEY] = { ...DEFAULT_STATE };
    initPayload[TIMER_KEY] = formatTime(DEFAULT_STATE.remainingSec);
  }
  if (typeof existing[MONO_KEY] !== "boolean") initPayload[MONO_KEY] = false;
  if (typeof existing[DARK_KEY] !== "boolean") initPayload[DARK_KEY] = false;
  if (typeof existing[STORAGE_KEY] !== "boolean") initPayload[STORAGE_KEY] = false;
  if (typeof existing[VOLUME_KEY] !== "number") initPayload[VOLUME_KEY] = 0.5;
  if (typeof existing[REDUCED_MOTION_KEY] !== "boolean") initPayload[REDUCED_MOTION_KEY] = false;

  if (Object.keys(initPayload).length > 0) {
    await chrome.storage.local.set(initPayload);
  }
  await reconcileState();
});

chrome.runtime.onStartup.addListener(reconcileState);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  const res = await chrome.storage.local.get([STATE_KEY]);
  if (!res[STATE_KEY]) return;
  const st = { ...DEFAULT_STATE, ...res[STATE_KEY] };
  if (st.running && st.endTime && Date.now() >= st.endTime - 150) {
    await handleSessionCompleted(st);
  } else {
    await syncAlarmForState(st);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return;

  (async () => {
    const res = await chrome.storage.local.get([STATE_KEY]);
    const st = { ...DEFAULT_STATE, ...(res[STATE_KEY] || {}) };

    if (msg.type === "TOGGLE_RUN") {
      if (st.running) {
        st.remainingSec = getCurrentRemaining(st);
        st.running = false;
        st.endTime = null;
      } else {
        if (!st.remainingSec || st.remainingSec <= 0) {
          st.remainingSec = getPhaseDurationSec(st);
        }
        st.running = true;
        st.endTime = Date.now() + st.remainingSec * 1000;
      }
      await chrome.storage.local.set({
        [STATE_KEY]: st,
        [TIMER_KEY]: formatTime(getCurrentRemaining(st)),
        [YAY_UNTIL_KEY]: 0
      });
      await syncAlarmForState(st);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "SKIP_PHASE") {
      advancePhase(st, { autoStartNext: false, credited: false });
      await chrome.storage.local.set({
        [STATE_KEY]: st,
        [TIMER_KEY]: formatTime(getCurrentRemaining(st)),
        [YAY_UNTIL_KEY]: 0
      });
      await syncAlarmForState(st);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "CANCEL_PHASE") {
      st.running = false;
      st.endTime = null;
      st.remainingSec = getPhaseDurationSec(st);
      await chrome.storage.local.set({
        [STATE_KEY]: st,
        [TIMER_KEY]: formatTime(st.remainingSec),
        [YAY_UNTIL_KEY]: 0
      });
      await syncAlarmForState(st);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === "UPDATE_STATE") {
      const merged = { ...st, ...(msg.patch || {}) };
      await chrome.storage.local.set({
        [STATE_KEY]: merged,
        [TIMER_KEY]: formatTime(getCurrentRemaining(merged))
      });
      await syncAlarmForState(merged);
      sendResponse({ ok: true });
    }
  })();

  return true;
});