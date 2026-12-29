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
  ws.state=m.state})});
setInterval(()=>{const rooms={};for(const c of wss.clients)if(c.room&&c.state)(rooms[c.room]=rooms[c.room]||[]).push(c);
 for(const list of Object.values(rooms))for(const c of list)if(c.readyState===1)c.send(JSON.stringify({t:'s',players:list.filter(o=>o!==c).map(o=>({id:o.id,s:o.state}))}))},66);
setInterval(()=>{for(const c of wss.clients){if(!c.alive){c.terminate();continue}c.alive=false;c.ping()}},15000);
web.listen(process.env.PORT||3000,()=>console.log('game running'));
