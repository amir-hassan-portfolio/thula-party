const socket = io();
const $ = id => document.getElementById(id);
let currentRoom = null;
function name(){return $("playerName").value.trim() || "Player";}
function message(id,text){$(id).textContent=text||"";}
function showLobby(room){
 currentRoom=room; $("welcome").classList.add("hidden"); $("lobby").classList.remove("hidden");
 $("roomTitle").textContent="Room "+room.code; $("copyBtn").textContent="Copy invite code";
 $("players").innerHTML="";
 room.players.forEach((p,i)=>{const el=document.createElement("div");el.className="player";const n=document.createElement("strong");n.textContent=(i+1)+". "+p.name;const s=document.createElement("small");s.textContent=p.id===room.hostId?"HOST":(p.connected?"CONNECTED":"LEFT");el.append(n,s);$("players").append(el)});
 $("startBtn").disabled=room.status!=="waiting"||room.players.length<3;
 $("startBtn").textContent=room.status==="playing"?"Game started":"Start game";
 message("lobbyNotice",room.status==="playing"?"Room is locked while this match is in progress. Card gameplay is the next development step.":room.players.length<3?"Waiting for at least 3 players.":"Ready when the host starts.");
}
function report(result){if(!result?.ok)message("notice",result?.error||"Something went wrong.");else {message("notice","");showLobby(result.room)}}
$("createBtn").onclick=()=>{message("notice","");socket.emit("room:create",{name:name()},report)};
$("joinBtn").onclick=()=>{message("notice","");socket.emit("room:join",{name:name(),code:$("roomCode").value},report)};
$("startBtn").onclick=()=>socket.emit("room:start",r=>{if(!r?.ok)message("lobbyNotice",r?.error);});
$("leaveBtn").onclick=()=>{socket.emit("room:leave");currentRoom=null;$("lobby").classList.add("hidden");$("welcome").classList.remove("hidden")};
$("copyBtn").onclick=async()=>{if(!currentRoom)return;try{await navigator.clipboard.writeText(currentRoom.code);$("copyBtn").textContent="Copied!";}catch{$("copyBtn").textContent="Code: "+currentRoom.code}};
socket.on("room:update",room=>{if(currentRoom?.code===room.code)showLobby(room)});
socket.on("connect_error",()=>message("notice","Cannot connect to the game server. Please refresh and try again."));
