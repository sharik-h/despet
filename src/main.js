const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  ipcMain,
  screen,
  desktopCapturer,
  powerMonitor,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { ActivityClassifier, DEFAULT_THRESHOLDS } = require("./activityClassifier");

const WINDOW_SIZE = { width: 90, height: 90 };
const EDGE_INSET = { x: 18, y: 22 };
const ACTIVITY_POLL_MS = 1000;
const MANUAL_OVERRIDE_MS = 30000;
const DEFAULT_SETTINGS = {
  mood: "happy",
  paused: false,
  scale: 1,
  clickThrough: false,
};

let mainWindow;
let tray;
let currentDisplayId;
let settings = { ...DEFAULT_SETTINGS };
let activityHandle;
let currentMood = DEFAULT_SETTINGS.mood;
let manualOverrideUntil = 0;
let activityClassifier = new ActivityClassifier();
let inputHook;
let lastMousePoint;
let activityStatus = {
  available: false,
  reason: "starting",
};

function getSettingsPath() {
  return path.join(app.getPath("userData"), "settings.json");
}

function loadSettings() {
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const { bubbleFrequency: _obsoleteBubbleFrequency, ...savedSettings } = JSON.parse(raw);
    settings = { ...DEFAULT_SETTINGS, ...savedSettings };
  } catch {
    settings = { ...DEFAULT_SETTINGS };
  }
  currentMood = settings.mood;
}

function saveSettings() {
  fs.mkdirSync(app.getPath("userData"), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getWindowBoundsForDisplay(targetDisplay) {
  const display = targetDisplay || screen.getPrimaryDisplay();
  const scale = clamp(settings.scale || 1, 0.75, 1.35);
  const width = Math.round(WINDOW_SIZE.width * scale);
  const height = Math.round(WINDOW_SIZE.height * scale);
  const x = display.workArea.x + EDGE_INSET.x;
  const y = display.workArea.y + display.workArea.height - height - EDGE_INSET.y;

  return { x, y, width, height };
}

function pinWindowToBottomLeft(targetDisplay) {
  if (!mainWindow) {
    return;
  }

  const display = targetDisplay || screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  currentDisplayId = display.id;
  mainWindow.setBounds(getWindowBoundsForDisplay(display), true);
}

function buildTrayIcon() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
      <rect width="64" height="64" fill="none" />
      <path
        fill="#51485d"
        stroke="#28222f"
        stroke-width="1.5"
        d="M11 10c8-3 19-6 29-8 9-1 16 1 20 7 4 6 4 15 2 24-1 8-2 14 1 16 3 2 6 1 9-1-2 7-7 11-14 13-9 3-20 3-27 1-6-1-8-4-9-9-1-4 0-9 1-13 1-5 1-9-4-11-7-4-10-10-10-16 0-5 1-8 4-11z"
      />
      <path fill="#3f374a" d="M17 27c8 2 18 2 29-2-4 8-13 13-28 16 1-6 1-11-1-14z" />
      <circle cx="44" cy="14" r="8" fill="#f2ede5" stroke="#28222f" stroke-width="1.2" />
      <circle cx="44" cy="14" r="3.7" fill="#51485d" stroke="#28222f" stroke-width="1" />
    </svg>
  `;

  return nativeImage.createFromDataURL(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

function sendSettings() {
  if (!mainWindow) {
    return;
  }

  mainWindow.webContents.send("settings-updated", { ...settings, mood: currentMood });
}

function sendActivityStatus() {
  if (!mainWindow) {
    return;
  }

  mainWindow.webContents.send("activity-status-updated", activityStatus);
}

function setCurrentMood(nextMood) {
  if (currentMood === nextMood) {
    return;
  }

  currentMood = nextMood;
  sendSettings();
  if (tray) {
    tray.setContextMenu(buildContextMenu());
  }
}

function applyWindowInteraction() {
  if (!mainWindow) {
    return;
  }

  mainWindow.setIgnoreMouseEvents(Boolean(settings.clickThrough), { forward: true });
}

function openInputMonitoringSettings() {
  shell.openExternal("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility");
}

function updateActivityStatus(nextStatus) {
  activityStatus = { ...activityStatus, ...nextStatus };
  sendActivityStatus();
  if (tray) {
    tray.setContextMenu(buildContextMenu());
  }
}

function recordActivity(input) {
  activityClassifier.recordInput(input);
}

function recordMouseMove(event) {
  const point = { x: Number(event.x) || 0, y: Number(event.y) || 0 };
  if (!lastMousePoint) {
    lastMousePoint = point;
    return;
  }

  const distance = Math.hypot(point.x - lastMousePoint.x, point.y - lastMousePoint.y);
  lastMousePoint = point;
  recordActivity({ type: "move", distance });
}

function startInputHook() {
  try {
    const { uIOhook } = require("uiohook-napi");
    inputHook = uIOhook;
    inputHook.on("keydown", () => recordActivity({ type: "key" }));
    inputHook.on("mousemove", recordMouseMove);
    inputHook.on("click", () => recordActivity({ type: "click" }));
    inputHook.on("wheel", () => recordActivity({ type: "scroll" }));
    inputHook.start();
    updateActivityStatus({ available: true, reason: "active" });
  } catch (error) {
    const errorMsg = error && error.message ? error.message : "global input hook unavailable";
    if (process.platform === "darwin") {
      updateActivityStatus({
        available: false,
        reason: `macOS Accessibility permission required: ${errorMsg}`,
      });
    } else {
      updateActivityStatus({
        available: false,
        reason: errorMsg,
      });
    }
  }
}

function stopInputHook() {
  if (!inputHook) {
    return;
  }

  try {
    inputHook.removeAllListeners("keydown");
    inputHook.removeAllListeners("mousemove");
    inputHook.removeAllListeners("click");
    inputHook.removeAllListeners("wheel");
    inputHook.stop();
  } catch {
    // Best-effort cleanup during app shutdown.
  } finally {
    inputHook = null;
  }
}

function evaluateActivityMood() {
  const now = Date.now();
  const idleMs = powerMonitor.getSystemIdleTime() * 1000;
  const isIdleSleeping = idleMs >= DEFAULT_THRESHOLDS.idleMs;

  if (isIdleSleeping) {
    setCurrentMood("sleepy");
    return;
  }

  if (manualOverrideUntil > now) {
    setCurrentMood(settings.mood);
    return;
  }

  if (!activityStatus.available) {
    setCurrentMood(settings.mood || "happy");
    return;
  }

  setCurrentMood(activityClassifier.evaluate(now, idleMs));
}

function startActivityMonitor() {
  clearInterval(activityHandle);
  startInputHook();
  evaluateActivityMood();
  activityHandle = setInterval(evaluateActivityMood, ACTIVITY_POLL_MS);
}

function stopActivityMonitor() {
  clearInterval(activityHandle);
  stopInputHook();
}

function buildContextMenu() {
  const setMood = (mood) => {
    settings.mood = mood;
    manualOverrideUntil = Date.now() + MANUAL_OVERRIDE_MS;
    saveSettings();
    evaluateActivityMood();
    sendSettings();
  };

  return Menu.buildFromTemplate([
    { label: "Pin Bottom Left", click: () => pinWindowToBottomLeft() },
    {
      label: "Mood Override",
      submenu: ["happy", "sad", "angry", "sleepy", "bored"].map((mood) => ({
        label: mood[0].toUpperCase() + mood.slice(1),
        type: "radio",
        checked: currentMood === mood,
        click: () => setMood(mood),
      })),
    },
    {
      label: `Activity Detection: ${activityStatus.available ? "Active" : "Unavailable"}`,
      enabled: false,
    },
    {
      label: "Open Accessibility Settings",
      click: () => openInputMonitoringSettings(),
    },
    {
      label: "Size",
      submenu: [
        { label: "Small", scale: 0.85 },
        { label: "Normal", scale: 1 },
        { label: "Large", scale: 1.15 },
      ].map(({ label, scale }) => ({
        label,
        type: "radio",
        checked: settings.scale === scale,
        click: () => {
          settings.scale = scale;
          saveSettings();
          pinWindowToBottomLeft(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
          sendSettings();
        },
      })),
    },
    {
      label: "Pause",
      type: "checkbox",
      checked: Boolean(settings.paused),
      click: () => {
        settings.paused = !settings.paused;
        saveSettings();
        sendSettings();
      },
    },
    {
      label: "Click Through While Idle",
      type: "checkbox",
      checked: Boolean(settings.clickThrough),
      click: () => {
        settings.clickThrough = !settings.clickThrough;
        saveSettings();
        applyWindowInteraction();
        sendSettings();
      },
    },
    { type: "separator" },
    { label: "Quit", role: "quit" },
  ]);
}

function createTray() {
  tray = new Tray(buildTrayIcon());
  tray.setToolTip("Screen Pet");
  tray.setContextMenu(buildContextMenu());
}

function createWindow() {
  mainWindow = new BrowserWindow({
    ...getWindowBoundsForDisplay(screen.getPrimaryDisplay()),
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: false,
    },
  });

  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.setBackgroundColor("#00000000");
  mainWindow.loadFile(path.join(__dirname, "index.html"));
  mainWindow.setMenuBarVisibility(false);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.on("ready-to-show", () => {
    mainWindow.show();
    pinWindowToBottomLeft(screen.getPrimaryDisplay());
    applyWindowInteraction();
    sendSettings();
    sendActivityStatus();
  });
}

ipcMain.handle("settings:get", () => ({ ...settings, mood: currentMood }));

ipcMain.on("settings:update", (_event, patch) => {
  settings = {
    ...settings,
    ...patch,
  };
  if ("mood" in patch) {
    manualOverrideUntil = Date.now() + MANUAL_OVERRIDE_MS;
  }
  saveSettings();
  if ("clickThrough" in patch) {
    applyWindowInteraction();
  }
  if ("scale" in patch) {
    pinWindowToBottomLeft(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
  }
  evaluateActivityMood();
  sendSettings();
});

ipcMain.on("pet:anchor", () => {
  pinWindowToBottomLeft(
    currentDisplayId
      ? screen.getAllDisplays().find((display) => display.id === currentDisplayId)
      : screen.getPrimaryDisplay(),
  );
});

ipcMain.on("pet:resample-background", () => {
  // Background contrast sampling removed.
});

app.whenReady().then(() => {
  loadSettings();
  createWindow();
  createTray();
  startActivityMonitor();

  screen.on("display-metrics-changed", () => {
    pinWindowToBottomLeft(
      currentDisplayId
        ? screen.getAllDisplays().find((display) => display.id === currentDisplayId)
        : screen.getPrimaryDisplay(),
    );
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  stopActivityMonitor();
});
