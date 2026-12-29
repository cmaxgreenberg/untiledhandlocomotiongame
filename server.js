const http=require('http'),fs=require('fs'),path=require('path');
const {WebSocketServer}=require('ws');
const web=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res)});
const wss=new WebSocketServer({server:web,maxPayload:4096});
const MAX=12;let nextId=1;
const count=room=>[...wss.clients].filter(c=>c.room===room).length;
const clean=t=>String(t||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,12);
function place(code){if(code!=='PUBLIC')return count(code)<MAX?code:null;
 for(let i=1;;i++){const r='PUBLIC#'+i;if(count(r)<MAX)return r}}
wss.on('connection',ws=>{ws.id=nextId++;ws.alive=true;
 ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch(e){return}
  if(!m||typeof m!=='object')return;
  const code=clean(m.room)||'PUBLIC';
  if(code!==ws.code){const r=place(code);if(!r)return ws.send(JSON.stringify({t:'full'}));ws.code=code;ws.room=r}
  ws.state=m.state;if(m.toggle){const g=game(ws.room);g.on=!g.on;g.ids.clear();g.end=0}})});
const games={};const game=r=>games[r]=games[r]||{on:false,ids:new Map(),end:0};
function near(a,b){try{return a.state.hands.some(h=>[0,.4].some(dy=>Math.hypot(h[0]-b.state.head[0],h[1]-(b.state.head[1]-dy),h[2]-b.state.head[2])<.35))}catch(e){return false}}
function play(room,list){const g=game(room),now=Date.now();if(!g.on||list.length<2){g.ids.clear();return g}
 for(const id of g.ids.keys())if(!list.some(c=>c.id===id))g.ids.delete(id);
 if(g.end){if(now>g.end){g.end=0;g.ids.clear()}return g}
 if(!g.ids.size){g.first=list[Math.floor(Math.random()*list.length)].id;g.ids.set(g.first,now+3000)}
 for(const a of list)if(g.ids.has(a.id)&&now>g.ids.get(a.id))for(const b of list)if(!g.ids.has(b.id)&&near(a,b))g.ids.set(b.id,now+2000);
 if(g.ids.size===list.length)g.end=now+5000;return g}
setInterval(()=>{const rooms={};for(const c of wss.clients)if(c.room&&c.state)(rooms[c.room]=rooms[c.room]||[]).push(c);
 for(const [room,list] of Object.entries(rooms)){const g=play(room,list);for(const c of list)if(c.readyState===1)c.send(JSON.stringify({t:'s',players:list.filter(o=>o!==c).map(o=>({id:o.id,s:o.state})),you:c.id,tag:g.on,ids:[...g.ids.keys()],first:g.first}))}},66);
setInterval(()=>{for(const c of wss.clients){if(!c.alive){c.terminate();continue}c.alive=false;c.ping()}},15000);
web.listen(process.env.PORT||3000,()=>console.log('game running'));
