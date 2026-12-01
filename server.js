const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static("public"));
app.get("/health", (_req, res) => res.json({ ok: true, app: "Thula Party" }));

function cleanName(value) {
  return String(value || "Player").trim().replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 18) || "Player";
}
function publicRoom(room) {
  return { code: room.code, hostId: room.hostId, status: room.status,
    players: room.players.map(p => ({ id: p.id, name: p.name, connected: p.connected })) };
}
function broadcast(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function leaveRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  if (!room) return;
  room.players = room.players.filter(p => p.id !== socket.id);
  if (room.players.length === 0) rooms.delete(code);
  else {
    if (room.hostId === socket.id) room.hostId = room.players[0].id;
    broadcast(room);
  }
}
io.on("connection", socket => {
  socket.on("room:create", ({ name }, cb = () => {}) => {
    leaveRoom(socket);
    const code = crypto.randomBytes(3).toString("hex").toUpperCase();
    const room = { code, hostId: socket.id, status: "waiting", players: [{ id: socket.id, name: cleanName(name), connected: true }] };
    rooms.set(code, room); socket.join(code); socket.data.roomCode = code;
    cb({ ok: true, room: publicRoom(room) }); broadcast(room);
  });
  socket.on("room:join", ({ code, name }, cb = () => {}) => {
    leaveRoom(socket);
    const room = rooms.get(String(code || "").trim().toUpperCase());
    if (!room) return cb({ ok: false, error: "Room not found." });
    if (room.status !== "waiting") return cb({ ok: false, error: "This game has already started." });
    if (room.players.length >= 8) return cb({ ok: false, error: "Room is full (8 players maximum)." });
    if (room.players.length >= 8) return cb({ ok: false, error: "Room is full." });
    room.players.push({ id: socket.id, name: cleanName(name), connected: true });
    socket.join(room.code); socket.data.roomCode = room.code;
    cb({ ok: true, room: publicRoom(room) }); broadcast(room);
  });
  socket.on("room:start", cb => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return cb?.({ ok: false, error: "Join a room first." });
    if (room.hostId !== socket.id) return cb?.({ ok: false, error: "Only the host can start." });
    if (room.players.length < 3) return cb?.({ ok: false, error: "At least 3 players are required." });
    room.status = "playing"; broadcast(room);
    cb?.({ ok: true });
  });
  socket.on("room:leave", () => { leaveRoom(socket); socket.leave(socket.data.roomCode || ""); });
  socket.on("disconnect", () => leaveRoom(socket));
});
server.listen(PORT, () => console.log(`Thula Party running on port ${PORT}`));
