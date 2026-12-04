# Thula Party

The approved single-file Bhabhi game is served from `public/index.html`. Its original HTML/CSS layout, card artwork, dealing and movement animations, turn flow, and client-side game rules are retained. Online play uses Socket.IO for room membership, game start, and card-move relays.

## Online rooms
- Create a private room and share its unique 4-digit numeric code.
- Join from another phone or computer.
- Room capacity: 3–8 players; disconnected lobby members keep their seat briefly for reconnection.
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
This project needs a Node.js host that supports persistent Socket.IO connections; GitHub stores the source code but does not run the multiplayer server. On your Node.js hosting service, configure the project to install dependencies with `npm install` and start with `npm start` (Node.js 20 or newer). Keep the service running and enable WebSocket/Socket.IO connections.

If your hosting service provides PostgreSQL, set `DATABASE_URL` in its private environment settings to enable room restoration after server restarts. Do not put database credentials in GitHub.
