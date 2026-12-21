'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e5, pingInterval: 25000, pingTimeout: 20000 });
const PORT = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (req, res) => res.status(200).json({ ok: true, game: 'NIGHTSHIFT: ESCAPE' }));
app.get('/api/status', (req, res) => res.json({ phase: game.phase, players: players.size, round: game.round }));

const MAPS = [
  { id: 'asylum', name: 'SANATÓRIO 09', detail: 'Corredores clínicos e salas interditas' },
  { id: 'metro', name: 'METRO ABANDONADO', detail: 'Túneis mortos e carruagens vazias' },
  { id: 'carnival', name: 'CARNAVAL VAZIO', detail: 'Diversões enferrujadas e luzes partidas' }
];
const MODES = [
  { id: 'hunt', name: 'A CAÇADA', detail: 'Recolhe 3 fusíveis e encontra a saída.' },
  { id: 'blackout', name: 'APAGÃO', detail: 'Encontra o cartão de acesso no escuro.' },
  { id: 'echo', name: 'ECO', detail: 'O som atrai a criatura. Recolhe 3 fragmentos.' }
];
const players = new Map();
const game = {
  phase: 'vote', map: 'asylum', mode: 'hunt', round: 0,
  endAt: Date.now() + 20000, votes: { map: {}, mode: {} },
  objectives: [], exit: { x: 0, y: 0, z: -37 },
  monster: { x: 0, y: 0, z: -24, active: false, target: null },
  message: 'Vota no mapa e no modo. A criatura está à escuta.'
};
let lastAttack = 0;
let soundTarget = null;
let soundUntil = 0;
let lastBroadcast = 0;

const clean = (v, max) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const dist = (a, b) => Math.hypot((a.x || 0) - (b.x || 0), (a.z || 0) - (b.z || 0));
const validChoice = (list, id) => list.some(x => x.id === id);
const count = (kind, id) => Object.values(game.votes[kind]).filter(x => x === id).length;

function choose(kind, list) {
  const max = Math.max(0, ...list.map(x => count(kind, x.id)));
  const tied = list.filter(x => count(kind, x.id) === max);
  return tied[Math.floor(Math.random() * tied.length)].id;
}
function stateView() {
  return {
    phase: game.phase, map: game.map, mode: game.mode, round: game.round,
    timeLeft: Math.max(0, Math.ceil((game.endAt - Date.now()) / 1000)),
    maps: MAPS, modes: MODES,
    votes: {
      map: Object.fromEntries(MAPS.map(x => [x.id, count('map', x.id)])),
      mode: Object.fromEntries(MODES.map(x => [x.id, count('mode', x.id)]))
    },
    objectives: game.objectives, exit: game.exit, monster: game.monster,
    message: game.message,
    players: [...players.values()].map(({ id, name, x, y, z, yaw, alive, color }) => ({ id, name, x, y, z, yaw, alive, color }))
  };
}
function broadcast() { io.emit('state', stateView()); }
function resetVote() {
  game.phase = 'vote';
  game.endAt = Date.now() + 22000;
  game.votes = { map: {}, mode: {} };
  game.objectives = [];
  game.monster = { x: 0, y: 0, z: -24, active: false, target: null };
  game.message = 'Intervalo de segurança. Escolhe o próximo turno.';
  for (const p of players.values()) { p.alive = true; p.x = 0; p.y = 0; p.z = 15; p.objectives = 0; }
  broadcast();
}
function startRound() {
  game.map = choose('map', MAPS);
  game.mode = choose('mode', MODES);
  game.phase = 'playing';
  game.round += 1;
  game.endAt = Date.now() + 210000;
  game.exit = { x: 0, y: 0, z: -37 };
  game.monster = { x: 0, y: 0, z: -26, active: true, target: null };
  const points = [{ x: -18, y: 1, z: -8 }, { x: 17, y: 1, z: -3 }, { x: -10, y: 1, z: 24 }];
  game.objectives = points.slice(0, game.mode === 'blackout' ? 1 : 3).map((p, i) => ({
    id: 'obj-' + game.round + '-' + i, kind: game.mode === 'blackout' ? 'keycard' : game.mode === 'echo' ? 'shard' : 'fuse',
    x: p.x, y: p.y, z: p.z, collected: false
  }));
  game.message = MAPS.find(x => x.id === game.map).name + ' / ' + MODES.find(x => x.id === game.mode).name;
  lastAttack = 0; soundTarget = null; soundUntil = 0;
  for (const p of players.values()) { p.x = (Math.random() - 0.5) * 8; p.y = 0; p.z = 16; p.alive = true; p.objectives = 0; }
  broadcast();
  io.emit('notice', 'A ronda começou. Não fiques parado.');
}
function finish(message) {
  if (game.phase !== 'playing') return;
  game.phase = 'result'; game.endAt = Date.now() + 9000;
  game.message = message; game.monster.active = false;
  broadcast(); io.emit('notice', message);
}
function interact(p, objectiveId) {
  if (game.phase !== 'playing' || !p.alive) return;
  const obj = game.objectives.find(x => x.id === objectiveId && !x.collected);
  if (obj && dist(p, obj) < 3.4 && Math.abs(p.y - obj.y) < 4) {
    obj.collected = true; p.objectives += 1;
    io.emit('notice', p.name + ' recolheu um objecto (' + p.objectives + ').');
    broadcast();
  }
  if (game.objectives.every(x => x.collected) && dist(p, game.exit) < 4.5) finish(p.name + ' encontrou a saída!');
}
io.on('connection', socket => {
  socket.emit('state', stateView());
  socket.on('join', payload => {
    if (players.has(socket.id)) return;
    const name = clean(payload && payload.name, 18) || 'Visitante';
    const palette = ['#d86f5b', '#64b4c9', '#b08bd6', '#d2b45f', '#72b58c', '#d58db5'];
    players.set(socket.id, { id: socket.id, name, x: (Math.random() - .5) * 6, y: 0, z: 14, yaw: 0, alive: true, color: palette[players.size % palette.length], lastMove: Date.now(), lastChat: 0, objectives: 0 });
    socket.emit('joined', { id: socket.id, name });
    io.emit('notice', name + ' entrou no servidor.');
    broadcast();
  });
  socket.on('vote', data => {
    if (game.phase !== 'vote' || !data || !players.has(socket.id)) return;
    if (data.kind === 'map' && validChoice(MAPS, data.choice)) game.votes.map[socket.id] = data.choice;
    if (data.kind === 'mode' && validChoice(MODES, data.choice)) game.votes.mode[socket.id] = data.choice;
    broadcast();
  });
  socket.on('move', data => {
    const p = players.get(socket.id);
    if (!p || !data || ![data.x, data.y, data.z].every(Number.isFinite)) return;
    const now = Date.now();
    const max = clamp((now - p.lastMove) / 1000, .01, .25) * 18 + 1.6;
    const nx = clamp(data.x, -58, 58), ny = clamp(data.y, 0, 15), nz = clamp(data.z, -58, 58);
    const dx = nx - p.x, dy = ny - p.y, dz = nz - p.z, len = Math.hypot(dx, dy, dz);
    if (len > max) { p.x += dx * max / len; p.y += dy * max / len; p.z += dz * max / len; }
    else { p.x = nx; p.y = ny; p.z = nz; }
    if (Number.isFinite(data.yaw)) p.yaw = data.yaw;
    p.lastMove = now;
    if (game.phase === 'playing' && p.alive && game.objectives.every(x => x.collected) && dist(p, game.exit) < 4.5) finish(p.name + ' encontrou a saída!');
  });
  socket.on('interact', id => { const p = players.get(socket.id); if (p) interact(p, typeof id === 'string' ? id : ''); });
  socket.on('noise', () => {
    const p = players.get(socket.id);
    if (!p || game.phase !== 'playing' || Date.now() - (p.lastNoise || 0) < 1000) return;
    p.lastNoise = Date.now(); soundTarget = socket.id; soundUntil = Date.now() + 8000;
    io.emit('notice', 'Fizeste barulho. Algo ouviu-te.');
  });
  socket.on('chat', data => {
    const p = players.get(socket.id);
    if (!p || Date.now() - p.lastChat < 700) return;
    p.lastChat = Date.now();
    const text = clean(data && data.text, 120);
    if (text) io.emit('chat', { name: p.name, text });
  });
  socket.on('disconnect', () => { players.delete(socket.id); delete game.votes.map[socket.id]; delete game.votes.mode[socket.id]; broadcast(); });
});
setInterval(() => {
  const now = Date.now();
  if (game.phase === 'vote' && now >= game.endAt) startRound();
  if (game.phase === 'playing') {
    if (now >= game.endAt) finish('O tempo acabou. A criatura ficou com o edifício.');
    else if (game.monster.active) {
      const alive = [...players.values()].filter(p => p.alive);
      if (alive.length) {
        let target = game.mode === 'echo' && now < soundUntil ? players.get(soundTarget) : null;
        if (!target || !target.alive) target = alive.reduce((a, b) => !a || dist(b, game.monster) < dist(a, game.monster) ? b : a, null);
        const dx = target.x - game.monster.x, dz = target.z - game.monster.z, len = Math.hypot(dx, dz) || 1;
        game.monster.x += dx / len * 4.2 * .1;
        game.monster.z += dz / len * 4.2 * .1;
        if (dist(target, game.monster) < 1.7 && now - lastAttack > 2300) {
          target.alive = false; lastAttack = now;
          io.emit('playerDown', { id: target.id, name: target.name });
          if (!alive.some(p => p.id !== target.id)) finish('Ninguém escapou. A criatura venceu.');
        }
      }
    }
  }
  if (game.phase === 'result' && now >= game.endAt) resetVote();
  if (now - lastBroadcast > 100) {
    lastBroadcast = now;
    io.emit('world', { phase: game.phase, players: [...players.values()].map(({ id, name, x, y, z, yaw, alive, color }) => ({ id, name, x, y, z, yaw, alive, color })), monster: game.monster, timeLeft: Math.max(0, Math.ceil((game.endAt - now) / 1000)) });
  }
}, 100);
server.listen(PORT, '0.0.0.0', () => console.log('NIGHTSHIFT: ESCAPE listening on ' + PORT));
