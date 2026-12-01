# Thula Party

A free, browser-based multiplayer Bhabhi card game project.

## Current build
This first online build provides a real-time private room lobby:
- Create a room and receive a 6-character code.
- Join a room by code.
- Room capacity: 3–8 players.
- Host-only start control (requires at least 3 players).
- Live lobby updates through Socket.IO.

**Important:** This is an early lobby foundation, not the completed card game. Account registration, persistent profiles, full 52-card gameplay, trick/Thulla rules, rankings, card-transfer requests, reconnect handling, and full leave-during-match rules still need implementation and testing.

## Run locally
Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000.

## Deploy
Deploy as a Node.js web service on a host that supports persistent WebSocket connections. Set the build command to `npm install` and start command to `npm start`. The in-memory rooms reset when the server restarts.
