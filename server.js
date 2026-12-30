const http=require('http'),fs=require('fs'),path=require('path');
const {WebSocketServer}=require('ws');
const web=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res)});
const wss=new WebSocketServer({server:web,maxPayload:32768});
const MAX=12;let nextId=1;
// owner codes come from Render's Environment settings, never from a file
const letters=v=>String(v||'').toUpperCase().replace(/[^A-Z]/g,'');
const OWNER_CODE=letters(process.env.OWNER_CODE),CO_CODE=letters(process.env.CO_CODE);
const tries={};let allTries=[];
function roleFor(ip,key){const old=Date.now()-600000;const mine=tries[ip]=(tries[ip]||[]).filter(t=>t>old);allTries=allTries.filter(t=>t>old);
 if(!key||mine.length>=5||allTries.length>=200)return '';
 if(OWNER_CODE.length>=6&&key===OWNER_CODE)return 'owner';
 if(CO_CODE.length>=6&&key===CO_CODE)return 'co';
 mine.push(Date.now());allTries.push(Date.now());return ''}
const shallow=(v,d=0)=>!v||typeof v!=='object'||(d<6&&Object.values(v).every(x=>shallow(x,d+1)));
function safeState(ws,st){if(!st||typeof st!=='object'||!shallow(st))return null;
 const eq=st.look&&st.look.equip;if(eq&&typeof eq==='object')for(const k in eq){const v=eq[k];
  if((v==='OWNER'&&!ws.owner)||(v==='COOWNER'&&!ws.co)||(v==='STICK'&&!ws.owner&&!ws.co))eq[k]=''}
 return st}
const BANFILE=path.join(__dirname,'bans.json');let bans=[];try{bans=JSON.parse(fs.readFileSync(BANFILE))}catch(e){}
const saveBans=()=>fs.writeFile(BANFILE,JSON.stringify(bans),()=>{});
const banOf=ws=>{bans=bans.filter(b=>!b.until||b.until>Date.now());return bans.find(b=>b.pid===ws.pid||b.ip===ws.ip)};
function command(ws,c){const t=[...wss.clients].find(o=>o.id===c.id&&!o.owner);if(!ws.owner&&!['kick','tp','tpall'].includes(c.a))return;
 if((c.a==='tp'||c.a==='tpall')&&Array.isArray(c.pos)){const m=JSON.stringify({t:'tp',pos:c.pos.slice(0,3).map(Number)});for(const o of wss.clients)if(o!==ws&&o.room===ws.room&&(c.a==='tpall'||o.id===c.id))o.send(m);return}
 if(c.a==='kick'&&t)t.send(JSON.stringify({t:'kick',code:Array.from({length:8},()=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.random()*26|0]).join('')}));
 if(c.a==='ban'&&t){const h=Math.max(0,Math.min(Number(c.hours)||0,87600));bans.push({k:Date.now()+'-'+t.id,pid:t.pid,ip:t.ip===ws.ip?null:t.ip,name:String(t.state&&t.state.name||'?').slice(0,12),until:h?Date.now()+h*3600000:0});saveBans()}
 if(c.a==='unban'){bans=bans.filter(b=>b.k!==c.id);saveBans()}}
const count=room=>[...wss.clients].filter(c=>c.room===room).length;
const clean=t=>String(t||'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,12);
function place(mode,code){const k=mode+':'+code;if(code!=='PUBLIC')return count(k)<MAX?k:null;
 for(let i=1;;i++){if(count(k+'#'+i)<MAX)return k+'#'+i}}
wss.on('connection',(ws,req)=>{ws.id=nextId++;ws.ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim();ws.alive=true;
 ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});
 ws.on('message',raw=>{try{const m=JSON.parse(raw);
  if(!m||typeof m!=='object')return;
  ws.pid=String(m.pid||'').slice(0,40)||'none'+ws.id;const key=typeof m.key==='string'?m.key.slice(0,12):'';if(key!==ws.key){ws.key=key;ws.role=roleFor(ws.ip,key)}ws.owner=ws.role==='owner';ws.co=ws.role==='co';
  const ban=banOf(ws);if(ban){ws.room=ws.code=ws.state=null;return ws.send(JSON.stringify({t:'banned',until:ban.until}))}
  if(m.sig){const o=[...wss.clients].find(x=>x.id===m.sig.to&&x.room===ws.room);if(o&&ws.room)o.send(JSON.stringify({t:'sig',from:ws.id,data:m.sig.data}));return}
  if((ws.owner||ws.co)&&m.cmd){if(m.cmd.a==='tagall'){if(!ws.owner)return;const g=game(ws.room);for(const x of wss.clients)if(x.room===ws.room&&g.on&&!g.ids.has(x.id))g.ids.set(x.id,Date.now())}else command(ws,m.cmd)}
  const mode=m.mode==='tag'||m.mode==='pvp'?m.mode:'hangout';
  if(m.hit&&ws.room){const o=[...wss.clients].find(x=>x.id===m.hit.id&&x.room===ws.room);
   if(o&&m.hit.kill&&(ws.owner||ws.co))o.send(JSON.stringify({t:'hit',kill:true}));
   else if(o&&m.hit.gun&&(ws.owner||ws.co)){if(Date.now()-(ws.lastShot||0)>70){ws.lastShot=Date.now();o.send(JSON.stringify({t:'hit',dmg:Math.min(100,Number(m.hit.gun)||0)}))}}
   else if(o&&ws.room.startsWith('pvp:')&&Date.now()-(ws.lastHit||0)>450){ws.lastHit=Date.now();o.send(JSON.stringify({t:'hit',dmg:m.hit.blade?35:20,from:ws.state&&ws.state.head}))}}
  const code=clean(m.room)||'PUBLIC';
  if(mode+code!==ws.code){const r=place(mode,code);if(!r)return ws.send(JSON.stringify({t:'full'}));ws.code=mode+code;ws.room=r}
  ws.state=safeState(ws,m.state);if(m.toggle){const g=game(ws.room);g.on=!g.on;g.ids.clear();g.end=0}}catch(e){console.log('ignored a bad message:',e.message)}})});
const games={};const game=r=>games[r]=games[r]||{on:false,ids:new Map(),end:0};
function near(a,b){try{return a.state.hands.some(h=>[0,.4].some(dy=>Math.hypot(h[0]-b.state.head[0],h[1]-(b.state.head[1]-dy),h[2]-b.state.head[2])<.35))}catch(e){return false}}
function play(room,list){const g=game(room),now=Date.now();g.on=room.startsWith('tag:');if(!g.on||list.length<2){g.ids.clear();return g}
 for(const id of g.ids.keys())if(!list.some(c=>c.id===id))g.ids.delete(id);
 if(g.end){if(now>g.end){g.end=0;g.ids.clear()}return g}
 if(!g.ids.size){const pool=list.filter(c=>c.id!==g.first);g.first=pool[Math.floor(Math.random()*pool.length)].id;g.ids.set(g.first,now+3000)}
 for(const a of list)if(g.ids.has(a.id)&&now>g.ids.get(a.id))for(const b of list)if(!g.ids.has(b.id)&&near(a,b))g.ids.set(b.id,now+2000);
 if(g.ids.size===list.length)g.end=now+5000;return g}
setInterval(()=>{const rooms={};for(const c of wss.clients)if(c.room&&c.state)(rooms[c.room]=rooms[c.room]||[]).push(c);
 for(const [room,list] of Object.entries(rooms)){const g=play(room,list);for(const c of list)if(c.readyState===1)c.send(JSON.stringify({t:'s',players:list.filter(o=>o!==c).map(o=>({id:o.id,s:o.state})),you:c.id,tag:g.on,ids:[...g.ids.keys()],first:g.first,owner:!!(c.owner||c.co),role:c.role||'',bans:c.owner?bans.slice(-50).map(b=>({k:b.k,name:b.name,until:b.until})):undefined}))}},66);
setInterval(()=>{for(const c of wss.clients){if(!c.alive){c.terminate();continue}c.alive=false;c.ping()}},15000);
web.listen(process.env.PORT||3000,()=>console.log('game running'));
