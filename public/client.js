const socket=io();
const $=id=>document.getElementById(id);
let currentRoom=null,hand=[],legal=[],timerTick=null;
const suits={S:"♠",H:"♥",C:"♣",D:"♦"};
const red=c=>["H","D"].includes(c.slice(-1));
const label=c=>c.slice(0,-1)+suits[c.slice(-1)];
function msg(id,t){$(id).textContent=t||"";}
function playerName(){return $("playerName").value.trim()||"Player";}
function cardNode(card,enabled=false,index=0){
 const b=document.createElement("button");
 b.className="playing-card "+(red(card)?"red":"black")+(enabled?" playable":" dimmed");
 b.innerHTML='<span class="rank">'+card.slice(0,-1)+'</span><span class="suit">'+suits[card.slice(-1)]+'</span>';
 b.style.setProperty("--i",index);
 b.disabled=!enabled;
 b.onclick=()=>{b.classList.add("flying");socket.emit("game:play",{card},r=>{if(!r?.ok){msg("gameNotice",r?.error||"That card cannot be played.");b.classList.remove("flying");}else msg("gameNotice","");});};
 return b;
}
function showLobby(room){
 currentRoom=room;$("welcome").classList.add("hidden");
 const playing=room.status==="playing"||room.status==="finished";
 $("lobby").classList.toggle("hidden",playing);$("game").classList.toggle("hidden",!playing);
 $("roomTitle").textContent="Room "+room.code;
 $("players").innerHTML="";
 room.players.forEach((p,i)=>{const el=document.createElement("div");el.className="player";el.innerHTML='<span class="player-emoji">'+["🦊","🐼","🐸","🐯","🐻","🐰","🐨","🦁"][i]+'</span>';const info=document.createElement("div");const n=document.createElement("strong");n.textContent=p.name;const st=document.createElement("small");st.textContent=p.id===room.hostId?"HOST":p.connected?"READY":"OFFLINE";info.append(n,st);el.append(info);$("players").append(el);});
 $("startBtn").disabled=room.status!=="waiting"||room.players.length<3;
 msg("lobbyNotice",room.players.length<3?"Waiting for at least 3 players.":"Everyone ready? Let the game begin!");
 if(playing)renderGame(room);
}


function animateDealToSeats(room){
 const table=document.querySelector(".table-wood");
 const seats=[...document.querySelectorAll(".avatar-seat")];
 if(!table||!seats.length)return;
 const rect=table.getBoundingClientRect(),startX=rect.left+rect.width/2,startY=rect.top+rect.height/2;
 for(let i=0;i<52;i++){
  const seat=seats[i%seats.length],to=seat.getBoundingClientRect();
  const card=document.createElement("div");card.className="deal-flight-card";
  card.style.left=startX+"px";card.style.top=startY+"px";
  document.body.append(card);
  const dx=to.left+to.width/2-startX,dy=to.top+to.height/2-startY;
  card.animate([{transform:"translate(-50%,-50%) translate(0,0) rotateY(0) scale(.5)",opacity:0},{opacity:1,offset:.12},{transform:"translate(-50%,-50%) translate("+dx+"px,"+dy+"px) rotateY(540deg) rotateZ("+(i%2?16:-16)+"deg) scale(.72)",opacity:0}],{duration:520,delay:i*52,easing:"cubic-bezier(.2,.7,.2,1)",fill:"forwards"}).onfinish=()=>card.remove();
 }
}

function animateOutcome(previous,next,players){
 if(!previous?.trick?.length||!next||next.trick?.length||!["clean","thulla"].includes(next.lastOutcome))return;
 const sourceCards=[...document.querySelectorAll("#trickCards .playing-card")];
 const target=next.lastOutcome==="clean"?document.querySelector(".side-deck"):document.querySelector(".seat-"+players.findIndex(p=>p.id===next.lastWinnerId));
 if(!target)return;
 const to=target.getBoundingClientRect();
 sourceCards.forEach((node,i)=>{
  const from=node.getBoundingClientRect();
  const ghost=node.cloneNode(true);
  ghost.disabled=true;
  ghost.style.cssText += ";position:fixed;left:"+from.left+"px;top:"+from.top+"px;width:"+from.width+"px;height:"+from.height+"px;z-index:99;pointer-events:none;margin:0";
  document.body.append(ghost);
  const dx=(to.left+to.width/2)-(from.left+from.width/2);
  const dy=(to.top+to.height/2)-(from.top+from.height/2);
  const duration=next.lastOutcome==="clean"?520:680;
  ghost.animate([{transform:"translate(0,0) rotate(0deg) scale(1)",opacity:1},{transform:"translate("+dx+"px,"+dy+"px) rotate("+(i%2?18:-18)+"deg) scale(.35)",opacity:.15}],{duration,delay:i*55,easing:"cubic-bezier(.22,.75,.25,1)",fill:"forwards"}).onfinish=()=>ghost.remove();
 });
}

function renderGame(room){
 const g=room.game;if(!g)return;
 $("gameRoomTitle").textContent=room.code;
 $("tablePlayers").innerHTML="";
 const count=room.players.length;
 $("tablePlayers").className="seat-ring players-"+count;
 room.players.forEach((p,i)=>{
  const el=document.createElement("div");el.className="avatar-seat seat-"+i+(p.id===g.turnId?" active":"")+(p.place?" finished":"")+(p.left?" player-left":"");
  const face=document.createElement("div");face.className="avatar-face";face.textContent=["🦊","🐼","🐸","🐯","🐻","🐰","🐨","🦁"][i];
  const nm=document.createElement("strong");nm.textContent=p.name;
  const ct=document.createElement("small");ct.textContent=p.left?"LEFT":p.place?(p.place===count?"BHABHI":"ESCAPED #"+p.place):p.cardCount+" cards";
  const turn=document.createElement("span");turn.className="turn-dot";turn.textContent=p.id===g.turnId?"YOUR TURN":"";
  el.append(face,nm,ct,turn);$("tablePlayers").append(el);
 });
 $("trickCards").innerHTML="";
 g.trick.forEach((t,i)=>{const wrap=document.createElement("div");wrap.className="played-card"+(t.thula?" thulla-play":"")+(t.openingException?" opening-play":"");wrap.style.setProperty("--i",i);const card=cardNode(t.card,false,i);card.disabled=true;const who=document.createElement("small");who.textContent=t.name;wrap.append(card,who);$("trickCards").append(wrap);});
 const me=room.players.find(p=>p.id===socket.id);
 $("turnText").textContent=g.finished?"🏆 Game finished":g.turnId===socket.id?"✨ Your turn!":(room.players.find(p=>p.id===g.turnId)?.name||"Player")+"'s turn";
 $("gameMessage").textContent=g.message||"Play your card!";
 $("discardCount").textContent=(g.discardCount||0)+" cards";
 $("hand").innerHTML="";
 hand.forEach((c,i)=>$("hand").append(cardNode(c,g.turnId===socket.id&&!g.finished&&legal.includes(c),i)));
 $("handHint").textContent=g.turnId===socket.id?"Choose a glowing card":"Wait for your turn";
 $("gameNotice").textContent=g.finished?"RESULTS: "+room.players.slice().sort((a,b)=>(a.place||99)-(b.place||99)).map(p=>p.place===count?"Bhabhi: "+p.name:"#"+p.place+" "+p.name).join(" · "):"";
 $("newGameHint").textContent=g.finished?"Match complete! Create a new room to play again.":"";
 if(g.lastOutcome==="thulla") $("gameMessage").classList.add("thulla-message"); else $("gameMessage").classList.remove("thulla-message");
 if(timerTick)clearInterval(timerTick);const timer=$("turnTimer");const tick=()=>{const n=g.turnDeadline?Math.max(0,Math.ceil((g.turnDeadline-Date.now())/1000)):0;timer.textContent=g.turnId?"⏱ "+n+"s":"";timer.classList.toggle("timer-urgent",n<=3&&!!g.turnId);};tick();timerTick=setInterval(tick,200);
}
function report(r){if(!r?.ok)msg("notice",r?.error||"Something went wrong.");else{msg("notice","");showLobby(r.room);}}
$("createBtn").onclick=()=>{msg("notice","");socket.emit("room:create",{name:playerName()},report);};
$("joinBtn").onclick=()=>{msg("notice","");socket.emit("room:join",{name:playerName(),code:$("roomCode").value},report);};
$("startBtn").onclick=()=>socket.emit("room:start",r=>{if(!r?.ok)msg("lobbyNotice",r?.error);});
$("leaveBtn").onclick=$("leaveGameBtn").onclick=()=>{socket.emit("room:leave");currentRoom=null;hand=[];legal=[];$("game").classList.add("hidden");$("lobby").classList.add("hidden");$("welcome").classList.remove("hidden");};
$("copyBtn").onclick=async()=>{if(!currentRoom)return;try{await navigator.clipboard.writeText(currentRoom.code);$("copyBtn").textContent="Copied!";}catch{$("copyBtn").textContent="Code: "+currentRoom.code;}};
socket.on("room:update",room=>{if(currentRoom?.code===room.code){const starting=!currentRoom.game&&room.status==="playing";animateOutcome(currentRoom.game,room.game,room.players);showLobby(room);if(starting)animateDealToSeats(room);}});
socket.on("hand:update",data=>{hand=data.hand||[];legal=data.legal||[];if(currentRoom?.game){renderGame(currentRoom);if(currentRoom.game.trickNumber===1&&!currentRoom.game.trick.length){[...$("hand").querySelectorAll(".playing-card")].forEach((el,i)=>{el.classList.add("deal-in");el.style.setProperty("--deal-i",i);});}}});
socket.on("connect_error",()=>msg("notice","Cannot connect to the game server. Refresh and try again."));
