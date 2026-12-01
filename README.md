# Thula Party

The approved single-file Bhabhi game is served from `public/index.html`. Its original HTML/CSS layout, card artwork, dealing and movement animations, turn flow, and client-side game rules are retained. The online connection is provided by a Socket.IO relay in `server.js`; the server relays room membership, game start data, and card-move messages without implementing a second set of card rules.

## Online rooms
- Create a private room and share its code.
- Join from another phone or computer.
- Room capacity: 3–8 players.
- The host starts the match once at least 3 players have joined.
- The server relays game moves to the other room members.

## Run locally
Requires Node.js 20 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000. The health endpoint is `/health`.

## Deploy
This project needs a Node.js host that supports persistent WebSocket connections; GitHub Pages alone cannot run the multiplayer server. A Render Blueprint configuration is included in `render.yaml`. In Render, create a new Blueprint from this GitHub repository and deploy the `thula-party` web service. The service uses `npm install` to build and `npm start` to run. Room state is held in memory and resets if the server restarts.
