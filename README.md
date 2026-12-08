# MemeMeet

A Chrome Extension (Manifest V3, built with [WXT](https://wxt.dev/) 0.21 + TypeScript + React) that detects a hand wave during Google Meet calls and plays a local Telugu "Hi" meme overlay (`hi.mp4`) directly on the user's screen.

> **Privacy & Local Operation**: Other meeting participants do **not** see or hear the overlay. The meme is rendered strictly as a local DOM element inside an isolated Shadow DOM on the user's own screen. It never touches, captures, or modifies the outgoing webcam stream or WebRTC audio/video tracks. Video processing is opt-in, local, and strictly never uploads, stores, or logs camera frames.

---

## Architecture & Project Structure

Browser-specific APIs are isolated behind platform interfaces (`src/platform/types.ts`) so alternative browsers (e.g. Firefox) can be supported in future stages without rewriting application logic.

```
meme_meet/
├── AGENTS.md                   # Project rules and hard constraints
├── package.json
├── tsconfig.json
├── wxt.config.ts               # WXT MV3 configuration (Chrome target)
├── public/
│   └── memes/
│       └── hi.mp4              # Bundled Telugu "Hi" meme video (unmodified)
├── src/
│   ├── entrypoints/
│   │   ├── background.ts       # MV3 Service worker (message routing, lifecycle)
│   │   ├── meet.content/       # Content script on meet.google.com (Shadow DOM overlay)
│   │   │   ├── index.tsx
│   │   │   ├── MemeRenderer.tsx
│   │   │   └── style.css
│   │   ├── offscreen/          # Offscreen document: camera capture + FPS loop
│   │   ├── permission/         # One-time camera permission page (opened in a tab)
│   │   └── popup/              # Action popup UI (React + TypeScript)
│   │       ├── index.html
│   │       ├── main.tsx
│   │       ├── App.tsx
│   │       └── style.css
│   ├── platform/               # Platform isolation layer
│   │   ├── types.ts            # MeetingAdapter, VisionHost, CameraPermissionFlow
│   │   └── chrome/             # Chrome implementations
│   │       ├── meetingAdapter.ts
│   │       ├── visionHost.ts
│   │       └── cameraPermissionFlow.ts
│   └── utils/
│       └── messages.ts         # Strictly-typed message definitions & runtime guards
```

---

## Roadmap

1. **Stage 1 (Done)**: Foundation – WXT + React + TypeScript setup, interfaces, message validation, popup UI, local asset structure.
2. **Stage 2 (Done)**: Local overlay & manual "Test Hi Meme" trigger on Google Meet.
3. **Stage 3 (Current)**: Camera permission flow (via dedicated onboarding tab) & offscreen camera host with FPS measurement.
4. **Stage 4**: MediaPipe Hand Landmarker integration (local WASM & model).
5. **Stage 5**: Rule-based `WaveDetector` state machine & unit tests.
6. **Stage 6**: Connect gesture detection to overlay via `TriggerManager`.
7. **Stage 7**: Settings, keyboard shortcuts, and UX polish.
8. **Stage 8**: Chrome store packaging & production build.
9. **Stage 9**: Complete security, lifecycle, and privacy audit.

---

## Development & Building

### Prerequisites
- Node.js >= 22 (required by WXT 0.21)
- npm >= 10.x

### Scripts
```bash
# Install dependencies
npm install

# Typecheck
npm run typecheck

# Build for Chrome (Manifest V3)
npm run build

# Start dev mode with HMR
npm run dev
```

---

## Loading Unpacked Extension in Chrome

1. Run the build command:
   ```bash
   npm run build
   ```
2. Open Google Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** toggle in the top-right corner.
4. Click **Load unpacked**.
5. Select the `.output/chrome-mv3` folder inside this repository.
6. The MemeMeet extension is now loaded.

