# Thula Party

A browser-based Thula/Bhabhi card game with a cartoon garden/table interface, local bot play, and online rooms.

## Run locally

1. Install Node.js 20 or 22.
2. In this folder run `npm install`.
3. Run `npm start`.
4. Open `http://localhost:3000`.

For online play, expose the Node server over HTTPS (for microphone access) and share the same URL with friends. The app uses Socket.IO for rooms, game state and chat; voice uses browser WebRTC with a public STUN server.

## Enzonic deployment

- Root directory: `./`
- Node: 22 LTS
- Start command: `npm start`
- Port: use the platform-provided `PORT` (the server defaults to 3000).
- No PostgreSQL database is required by this version.

## Rules implemented

- Standard 52-card deck, no jokers; 3–8 players.
- Cards dealt round-robin, sorted by suit and rank.
- A♠ holder leads first.
- Follow suit whenever possible.
- If void on the opening trick, the player may play a 2–10; this exception is not a Thulla.
- A later off-suit play is a Thulla: highest card of the led suit picks up every card on the table and leads next.
- Clean tricks go to the side pile; highest card of the led suit leads next.
- The last player holding cards is Bhabhi.
- Four-digit numeric room codes; 3–8 players; room locks after the host starts.
- 10-second turn timer; server auto-plays the first legal card on timeout.

## Notes

The browser must be served over HTTPS for microphone access. Voice quality/connectivity depends on NAT/firewall conditions; a TURN relay is not bundled. The included sound/animation layer comes from the supplied UI prototype.
