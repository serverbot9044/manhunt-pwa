# Manhunt — Real-World Multiplayer GPS PWA

A mobile-first, zero-account, zero-paywall **Progressive Web App (PWA)** for playing real-world GPS Manhunt, Hide & Seek, Infection, Battle Royale Shrink, Senior Assassin, Capture the Flag, Go to Jail, Fugitive, and Questions on **Android Chrome and iOS Safari**.

## Features Included
- **Zero-Friction Onboarding:** Create/Join via 4-letter code, shareable URL (`?room=XXXX`), or built-in QR code. Persistent `localStorage` auto-rejoin.
- **PWA Installation:** Standalone `manifest.json`, Service Worker, Android `beforeinstallprompt` install button, and iOS 2-step *"Tap Share → Add to Home Screen"* guide.
- **Permanent MapLibre GL Map:** 1-tap switcher between **2D Tactical Dark** (OpenFreeMap), **3D Extruded Buildings**, and **Satellite** (Esri World Imagery). Zero paid API keys.
- **Server-Side Anti-Cheat:** Every WebSocket and REST state snapshot passes through `server/visibility.ts` (`computePlayerView`). Hidden opponent coords, Vanish state, true coords behind Fake Location / Blur, and Anonymous taunt sender IDs are never sent to clients.
- **All 8 Game Modes & Modifiers:** Classic Manhunt, Infection, Battle Royale Shrink, Senior Assassin, Capture the Flag, Go to Jail, Fugitive, Questions, plus Tag Seekers Back (freeze), Reveal Last Hiders, Bounty Mode, Purges, Mid-Game Team Switching, and Blocked Quiet Hours.
- **All 8 Server-Enforced Abilities & Drops:** Radar, Trace, Vanish, Fake Location (map tap), Blur, Immunity Shield, Disable Safe Zone, Sonar Sweep, plus timed Map Ability Drops with 15m auto-claim.
- **Custom Zones & Storm:** Interactive circle/polygon editor for Play Area (with shrinking Battle Royale support), Safe Zones, Personal Safe Zones, Capture Zones, Jails, Territories, and Flags. Out-of-bounds Storm triggers audio/haptics + forced live reveal.
- **Fast Clip-Based Walkie-Talkie (PTT):** `MediaRecorder` with `audio/webm;codecs=opus` → `audio/mp4` fallback, `AudioContext` unlock on Join/Create, synthesized radio squelch SFX, single-speaker floor control, Team/Global channels, Replay Last 3, and 1-tap Stealth Mute.
- **Comms, Stories & Push:** Team/Global/DM chat, Anonymous Taunts, photos/videos, voice memos, reactions, live polls, Capture/Stories feed with comments & delete rules, Deduction Questions, lifetime player profiles, and **VAPID Web Push** with Service Worker deep linking.
- **Pocket OLED Mode:** Pure `#000000` Screen Wake Lock overlay with dim countdown/proximity pulse and Slide-to-Unlock.
- **Post-Game Recap & 20x Timelapse:** Winner summary, catch log, stats leaderboard, and animated 20x map replay scrubber.

## Local Development

```bash
npm install
npm run generate:icons   # generates crisp 192/512/maskable PNG icons
npm run dev              # starts Express/WS server (:3000) + Vite client (:5173)
```

For production build & run:
```bash
npm run typecheck
npm run build
npm start
```

> **Note on HTTPS:** GPS (`navigator.geolocation`), Microphone (`MediaRecorder`), Service Worker, PWA Install, and Web Push all require **HTTPS** (or `localhost`). For phone testing locally, use a tunnel (e.g., Cloudflare Tunnel or ngrok) or deploy to Cloud Run.

## Environment Variables
- `PORT` — Server port (default `3000`, Cloud Run uses `8080`).
- `FIRESTORE_PROJECT_ID` (or `GOOGLE_CLOUD_PROJECT`) — Enables Firestore persistence; omit for zero-config in-memory dev store.
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — Optional; if omitted, the server auto-generates and caches keys in `.vapid-keys.json`.
- `VAPID_SUBJECT` — Contact URI for Web Push (e.g. `mailto:you@example.com`).

## One-Command Google Cloud Run Deployment
```bash
gcloud run deploy manhunt \
  --source . \
  --allow-unauthenticated \
  --set-env-vars "FIRESTORE_PROJECT_ID=$(gcloud config get-value project),VAPID_SUBJECT=mailto:you@example.com"
```
Set persistent `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` env vars in Cloud Run so push subscriptions remain valid across container restarts.
