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

const SUITS = ["S", "H", "C", "D"];
const RANKS = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
const rankValue = card => RANKS.indexOf(card.slice(1));
const suitName = s => ({S:"Spades",H:"Hearts",C:"Clubs",D:"Diamonds"}[s]);
function cleanName(value) {
  return String(value || "Player").trim().replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 18) || "Player";
}
function makeDeck() {
  return SUITS.flatMap(s => RANKS.map(r => r + s));
}
function sortHand(hand) {
  return hand.sort((a,b) => SUITS.indexOf(a.slice(-1))-SUITS.indexOf(b.slice(-1)) || rankValue(a)-rankValue(b));
}
function publicRoom(room) {
  return { code: room.code, hostId: room.hostId, status: room.status,
    players: room.players.map(p => ({ id:p.id, name:p.name, connected:p.connected, cardCount:p.hand?.length ?? 0, place:p.place || null })),
    game: room.status === "playing" || room.status === "finished" ? publicGame(room) : null };
}
function publicGame(room) {
  const g=room.game;
  return { turnId:g.turnId, leaderId:g.leaderId, leadSuit:g.leadSuit, firstTrick:g.firstTrick,
    trick:g.trick.map(t=>({playerId:t.playerId, name:room.players.find(p=>p.id===t.playerId)?.name || "Player", card:t.card, thula:t.thula})),
    trickNumber:g.trickNumber, lastWinnerId:g.lastWinnerId, message:g.message,
    finished:room.status==="finished", winnerIds:room.players.filter(p=>p.place && p.place!==room.players.length).sort((a,b)=>a.place-b.place).map(p=>p.id),
    bhabiId:room.players.find(p=>p.place===room.players.length)?.id || null };
}
function sendRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function sendPrivateHands(room) {
  for (const p of room.players) if (p.connected) io.to(p.id).emit("hand:update", { hand:p.hand ? [...p.hand] : [] });
}
function sendState(room) { sendRoom(room); sendPrivateHands(room); }
function shuffle(a) {
  for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function startGame(room) {
  const deck=shuffle(makeDeck());
  room.players.forEach(p=>{p.hand=[];p.place=null;});
  deck.forEach((card,i)=>room.players[i%room.players.length].hand.push(card));
  room.players.forEach(p=>sortHand(p.hand));
  const starter=room.players.find(p=>p.hand.includes("AS"));
  room.status="playing";
  room.game={turnId:starter.id,leaderId:starter.id,leadSuit:null,firstTrick:true,trick:[],trickNumber:1,lastWinnerId:null,message:starter.name+" has A♠ and starts."};
}
function activePlayers(room) { return room.players.filter(p=>!p.place); }
function nextPlayer(room, fromId) {
  const all=room.players, start=all.findIndex(p=>p.id===fromId);
  for(let n=1;n<=all.length;n++){const p=all[(start+n)%all.length];if(p && !p.place)return p;}
  return null;
}
function legalCards(room, player) {
  const g=room.game;
  if(!g.leadSuit) return g.firstTrick ? player.hand.filter(c=>c==="AS") : [...player.hand];
  const following=player.hand.filter(c=>c.endsWith(g.leadSuit));
  if(following.length) return following;
  if(g.firstTrick) return player.hand.filter(c=>rankValue(c)<=8); // 2 through 10 only
  return [...player.hand];
}
function finishPlaces(room) {
  const empty=room.players.filter(p=>!p.place && p.hand.length===0);
  for(const p of empty){p.place=room.players.filter(x=>x.place).length+1;}
}
function resolveTrick(room) {
  const g=room.game;
  const winnerEntry=g.trick.filter(t=>!t.thula && t.card.endsWith(g.leadSuit)).sort((a,b)=>rankValue(b.card)-rankValue(a.card))[0];
  const winner=room.players.find(p=>p.id===winnerEntry.playerId);
  const won=g.trick.map(t=>t.card);
  winner.hand.push(...won); sortHand(winner.hand);
  const playedCount=g.trick.length;
  finishPlaces(room);
  const out=room.players.filter(p=>p.place).map(p=>p.name+" finished "+p.place+(p.place===1?"st":p.place===2?"nd":p.place===3?"rd":"th"));
  g.lastWinnerId=winner.id; g.leaderId=winner.id; g.turnId=winner.id;
  g.message=winner.name+" wins the trick and collects "+playedCount+" cards back into their hand."+ (out.length?" "+out.join(", ")+".":"");
  g.trick=[]; g.leadSuit=null; g.firstTrick=false; g.trickNumber++;
  const remaining=activePlayers(room);
  if(remaining.length<=1){
    const last=remaining[0];
    if(last){last.place=room.players.length;g.message+=" "+last.name+" is Bhabi.";}
    room.status="finished"; g.turnId=null; return;
  }
}
function playCard(room, player, card) {
  const g=room.game;
  if(room.status!=="playing")return {ok:false,error:"The game is not active."};
  if(g.turnId!==player.id)return {ok:false,error:"Wait for your turn."};
  if(!player.hand.includes(card))return {ok:false,error:"That card is not in your hand."};
  const allowed=legalCards(room,player);
  if(!allowed.includes(card))return {ok:false,error:g.firstTrick && g.leadSuit && !player.hand.some(c=>c.endsWith(g.leadSuit)) ? "On the first trick, when you have no Spades, play a card from 2 to 10." : "You must follow the suit that was led."};
  const thula=!!g.leadSuit && !card.endsWith(g.leadSuit);
  player.hand.splice(player.hand.indexOf(card),1);
  if(!g.leadSuit)g.leadSuit=card.slice(-1);
  g.trick.push({playerId:player.id,card,thula});
  const stillToPlay=room.players.filter(p=>!p.place && !g.trick.some(t=>t.playerId===p.id));
  if(stillToPlay.length===0){resolveTrick(room);}
  else {
    const next=nextPlayer(room,player.id);
    g.turnId=next?.id || null;
    g.message=thula?player.name+" played Thula.":player.name+" played "+card+".";
  }
  return {ok:true};
}
function leaveRoom(socket) {
  const code=socket.data.roomCode;
  if(!code)return;
  const room=rooms.get(code);socket.data.roomCode=null;socket.leave(code);
  if(!room)return;
  const player=room.players.find(p=>p.id===socket.id);
  if(player)player.connected=false;
  if(room.status==="waiting"){
    room.players=room.players.filter(p=>p.id!==socket.id);
    if(!room.players.length)rooms.delete(code);
    else {if(room.hostId===socket.id)room.hostId=room.players[0].id;sendRoom(room);}
  } else sendRoom(room);
}
io.on("connection",socket=>{
  socket.on("room:create",({name}={},cb=()=>{})=>{
    if(socket.data.roomCode)return cb({ok:false,error:"Leave your current room first."});
    const code=crypto.randomBytes(3).toString("hex").toUpperCase();
    const room={code,hostId:socket.id,status:"waiting",players:[{id:socket.id,name:cleanName(name),connected:true,hand:[],place:null}]};
    rooms.set(code,room);socket.join(code);socket.data.roomCode=code;cb({ok:true,room:publicRoom(room)});sendRoom(room);
  });
  socket.on("room:join",({code,name}={},cb=()=>{})=>{
    if(socket.data.roomCode)return cb({ok:false,error:"Leave your current room first."});
    const room=rooms.get(String(code||"").trim().toUpperCase());
    if(!room)return cb({ok:false,error:"Room not found."});
    if(room.status!=="waiting")return cb({ok:false,error:"This game has already started."});
    if(room.players.length>=8)return cb({ok:false,error:"Room is full (8 players maximum)."});
    room.players.push({id:socket.id,name:cleanName(name),connected:true,hand:[],place:null});
    socket.join(room.code);socket.data.roomCode=room.code;cb({ok:true,room:publicRoom(room)});sendRoom(room);
  });
  socket.on("room:start",cb=>{
    const room=rooms.get(socket.data.roomCode);
    if(!room)return cb?.({ok:false,error:"Join a room first."});
    if(room.hostId!==socket.id)return cb?.({ok:false,error:"Only the host can start."});
    if(room.status!=="waiting")return cb?.({ok:false,error:"A match is already in progress."});
    if(room.players.length<3)return cb?.({ok:false,error:"At least 3 players are required."});
    startGame(room);sendState(room);cb?.({ok:true});
  });
  socket.on("game:play",({card}={},cb=()=>{})=>{
    const room=rooms.get(socket.data.roomCode),player=room?.players.find(p=>p.id===socket.id);
    if(!room||!player)return cb({ok:false,error:"You are not in a room."});
    const result=playCard(room,player,String(card||""));if(result.ok)sendState(room);cb(result);
  });
  socket.on("room:leave",()=>leaveRoom(socket));
  socket.on("disconnect",()=>leaveRoom(socket));
});
server.listen(PORT,()=>console.log("Thula Party running on port "+PORT));
