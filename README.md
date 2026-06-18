# Screen Pet

Small always-on-top desktop pet for macOS, pinned to the bottom-left corner.

## Features

- Transparent frameless Electron window
- Fixed bottom-left anchoring
- Icon-scale pet with activity-driven moods
- Angry reaction for sustained fast typing, mouse movement, clicking, or scrolling
- Sleepy after 60 seconds idle, then wakes on activity
- Contrast-aware color switching with fallback if screen capture is unavailable
- Tray menu for temporary mood override, size, pause, and click-through control

## Run

```bash
npm install
npm start
```

If macOS blocks contrast sampling, grant Screen Recording permission to the app runtime. The pet still runs with a fallback dark silhouette if permission is not granted.

For keyboard and mouse speed-based moods, grant Accessibility permission to Electron in macOS Privacy & Security. If Accessibility permission is unavailable, the pet still supports idle sleep/wake and manual mood overrides.
