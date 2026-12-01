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
const rankValue = card => RANKS.indexOf(card.slice(0, -1));
function cleanName(value) {
  return String(value || "Player").trim().replace(/[^a-zA-Z0-9 _-]/g, "").slice(0, 18) || "Player";
}
function makeDeck() { return SUITS.flatMap(s => RANKS.map(r => r + s)); }
function sortHand(hand) {
  return hand.sort((a,b) => SUITS.indexOf(a.slice(-1))-SUITS.indexOf(b.slice(-1)) || rankValue(a)-rankValue(b));
}
function publicRoom(room) {
  return { code: room.code, hostId: room.hostId, status: room.status,
    players: room.players.map(p => ({ id:p.id, name:p.name, connected:p.connected, left:!!p.left, cardCount:p.hand?.length ?? 0, place:p.place || null })),
    game: room.status === "playing" || room.status === "finished" ? publicGame(room) : null };
}
function publicGame(room) {
  const g=room.game;
  return { turnId:g.turnId, turnDeadline:g.turnDeadline || null, leaderId:g.leaderId, leadSuit:g.leadSuit, firstTrick:g.firstTrick,
    trick:g.trick.map(t=>({playerId:t.playerId, name:room.players.find(p=>p.id===t.playerId)?.name || "Player", card:t.card, thula:t.thula, openingException:t.openingException})),
    trickNumber:g.trickNumber, lastWinnerId:g.lastWinnerId, message:g.message,
    discardCount:g.discardPile.length, lastOutcome:g.lastOutcome,
    finished:room.status==="finished",
    bhabiId:room.players.find(p=>p.place===room.players.filter(x=>!x.left).length)?.id || null };
}
function sendRoom(room) { io.to(room.code).emit("room:update", publicRoom(room)); }
function sendPrivateHands(room) {
  for (const p of room.players) if (p.connected) io.to(p.id).emit("hand:update", { hand:p.hand ? [...p.hand] : [], legal: room.status === "playing" && room.game.turnId === p.id ? legalCards(room, p) : [] });
}
function sendState(room) { sendRoom(room); sendPrivateHands(room); }
function setTurn(room, playerId) {
 const g=room.game; if(g.turnTimer)clearTimeout(g.turnTimer);
 g.turnId=playerId||null; g.turnDeadline=playerId?Date.now()+10000:null;
 if(!playerId||room.status!=="playing")return;
 g.turnTimer=setTimeout(()=>{if(room.status!=="playing"||g.turnId!==playerId)return;const p=room.players.find(x=>x.id===playerId&&!x.left&&!x.place);if(!p)return;const choices=legalCards(room,p);if(choices.length){playCard(room,p,choices[0]);g.message+=" (10-second timeout: an available card was played automatically.)";sendState(room);}},10000);
}
function shuffle(a) {
  for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function startGame(room) {
  const deck=shuffle(makeDeck());
  room.players.forEach(p=>{p.hand=[];p.place=null;p.left=false;});
  deck.forEach((card,i)=>room.players[i%room.players.length].hand.push(card));
  room.players.forEach(p=>sortHand(p.hand));
  const starter=room.players.find(p=>p.hand.includes("AS"));
  room.status="playing";
  room.game={turnId:starter.id,turnDeadline:null,turnTimer:null,leaderId:starter.id,leadSuit:null,firstTrick:true,trick:[],trickNumber:1,
    lastWinnerId:null,message:starter.name+" holds A♠ and leads the opening trick.",
    discardPile:[],lastOutcome:null};
 setTurn(room,starter.id);
}
function activePlayers(room) { return room.players.filter(p=>!p.place&&!p.left); }
function nextPlayer(room, fromId) {
  const all=room.players, start=all.findIndex(p=>p.id===fromId);
  for(let n=1;n<=all.length;n++){const p=all[(start+n)%all.length];if(p && !p.place&&!p.left)return p;}
  return null;
}
function legalCards(room, player) {
  const g=room.game;
  if(!g.leadSuit) return g.firstTrick ? player.hand.filter(c=>c==="AS") : [...player.hand];
  const following=player.hand.filter(c=>c.endsWith(g.leadSuit));
  if(following.length) return following;
  if(g.firstTrick) return player.hand.filter(c=>rankValue(c)<=8); // opening exception: 2 through 10, not Thulla
  return [...player.hand]; // unable to follow: any card, and this triggers Thulla
}
function finishPlaces(room) {
  const empty=room.players.filter(p=>!p.place && p.hand.length===0);
  for(const p of empty){p.place=room.players.filter(x=>x.place).length+1;}
}
function endGameIfNeeded(room) {
  const remaining=activePlayers(room);
  if(remaining.length<=1){
    if(remaining[0])remaining[0].place=room.players.filter(p=>!p.left).length;
    room.status="finished";if(room.game.turnTimer)clearTimeout(room.game.turnTimer);room.game.turnDeadline=null;room.game.turnId=null;
    room.game.message += remaining[0] ? " "+remaining[0].name+" is Bhabhi." : "";
    return true;
  }
  return false;
}
function highestLedSuitEntry(g) {
  return g.trick.filter(t=>t.card.endsWith(g.leadSuit))
    .sort((a,b)=>rankValue(b.card)-rankValue(a.card))[0];
}
function resolveCleanTrick(room) {
  const g=room.game, top=highestLedSuitEntry(g);
  if(!top){g.message="The trick could not be resolved.";return;}
  const leader=room.players.find(p=>p.id===top.playerId);
  const count=g.trick.length;
  g.discardPile.push(...g.trick.map(t=>t.card));
  g.lastOutcome="clean";
  g.lastWinnerId=leader.id;
  finishPlaces(room);
  g.trick=[];
  g.leadSuit=null;
  g.firstTrick=false;
  g.trickNumber++;
  if(endGameIfNeeded(room))return;
  g.leaderId=leader.id;setTurn(room,leader.id);
  g.message="Clean trick! Cards go to the side deck. "+leader.name+" leads next.";
}
function resolveThulla(room) {
  const g=room.game, top=highestLedSuitEntry(g);
  if(!top){g.message="Thulla!";return;}
  const burdened=room.players.find(p=>p.id===top.playerId);
  const cards=g.trick.map(t=>t.card);
  burdened.hand.push(...cards);sortHand(burdened.hand);
  g.lastOutcome="thulla";
  g.lastWinnerId=burdened.id;
  g.trick=[];
  g.leadSuit=null;
  g.firstTrick=false;
  g.trickNumber++;
  finishPlaces(room);
  if(burdened.place){burdened.place=null;} // picking up the table means they have not escaped
  if(endGameIfNeeded(room))return;
  g.leaderId=burdened.id;setTurn(room,burdened.id);
  g.message="THULLA! "+burdened.name+" must pick up all table cards and lead next.";
}
function playCard(room, player, card) {
  const g=room.game;
  if(room.status!=="playing")return {ok:false,error:"The game is not active."};
  if(g.turnId!==player.id)return {ok:false,error:"Wait for your turn."};
  if(!player.hand.includes(card))return {ok:false,error:"That card is not in your hand."};
  const allowed=legalCards(room,player);
  if(!allowed.includes(card))return {ok:false,error:g.firstTrick && g.leadSuit && !player.hand.some(c=>c.endsWith(g.leadSuit)) ? "Opening trick exception: play a card from 2 to 10 only." : "You must follow the led suit if you can."};
  const offSuit=!!g.leadSuit && !card.endsWith(g.leadSuit);
  const openingException=offSuit && g.firstTrick;
  const thula=offSuit && !g.firstTrick;
  player.hand.splice(player.hand.indexOf(card),1);
  if(!g.leadSuit)g.leadSuit=card.slice(-1);
  g.trick.push({playerId:player.id,card,thula,openingException});
  if(thula){
    resolveThulla(room); // Thulla stops the trick immediately
    return {ok:true};
  }
  const everyonePlayed=activePlayers(room).every(p=>g.trick.some(t=>t.playerId===p.id));
  if(everyonePlayed)resolveCleanTrick(room);
  else {
    const next=nextPlayer(room,player.id);
    setTurn(room,next?.id || null);
    g.message=openingException ? player.name+" used the opening 2–10 exception (not Thulla)." : player.name+" played "+card+".";
  }
  return {ok:true};
}
function leaveRoom(socket) {
 const code=socket.data.roomCode;if(!code)return;
 const room=rooms.get(code);socket.data.roomCode=null;socket.leave(code);if(!room)return;
 const player=room.players.find(p=>p.id===socket.id);if(!player)return;
 if(room.status==="waiting"){room.players=room.players.filter(p=>p.id!==socket.id);if(!room.players.length)rooms.delete(code);else{if(room.hostId===socket.id)room.hostId=room.players[0].id;sendRoom(room);}return;}
 if(room.status==="playing"){
  const g=room.game,wasTurn=g.turnId===player.id;
  player.left=true;player.connected=false;player.hand=[];
  g.trick=g.trick.filter(t=>t.playerId!==player.id);
  if(!g.trick.length)g.leadSuit=null;
  if(wasTurn)setTurn(room,nextPlayer(room,player.id)?.id||null);
  if(activePlayers(room).length<=1){
   const last=activePlayers(room)[0];if(last)last.place=room.players.filter(p=>!p.left).length;
   room.status="finished";if(g.turnTimer)clearTimeout(g.turnTimer);g.turnId=null;g.turnDeadline=null;
   g.message=last?player.name+" left. "+last.name+" is Bhabhi.":player.name+" left. Game ended.";
  }else {
   const allRemainingHavePlayed=activePlayers(room).every(p=>g.trick.some(t=>t.playerId===p.id));
   if(allRemainingHavePlayed && g.trick.length) resolveCleanTrick(room);
   g.message=player.name+" left the game. Their cards have been removed.";
  }
  sendState(room);return;
 }
 player.left=true;player.connected=false;player.hand=[];sendRoom(room);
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
