const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Pool } = require('pg');
const { randomInt } = require('crypto');
const path = require('path');
const { cleanName, sanitizeChatMessage, isValidMoveMessage } = require('./server-utils');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, methods: ['GET', 'POST'] }, pingInterval: 25000, pingTimeout: 20000, maxHttpBufferSize: 16 * 1024 });
const PORT = process.env.PORT || 3000;
const rooms = new Map();

const voiceRooms = new Map();
function voiceSet(code) {
  if (!voiceRooms.has(code)) voiceRooms.set(code, new Set());
  return voiceRooms.get(code);
}
function leaveVoice(socket) {
  const code = socket.data.voiceRoomCode;
  if (!code) return;
  socket.data.voiceRoomCode = null;
  const peers = voiceRooms.get(code);
  if (peers) {
    peers.delete(socket.id);
    socket.to(code).emit('voice:peer-left', { peer: socket.id });
    if (!peers.size) voiceRooms.delete(code);
  }
}

const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } })
  : null;

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.json({ ok: true, app: 'Thula Party', roomStorage: pool ? 'postgres' : 'memory', activeRooms: rooms.size }));
app.get('/api/status', (_req, res) => res.json({ ok: true, minPlayers: 3, maxPlayers: 8, roomCodeDigits: 4, voiceChat: 'WebRTC signaling' }));

function roomView(room) {
  return { code: room.code, players: room.players.filter(p => p.connected && p.id).map(p => ({ id: p.id, nick: p.nick, host: p.host, joinedAt: p.joinedAt })) };
}
async function saveRoom(room) {
  if (!pool) return;
  await pool.query(
    'INSERT INTO thula_rooms (code, players, started, game_data, updated_at) VALUES ($1, $2::jsonb, $3, $4::jsonb, NOW()) ON CONFLICT (code) DO UPDATE SET players = EXCLUDED.players, started = EXCLUDED.started, game_data = EXCLUDED.game_data, updated_at = NOW()',
    [room.code, JSON.stringify(room.players.map(({ id, connected, ...p }) => ({ ...p, id: null, connected: false }))), room.started, room.gameData ? JSON.stringify(room.gameData) : null]
  );
}
async function deleteRoom(code) {
  rooms.delete(code);
  if (pool) await pool.query('DELETE FROM thula_rooms WHERE code = $1', [code]);
}
function publish(room, event = 'room:state') {
  io.to(room.code).emit(event, roomView(room));
}
async function leave(socket, disconnected = false) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.data.roomCode = null;
  socket.leave(code);
  if (!room) return;
  const player = room.players.find(p => p.id === socket.id);
  if (!player) return;
  if (disconnected) {
    // Keep the player's identity and room record so a short disconnect or server restart
    // does not destroy the private room. The same browser reconnects with its player token.
    player.id = null;
    player.connected = false;
    if (player.host) {
      const nextHost = room.players.find(p => p.connected && p.id);
      if (nextHost) { player.host = false; nextHost.host = true; }
    }
  } else {
    room.players = room.players.filter(p => p.id !== socket.id);
    if (!room.players.some(p => p.host)) {
      const next = room.players.find(p => p.connected) || room.players[0];
      if (next) next.host = true;
    }
  }
  if (!room.players.length) {
    await deleteRoom(code);
    return;
  }
  await saveRoom(room);
  publish(room, 'room:left');
}

async function initialiseStorage() {
  if (!pool) {
    console.warn('DATABASE_URL is not set: room records will be temporary and reset when the server restarts.');
    return;
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS thula_rooms (
    code VARCHAR(7) PRIMARY KEY,
    players JSONB NOT NULL DEFAULT '[]'::jsonb,
    started BOOLEAN NOT NULL DEFAULT FALSE,
    game_data JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query("DELETE FROM thula_rooms WHERE updated_at < NOW() - INTERVAL '24 hours'");
  const { rows } = await pool.query("SELECT code, players, started, game_data FROM thula_rooms WHERE updated_at >= NOW() - INTERVAL '24 hours'");
  for (const row of rows) {
    const players = Array.isArray(row.players) ? row.players : JSON.parse(row.players || '[]');
    rooms.set(row.code, {
      code: row.code,
      players: players.map(p => ({ ...p, id: null, connected: false })),
      started: row.started,
      gameData: row.game_data || null,
      chatMessages: []
    });
  }
  console.log(`Restored ${rooms.size} Thula Party room(s) from PostgreSQL.`);
}

io.on('connection', socket => {
  socket.on('room:join', async (input = {}, callback = () => {}) => {
    try {
      if (socket.data.roomCode) return callback({ ok: false, error: 'Leave your current room first.' });
      let code = String(input.code || '').replace(/\D/g, '');
      if (!code && input.host) {
        for (let attempt = 0; attempt < 100; attempt++) {
          const candidate = String(randomInt(0, 10000)).padStart(4, '0');
          if (!rooms.has(candidate)) { code = candidate; break; }
        }
        if (!code) return callback({ ok: false, error: 'Could not allocate a room code. Please try again.' });
      }
      if (!/^\d{4}$/.test(code)) return callback({ ok: false, error: 'Enter the 4-digit room code.' });
      const token = String(input.token || '').slice(0, 100);

      if (token.length < 16) return callback({ ok: false, error: 'Could not verify this device. Refresh and try again.' });

      let room = rooms.get(code);
      if (!room) {
        if (!input.host) return callback({ ok: false, error: 'Room not found. Ask the host to create a new room and share its latest code.' });
        room = { code, players: [], started: false, gameData: null, chatMessages: [] };
        rooms.set(code, room);
      }

      let player = room.players.find(p => p.token === token);
      if (room.started && !player) return callback({ ok: false, error: 'This game has already started.' });
      if (!player && input.host && room.players.length) return callback({ ok: false, error: 'Room already exists. Join using its code.' });
      if (!player && room.players.length >= 8) return callback({ ok: false, error: 'Room is full (8 players maximum).' });

      if (player && player.id && player.id !== socket.id) {
        const oldSocket = io.sockets.sockets.get(player.id);
        if (oldSocket) {
          oldSocket.data.roomCode = null;
          oldSocket.leave(code);
          oldSocket.emit('room:replaced');
        }
      }
      if (!player) {
        player = { token, nick: cleanName(input.nick), host: room.players.length === 0, joinedAt: Date.now(), id: null, connected: false };
        room.players.push(player);
      }
      player.id = socket.id;
      player.connected = true;
      player.nick = cleanName(input.nick || player.nick);
      if (!room.players.some(p => p.host && p.connected)) {
        room.players.forEach(p => { p.host = false; });
        player.host = true;
      }
      socket.join(code);
      socket.data.roomCode = code;
      await saveRoom(room);
      if (!Array.isArray(room.chatMessages)) room.chatMessages = [];
      callback({ ok: true, room: roomView(room), messages: room.chatMessages.slice(-100) });
      publish(room);
    } catch (error) {
      console.error('room:join failed:', error);
      callback({ ok: false, error: 'Room service is temporarily unavailable. Please try again.' });
    }
  });



  socket.on('room:chat', (input = {}) => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    const player = room?.players.find(p => p.id === socket.id && p.connected);
    if (!room || !player) return;
    const message = sanitizeChatMessage(input.text);
    if (!message) return;
    if (!Array.isArray(room.chatMessages)) room.chatMessages = [];
    const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), nick: player.nick, text: message, at: Date.now() };
    room.chatMessages.push(item);
    if (room.chatMessages.length > 100) room.chatMessages.splice(0, room.chatMessages.length - 100);
    io.to(code).emit('room:chat:message', item);
  });

  socket.on('voice:join', (callback = () => {}) => {
    const code = socket.data.roomCode;
    const room = code && rooms.get(code);
    if (!room || !room.players.some(p => p.id === socket.id && p.connected)) {
      return callback({ ok: false, error: 'Join a game room before joining voice chat.' });
    }
    leaveVoice(socket);
    const peers = voiceSet(code);
    const existing = [...peers].filter(id => id !== socket.id);
    peers.add(socket.id);
    socket.data.voiceRoomCode = code;
    callback({ ok: true, peers: existing });
    existing.forEach(peer => io.to(peer).emit('voice:peer-joined', { peer: socket.id }));
  });

  socket.on('voice:leave', () => leaveVoice(socket));

  socket.on('voice:signal', ({ to, signal } = {}) => {
    const code = socket.data.voiceRoomCode;
    const peers = code && voiceRooms.get(code);
    if (!code || !peers || !peers.has(socket.id) || !peers.has(to) || !signal) return;
    io.to(to).emit('voice:signal', { from: socket.id, signal });
  });

  socket.on('game:start', async (data = {}, callback = () => {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.id && p.connected);
      const connected = room?.players.filter(p => p.connected) || [];
      if (!room || !player) return callback({ ok: false, error: 'Join a room first.' });
      if (!player.host) return callback({ ok: false, error: 'Only the host can start.' });
      if (connected.length < 3) return callback({ ok: false, error: 'At least 3 players are required.' });
      if (connected.length > 8) return callback({ ok: false, error: 'Maximum 8 players.' });
      if (!Array.isArray(data.players) || data.players.length !== connected.length || data.players.some((p, i) => p.id !== connected[i].id))
        return callback({ ok: false, error: 'Player list changed. Please start again.' });
      room.started = true;
      room.gameData = { seed: Number(data.seed) | 0, players: connected.map(p => ({ token: p.token, nick: p.nick })) };
      await saveRoom(room);
      io.to(room.code).emit('game:go', { data: { seed: room.gameData.seed, players: connected.map(p => ({ id: p.id, nick: p.nick })) }, peer: socket.id });
      callback({ ok: true });
    } catch (error) {
      console.error('game:start failed:', error);
      callback({ ok: false, error: 'Could not start the game. Please try again.' });
    }
  });

  socket.on('game:relay', (message = {}) => {
    const room = rooms.get(socket.data.roomCode);
    if (!room || !room.started || !room.gameData || !room.players.some(p => p.id === socket.id && p.connected)) return;
    if (!isValidMoveMessage(message, room.gameData.seed)) return;
    const { g, n, c } = message.data;
    socket.to(room.code).emit('game:mv', { data: { g, n, c }, peer: socket.id });
  });

  socket.on('room:leave', () => { leaveVoice(socket); leave(socket, false).catch(error => console.error('room:leave failed:', error)); });
  socket.on('disconnect', () => { leaveVoice(socket); leave(socket, true).catch(error => console.error('disconnect cleanup failed:', error)); });
});

initialiseStorage().then(() => {
  server.listen(PORT, () => console.log(`Thula Party server listening on ${PORT}`));
}).catch(error => {
  console.error('Could not initialise room storage:', error);
  process.exit(1);
});
