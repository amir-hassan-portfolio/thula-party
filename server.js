const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods: ['GET', 'POST'] } });
const PORT = process.env.PORT || 3000;
const rooms = new Map();

app.use(express.static('public'));
app.get('/health', (_req, res) => res.json({ ok: true, app: 'Thula Party' }));

function cleanName(value) {
  return String(value || 'Player').trim().replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 12) || 'Player';
}
function roomView(room) {
  return { code: room.code, players: room.players.map(p => ({ id: p.id, nick: p.nick, host: p.host, joinedAt: p.joinedAt })) };
}
function publish(room, event = 'room:state') {
  io.to(room.code).emit(event, roomView(room));
}
function leave(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  socket.leave(code);
  if (!room) return;
  room.players = room.players.filter(p => p.id !== socket.id);
  if (!room.players.length) {
    rooms.delete(code);
    return;
  }
  if (!room.players.some(p => p.host)) room.players[0].host = true;
  publish(room, 'room:left');
}

io.on('connection', socket => {
  socket.on('room:join', (input = {}, callback = () => {}) => {
    if (socket.data.roomCode) return callback({ ok: false, error: 'Leave your current room first.' });
    const code = String(input.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
    if (code.length !== 7) return callback({ ok: false, error: 'Enter the 7-character room code.' });
    let room = rooms.get(code);
    if (!room) {
      if (!input.host) return callback({ ok: false, error: 'Room not found.' });
      room = { code, players: [], started: false };
      rooms.set(code, room);
    }
    if (room.started) return callback({ ok: false, error: 'This game has already started.' });
    if (room.players.length >= 8) return callback({ ok: false, error: 'Room is full (8 players maximum).' });
    if (input.host && room.players.length) return callback({ ok: false, error: 'Room already exists. Join using its code.' });
    room.players.push({ id: socket.id, nick: cleanName(input.nick), host: room.players.length === 0, joinedAt: Date.now() });
    socket.join(code);
    socket.data.roomCode = code;
    callback({ ok: true, room: roomView(room) });
    publish(room);
  });

  socket.on('game:start', (data = {}, callback = () => {}) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.find(p => p.id === socket.id);
    if (!room || !player) return callback({ ok: false, error: 'Join a room first.' });
    if (!player.host) return callback({ ok: false, error: 'Only the host can start.' });
    if (room.players.length < 3) return callback({ ok: false, error: 'At least 3 players are required.' });
    if (room.players.length > 8) return callback({ ok: false, error: 'Maximum 8 players.' });
    if (!Array.isArray(data.players) || data.players.length !== room.players.length || data.players.some((p, i) => p.id !== room.players[i].id))
      return callback({ ok: false, error: 'Player list changed. Please start again.' });
    room.started = true;
    io.to(room.code).emit('game:go', { data: { seed: Number(data.seed) | 0, players: room.players.map(p => ({ id: p.id, nick: p.nick })) }, peer: socket.id });
    callback({ ok: true });
  });

  socket.on('game:relay', (message = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.started || !room.players.some(p => p.id === socket.id) || message.event !== 'mv') return;
    const data = message.data || {};
    if (!Number.isInteger(data.g) || !Number.isInteger(data.n) || typeof data.c !== 'string') return;
    socket.to(room.code).emit('game:mv', { data: { g: data.g, n: data.n, c: data.c }, peer: socket.id });
  });

  socket.on('room:leave', () => leave(socket));
  socket.on('disconnect', () => leave(socket));
});

server.listen(PORT, () => console.log(`Thula Party server listening on ${PORT}`));
