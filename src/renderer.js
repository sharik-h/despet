const stage = document.getElementById("stage");
const petButton = document.getElementById("petButton");

let settings = {
  mood: "happy",
  paused: false,
};

function renderSettings() {
  stage.classList.remove("mood-happy", "mood-sad", "mood-angry", "mood-sleepy", "mood-bored");
  stage.classList.add(`mood-${settings.mood}`);
  stage.classList.toggle("is-paused", Boolean(settings.paused));
}

function setMood(nextMood, persist = true) {
  settings.mood = nextMood;
  renderSettings();
  if (persist) {
    window.petApi.updateSettings({ mood: nextMood });
  }
}

function reactToClick() {
  const moods = {
    happy: "happy",
    sad: "happy",
    angry: "bored",
    sleepy: "happy",
    bored: "happy",
  };
  stage.classList.remove("clicked");
  void stage.offsetWidth;
  stage.classList.add("clicked");
  setTimeout(() => stage.classList.remove("clicked"), 350);
  setMood(moods[settings.mood] || "happy", false);
}

petButton.addEventListener("click", () => {
  reactToClick();
});

window.petApi.onSettingsUpdated((nextSettings) => {
  settings = { ...settings, ...nextSettings };
  renderSettings();
});

window.petApi.onActivityStatusUpdated(() => {
  // Status is surfaced in the tray; renderer only needs the computed mood.
});

window.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

window.addEventListener("load", async () => {
  const initialSettings = await window.petApi.getSettings();
  settings = { ...settings, ...initialSettings };
  renderSettings();
  window.petApi.requestAnchor();
});
