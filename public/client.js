import * as THREE from 'three';
const $ = id => document.getElementById(id);
const socket = io({ transports: ['websocket', 'polling'] });
const touch = matchMedia('(hover:none) and (pointer:coarse)').matches;
let renderer, scene, camera, clock, joined = false, myId = null, phase = 'vote', mapId = 'asylum', modeId = 'hunt', round = 0;
let players = new Map(), platforms = [], objects = new Map(), monster, exitMesh, keys = new Set(), lastSend = 0, lastInteract = 0;
let me = { x:0, y:0, z:15, yaw:0, pitch:0, vy:0, grounded:true, jumps:0, stamina:100, alive:true };
let stick = { x:0, y:0, active:false, id:null }, look = null, running = false, state = null;

const configs = {
 asylum:{fog:0x101a20,floor:0x252f32,wall:0x35444a,light:0x83aeb5},
 metro:{fog:0x1e1b18,floor:0x34312b,wall:0x514b3e,light:0xc3a475},
 carnival:{fog:0x21151b,floor:0x392d33,wall:0x4b343b,light:0xd98283}
};
function mat(color, emissive=0){return new THREE.MeshStandardMaterial({color,roughness:.88,emissive,emissiveIntensity:.3});}
function cube(parent,x,y,z,sx,sy,sz,color,em=0){const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat(color,em));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
function buildMap(id){
 mapId=id; const c=configs[id]||configs.asylum; scene.clear(); platforms=[]; objects.clear(); players.clear();
 scene.background=new THREE.Color(c.fog);scene.fog=new THREE.FogExp2(c.fog,.014);
 scene.add(new THREE.HemisphereLight(0xa6b8bf,0x101418,.55));
 const amb=new THREE.AmbientLight(c.light,.28);scene.add(amb);
 const sun=new THREE.DirectionalLight(0xa8b5b6,.45);sun.position.set(-20,35,18);scene.add(sun);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(124,124),mat(c.floor));floor.rotation.x=-Math.PI/2;floor.position.y=-.08;scene.add(floor);
 cube(scene,0,4,-61,124,8,1.5,c.wall);cube(scene,0,4,61,124,8,1.5,c.wall);cube(scene,-61,4,0,1.5,8,124,c.wall);cube(scene,61,4,0,1.5,8,124,c.wall);
 const plat=(x,y,z,sx,sy,sz)=>{cube(scene,x,y,z,sx,sy,sz,0x596568);platforms.push({x,z,top:y+sy/2,sx,sz});};
 [[-7,.7,8,5,1.4,4],[-2,1.65,1,3.2,1.2,3.2],[3,2.35,-4,3,1.1,3],[8,3.05,-10,4.5,1.2,2.8],[14,2,-16,3.5,1,3.5],[8,1.15,-22,4,1,3.2],[1,1.7,-28,4,1.1,3.2],[-7,2.25,-33,5,1,3],[-23,1,-4,7,1.5,3],[-28,2,-10,3,1.2,3],[-24,3,-16,4.5,1,2.5],[-17,1.6,22,6,1.2,3],[20,.8,13,6,1.5,4]].forEach(a=>plat(...a));
 for(let z=-42;z<=42;z+=14){cube(scene,-16,3.5,z,1.4,7,1.4,0x465255);cube(scene,16,3,z+4,1.4,6,1.4,0x3c474a);const l=new THREE.PointLight(c.light,18,16);l.position.set(-14,6,z);scene.add(l);}
 if(id==='metro'){cube(scene,0,.1,-8,11,.2,105,0x171b1c);cube(scene,-5,.2,-8,.2,.4,105,0x9d8a65);cube(scene,5,.2,-8,.2,.4,105,0x9d8a65);for(let z=-48;z<40;z+=12){cube(scene,-26,3,z,13,5.5,6,0x514f47);const l=new THREE.PointLight(0xd1a772,18,16);l.position.set(24,5,z);scene.add(l);}}
 if(id==='carnival'){for(let i=0;i<8;i++){const x=-39+i*11;cube(scene,x,1.4,-43,7,2.8,4,i%2?0x594047:0x594b3d);cube(scene,x,3,-43,7.4,.35,4.3,0x98606a);const l=new THREE.PointLight(0xe68c9a,17,14);l.position.set(x,4,-43);scene.add(l);}}
 for(let z=-48;z<=48;z+=24)cube(scene,0,8.2,z,110,.35,.55,0x293136);
 const gate=new THREE.Group();gate.position.set(0,0,-37);scene.add(gate);cube(gate,0,2.5,0,5,5,.6,0x1d292d);exitMesh=cube(gate,0,2.2,.35,3.8,4.4,.15,0x47756d,0x12342e);
 const clockFace=new THREE.Mesh(new THREE.CylinderGeometry(1,1,.2,24),mat(0x1a2022));clockFace.rotation.x=Math.PI/2;clockFace.position.set(0,5.5,60);scene.add(clockFace);
 monster=new THREE.Group();const body=new THREE.Mesh(new THREE.CapsuleGeometry(.65,1.4,4,8),mat(0x111418));body.position.y=1.1;monster.add(body);const head=new THREE.Mesh(new THREE.SphereGeometry(.48,12,10),mat(0x1a2024));head.position.y=2.1;monster.add(head);
 for(const x of [-.2,.2]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.09,8,8),new THREE.MeshBasicMaterial({color:0xf04c45}));eye.position.set(x,2.12,-.39);monster.add(eye);}
 scene.add(monster);monster.visible=false;
}
function setup(){
 renderer=new THREE.WebGLRenderer({canvas:$('game'),antialias:!touch,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,touch?1.25:1.7));renderer.setSize(innerWidth,innerHeight);
 renderer.shadowMap.enabled=!touch;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(76,innerWidth/innerHeight,.08,180);camera.rotation.order='YXZ';clock=new THREE.Clock();
 buildMap('asylum');const flash=new THREE.SpotLight(0xdce9e9,85,32,Math.PI/7,.42,1.4);flash.position.set(.1,-.08,0);flash.target.position.set(0,-.1,-1);camera.add(flash);camera.add(flash.target);camera.add(new THREE.PointLight(0xb5cdd1,1.4,5));scene.add(camera);
 addUI();addInputs();addEventListener('resize',resize);renderer.setAnimationLoop(frame);
}
function addUI(){
 $('play').onclick=()=>{if(joined)return;socket.emit('join',{name:$('name').value});joined=true;$('menu').classList.add('hidden');$('vote').classList.remove('hidden');};
 $('chatForm').onsubmit=e=>{e.preventDefault();const text=$('chatInput').value.trim();if(text)socket.emit('chat',{text});$('chatInput').value='';};
 $('chatToggle').onclick=()=> $('chat').classList.toggle('hidden');
 $('jump').onpointerdown=e=>{e.preventDefault();jump();};
 $('run').onpointerdown=e=>{e.preventDefault();running=true;};['pointerup','pointercancel','pointerleave'].forEach(t=>$('run').addEventListener(t,()=>running=false));
 $('use').onpointerdown=e=>{e.preventDefault();interact();};
}
function addInputs(){
 addEventListener('keydown',e=>{keys.add(e.code);if(e.code==='Space'){e.preventDefault();jump();}if(e.code==='KeyE')interact();if(e.code==='KeyQ')socket.emit('noise');});
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>keys.clear());
 $('game').onclick=()=>{if(joined&&!touch)$('game').requestPointerLock?.();};
 addEventListener('mousemove',e=>{if(document.pointerLockElement===$('game')){me.yaw-=e.movementX*.0022;me.pitch=THREE.MathUtils.clamp(me.pitch-e.movementY*.002,-1.3,1.3);}});
 $('stick').onpointerdown=e=>{stick.active=true;stick.id=e.pointerId;$('stick').setPointerCapture(e.pointerId);moveStick(e);};
 $('stick').onpointermove=moveStick;$('stick').onpointerup=stickEnd;$('stick').onpointercancel=stickEnd;
 $('look').onpointerdown=e=>{look={id:e.pointerId,x:e.clientX,y:e.clientY};$('look').setPointerCapture(e.pointerId);};
 $('look').onpointermove=e=>{if(!look||look.id!==e.pointerId)return;me.yaw-=(e.clientX-look.x)*.006;me.pitch=THREE.MathUtils.clamp(me.pitch-(e.clientY-look.y)*.005,-1.3,1.3);look.x=e.clientX;look.y=e.clientY;};
 $('look').onpointerup=()=>look=null;$('look').onpointercancel=()=>look=null;
}
function moveStick(e){if(!stick.active||stick.id!==e.pointerId)return;const r=$('stick').getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=len>42?42/len:1;stick.x=dx*s/42;stick.y=dy*s/42;}
function stickEnd(){stick.active=false;stick.x=0;stick.y=0;}
function jump(){if(!joined||!me.alive||phase!=='playing')return;if(me.grounded){me.vy=8.5;me.grounded=false;me.jumps=1;}else if(me.jumps<2){me.vy=7.4;me.jumps++;}}
function interact(){if(!joined||phase!=='playing'||Date.now()-lastInteract<350)return;lastInteract=Date.now();let nearest=null,dist=3.5;for(const o of (state?.objectives||[])){if(o.collected)continue;const d=Math.hypot(me.x-o.x,me.z-o.z);if(d<dist){nearest=o;dist=d;}}socket.emit('interact',nearest?nearest.id:'');}
function vote(kind,id){socket.emit('vote',{kind,choice:id});}
function renderVotes(s){$('maps').innerHTML='';$('modes').innerHTML='';s.maps.forEach(m=>{const b=document.createElement('button');b.className='option';b.innerHTML='<strong>'+m.name+'</strong><small>'+m.detail+'</small><em>'+((s.votes.map[m.id]||0)+' votos')+'</em>';b.onclick=()=>vote('map',m.id);$('maps').append(b);});s.modes.forEach(m=>{const b=document.createElement('button');b.className='option';b.innerHTML='<strong>'+m.name+'</strong><small>'+m.detail+'</small><em>'+((s.votes.mode[m.id]||0)+' votos')+'</em>';b.onclick=()=>vote('mode',m.id);$('modes').append(b);});}
function makeLabel(name,color){const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');x.fillStyle='rgba(0,0,0,.65)';x.fillRect(0,5,256,54);x.fillStyle=color;x.font='bold 27px monospace';x.textAlign='center';x.fillText(name,128,42);const t=new THREE.CanvasTexture(c);const m=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true}));m.scale.set(2.6,.65,1);return m;}
function syncPlayers(list){const keep=new Set();for(const p of list){if(p.id===myId)continue;keep.add(p.id);let g=players.get(p.id);if(!g){g=new THREE.Group();const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(.35,.9,4,8),mat(p.color));mesh.position.y=.95;g.add(mesh);g.add(makeLabel(p.name,p.color));scene.add(g);players.set(p.id,g);}g.position.set(p.x,p.y,p.z);g.rotation.y=p.yaw;g.visible=p.alive;}for(const [id,g] of players){if(!keep.has(id)){scene.remove(g);players.delete(id);}}$('players').textContent=String(list.length).padStart(2,'0');}
function syncObjects(list){const ids=new Set();for(const o of list){ids.add(o.id);let m=objects.get(o.id);if(!m){m=new THREE.Mesh(new THREE.OctahedronGeometry(.55),new THREE.MeshStandardMaterial({color:0xe7bd76,emissive:0x87521b,emissiveIntensity:1}));scene.add(m);objects.set(o.id,m);}m.position.set(o.x,o.y+Math.sin(clock.elapsedTime*2)*.12,o.z);m.visible=!o.collected;}for(const [id,m] of objects){if(!ids.has(id)){scene.remove(m);objects.delete(id);}}}
function updateState(s){
 const old=phase;state=s;phase=s.phase;
 if(joined){
 $('menu').classList.add('hidden');$('vote').classList.toggle('hidden',phase!=='vote');$('hud').classList.toggle('hidden',phase!=='playing');$('result').classList.toggle('hidden',phase!=='result');
 if(phase==='vote')renderVotes(s);
 if(phase==='playing'){if(old!=='playing'||mapId!==s.map)buildMap(s.map);$('mapName').textContent=(s.maps.find(x=>x.id===s.map)||{}).name||s.map;$('round').textContent=String(s.round).padStart(2,'0');$('objective').textContent=s.objectives.every(x=>x.collected)?'CORRE PARA A SAÍDA':'RECOLHE OS OBJECTOS E EVITA A CRIATURA';syncObjects(s.objectives);}
 if(phase==='result')$('resultMsg').textContent=s.message;
 } else {$('vote').classList.remove('hidden');renderVotes(s);}
 $('timerVote').textContent=String(s.timeLeft).padStart(2,'0');$('timer').textContent=formatTime(s.timeLeft);
 syncPlayers(s.players||[]);
}
function formatTime(n){return Math.floor(n/60).toString().padStart(2,'0')+':'+(n%60).toString().padStart(2,'0');}
function toast(text){$('toast').textContent=text;$('toast').classList.remove('hidden');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.add('hidden'),2400);}
function chatLine(d){const p=document.createElement('p'),b=document.createElement('b');b.textContent=d.name+': ';p.append(b,document.createTextNode(d.text));$('messages').append(p);while($('messages').children.length>24)$('messages').firstChild.remove();$('messages').scrollTop=$('messages').scrollHeight;}
function resize(){camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);}
function frame(){
 const dt=Math.min(clock.getDelta(),.04);
 if(joined&&phase==='playing'&&me.alive){
 let f=(keys.has('KeyW')||keys.has('ArrowUp')?1:0)-(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-stick.y;
 let s=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+stick.x;const len=Math.hypot(f,s);if(len>1){f/=len;s/=len;}
 const sprint=running||keys.has('ShiftLeft')||keys.has('ShiftRight');const fast=sprint&&me.stamina>2&&len>.05;const speed=fast?9:5.8;me.stamina=THREE.MathUtils.clamp(me.stamina+(fast?-28:17)*dt,0,100);$('stamina').style.width=me.stamina+'%';
 me.x=THREE.MathUtils.clamp(me.x+(-Math.sin(me.yaw)*f+Math.cos(me.yaw)*s)*speed*dt,-57,57);
 me.z=THREE.MathUtils.clamp(me.z+(-Math.cos(me.yaw)*f-Math.sin(me.yaw)*s)*speed*dt,-57,57);
 const oldY=me.y;me.vy-=22*dt;me.y+=me.vy*dt;let landed=false;if(me.y<=0){me.y=0;me.vy=0;landed=true;}
 if(me.vy<=0){for(const p of platforms){if(Math.abs(me.x-p.x)<p.sx/2-.15&&Math.abs(me.z-p.z)<p.sz/2-.15&&oldY>=p.top-.12&&me.y<=p.top){me.y=p.top;me.vy=0;landed=true;break;}}}
 me.grounded=landed;if(landed)me.jumps=0;
 camera.position.set(me.x,me.y+1.62,me.z);camera.rotation.set(me.pitch,me.yaw,0,'YXZ');
 if(Date.now()-lastSend>85){lastSend=Date.now();socket.emit('move',{x:me.x,y:me.y,z:me.z,yaw:me.yaw});}
 }
 if(monster&&state?.monster){monster.visible=phase==='playing'&&state.monster.active;monster.position.set(state.monster.x,0,state.monster.z);monster.lookAt(me.x,0,me.z);}
 renderer.render(scene,camera);
}
socket.on('connect',()=>$('connect').classList.add('online'));
socket.on('disconnect',()=>$('connect').classList.remove('online'));
socket.on('joined',d=>{myId=d.id;toast('Ligado ao servidor como '+d.name);});
socket.on('state',updateState);
socket.on('world',d=>{if(d.players)syncPlayers(d.players);if(d.monster&&monster){monster.position.set(d.monster.x,0,d.monster.z);monster.visible=phase==='playing'&&d.monster.active;}if(typeof d.timeLeft==='number')$('timer').textContent=formatTime(d.timeLeft);});
socket.on('notice',d=>toast(typeof d==='string'?d:d.text||''));
socket.on('playerDown',d=>{if(d&&d.id===myId){me.alive=false;$('down').classList.remove('hidden');document.exitPointerLock?.();}else toast((d&&d.name?d.name:'Um operador')+' foi apanhado.');});
socket.on('chat',chatLine);
setup();
