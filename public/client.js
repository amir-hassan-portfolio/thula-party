const socket=io();
const $=id=>document.getElementById(id);
let currentRoom=null,hand=[];
const suitSymbol={S:"♠",H:"♥",C:"♣",D:"♦"};
const suitColor=s=>s==="H"||s==="D"?"red":"black";
function name(){return $("playerName").value.trim()||"Player";}
function message(id,text){$(id).textContent=text||"";}
function cardLabel(card){return card.slice(0,-1)+suitSymbol[card.slice(-1)];}
function cardButton(card,disabled=false){
 const b=document.createElement("button");b.className="playing-card "+suitColor(card.slice(-1));b.textContent=cardLabel(card);b.disabled=disabled;
 b.onclick=()=>socket.emit("game:play",{card},r=>{if(!r?.ok)message("gameNotice",r?.error||"Could not play that card.");else message("gameNotice","");});
 return b;
}
function showLobby(room){
 currentRoom=room;$("welcome").classList.add("hidden");
 const playing=room.status==="playing"||room.status==="finished";
 $("lobby").classList.toggle("hidden",playing);$("game").classList.toggle("hidden",!playing);
 $("roomTitle").textContent="Room "+room.code;
 $("players").innerHTML="";
 room.players.forEach((p,i)=>{const el=document.createElement("div");el.className="player";const n=document.createElement("strong");n.textContent=(i+1)+". "+p.name;const s=document.createElement("small");s.textContent=p.place?(p.place===room.players.length?"BHABI":"#"+p.place):(p.id===room.hostId?"HOST":(p.connected?"CONNECTED":"DISCONNECTED"));el.append(n,s);$("players").append(el)});
 $("startBtn").disabled=room.status!=="waiting"||room.players.length<3;
 $("startBtn").textContent="Start game";
 message("lobbyNotice",room.players.length<3?"Waiting for at least 3 players.":"Ready when the host starts.");
 if(playing)renderGame(room);
}
function renderGame(room){
 const g=room.game;if(!g)return;
 $("gameRoomTitle").textContent="Room "+room.code;
 $("tablePlayers").innerHTML="";
 room.players.forEach(p=>{const el=document.createElement("div");el.className="seat"+(p.id===g.turnId?" active":"")+(p.place?" out":"");
 const nm=document.createElement("strong");nm.textContent=p.name+(p.id===g.turnId?" · TURN":"");
 const ct=document.createElement("span");ct.textContent=p.place?(p.place===room.players.length?"BHABI":"FINISHED #"+p.place):p.cardCount+" cards";
 el.append(nm,ct);$("tablePlayers").append(el);});
 $("trickCards").innerHTML="";
 g.trick.forEach(t=>{const el=document.createElement("div");el.className="played";const who=document.createElement("small");who.textContent=t.name+(t.thula?" · THULA":"");const c=document.createElement("div");c.className="playing-card face "+suitColor(t.card.slice(-1));c.textContent=cardLabel(t.card);el.append(who,c);$("trickCards").append(el);});
 $("turnText").textContent=g.finished?"Match finished":(g.turnId===socket.id?"Your turn":(room.players.find(p=>p.id===g.turnId)?.name||"Waiting")+"'s turn");
 $("gameMessage").textContent=g.message||"";
 $("hand").innerHTML="";
 hand.forEach(c=>$("hand").append(cardButton(c,g.turnId!==socket.id||g.finished)));
 $("gameNotice").textContent=g.finished?"Final results: "+room.players.slice().sort((a,b)=>(a.place||99)-(b.place||99)).map(p=>p.place===room.players.length?"Bhabi: "+p.name:"#"+p.place+": "+p.name).join(" · "):"";
 $("leaveGameBtn").disabled=false;
 $("newGameHint").textContent=g.finished?"The match is over. The host can create a new room for another game.":"Finish the match or leave before starting another game.";
}
function report(r){if(!r?.ok)message("notice",r?.error||"Something went wrong.");else{message("notice","");showLobby(r.room);}}
$("createBtn").onclick=()=>{message("notice","");socket.emit("room:create",{name:name()},report)};
$("joinBtn").onclick=()=>{message("notice","");socket.emit("room:join",{name:name(),code:$("roomCode").value},report)};
$("startBtn").onclick=()=>socket.emit("room:start",r=>{if(!r?.ok)message("lobbyNotice",r?.error);});
$("leaveBtn").onclick=$("leaveGameBtn").onclick=()=>{socket.emit("room:leave");currentRoom=null;hand=[];$("game").classList.add("hidden");$("lobby").classList.add("hidden");$("welcome").classList.remove("hidden");};
$("copyBtn").onclick=async()=>{if(!currentRoom)return;try{await navigator.clipboard.writeText(currentRoom.code);$("copyBtn").textContent="Copied!";}catch{$("copyBtn").textContent="Code: "+currentRoom.code}};
socket.on("room:update",room=>{if(currentRoom?.code===room.code)showLobby(room)});
socket.on("hand:update",data=>{hand=data.hand||[];if(currentRoom?.game)renderGame(currentRoom);});
socket.on("connect_error",()=>message("notice","Cannot connect to the game server. Please refresh and try again."));
