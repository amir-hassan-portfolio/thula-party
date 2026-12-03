# Thula Party

The approved single-file Bhabhi game is served from `public/index.html`. Its original HTML/CSS layout, card artwork, dealing and movement animations, turn flow, and client-side game rules are retained. Online play uses Socket.IO for room membership, game start, and card-move relays.

## Online rooms
- Create a private room and share its 7-character code.
- Join from another phone or computer.
- Room capacity: 3–8 connected players.
- The host starts the match once at least 3 players have joined.
- Player tokens let the same browser reconnect to its room after a brief network interruption or server restart.
- Disconnected lobby members remain reserved until they reconnect or the room expires.
- Room records are stored in PostgreSQL when `DATABASE_URL` is configured.

## Required production configuration

For rooms to survive server restarts and free-tier sleep/wake cycles, attach a PostgreSQL database to the Node.js service and set this environment variable in the hosting dashboard:

- `DATABASE_URL`: the database connection URL supplied by your PostgreSQL provider.

Optional:
- `DATABASE_SSL=false`: set only if your database provider explicitly requires SSL to be disabled. Otherwise SSL is enabled by default.

On first start the app creates its `thula_rooms` table automatically and restores room records updated in the last 24 hours. Old records are cleaned up during startup. **Without `DATABASE_URL`, the app falls back to temporary in-memory room storage**; rooms will be lost when the server restarts. The `/health` endpoint reports `roomStorage: "postgres"` when the database is connected/configured, or `"memory"` when it is not.

Do not put database credentials in source code or commit them to GitHub. Add `DATABASE_URL` as a private environment variable in the hosting dashboard.

## Run locally
Requires Node.js 20 or newer and PostgreSQL for persistent room storage.

```bash
npm install
npm start
```

Open http://localhost:3000. The health endpoint is `/health`.

## Deploy
This project needs a Node.js host that supports persistent WebSocket connections; GitHub Pages alone cannot run the multiplayer server. A Render Blueprint configuration is included in `render.yaml`. In Render, create a new Blueprint from this GitHub repository and deploy the `thula-party` web service. The service uses `npm install` to build and `npm start` to run. Add `DATABASE_URL` to the service's environment variables and attach a PostgreSQL database to enable persistent rooms.
