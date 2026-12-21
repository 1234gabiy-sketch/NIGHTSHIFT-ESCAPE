'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const write = (relative, content) => fs.writeFileSync(path.join(root, relative), content);
function replaceOnce(source, before, after, label) {
  if (source.includes(after)) return source;
  const index = source.indexOf(before);
  if (index < 0 || source.indexOf(before, index + before.length) >= 0) throw new Error('Patch anchor failed: ' + label);
  return source.slice(0, index) + after + source.slice(index + before.length);
}
function patchFunction(source, functionStart, functionEnd, before, after, label) {
  const start = source.indexOf(functionStart);
  const end = source.indexOf(functionEnd, start + functionStart.length);
  if (start < 0 || end < 0) throw new Error('Function boundary failed: ' + label);
  return source.slice(0, start) + replaceOnce(source.slice(start, end), before, after, label) + source.slice(end);
}

let server = read('server.js');
server = patchFunction(server, 'function snapshot()', 'function broadcastState()',
  'players: [...players.values()].map(({ id, name, x, y, z, yaw, alive, role, color }) => ({ id, name, x, y, z, yaw, alive, role, color }))',
  'players: [...players.values()].map(({ id, name, x, y, z, yaw, alive, role, color, ready }) => ({ id, name, x, y, z, yaw, alive, role, color, ready: Boolean(ready) }))',
  'readiness in state snapshots');
server = patchFunction(server, 'function enterLobby(', 'function startVote()',
  "player.alive = true; player.role = 'survivor'; player.objectives = 0;",
  "player.alive = true; player.role = 'survivor'; player.objectives = 0; player.ready = false;",
  'reset readiness');
server = patchFunction(server, 'function startVote()', 'function startRound(',
  'if (players.size < minPlayers) return enterLobby();',
  "if (game.phase !== 'lobby' || players.size < minPlayers || [...players.values()].some(player => !player.ready)) return;",
  'require all players ready');
server = replaceOnce(server,
  "game.message = 'Vota no mapa e no modo. Dois operadores no mínimo.';",
  "game.message = 'Toda a equipa está pronta. Vota no mapa e no modo.';",
  'update vote message');
server = replaceOnce(server, 'function startVote() {',
  "function maybeStartVote() {\n    if (game.phase !== 'lobby' || players.size < minPlayers) return false;\n    const roster = [...players.values()];\n    if (roster.length < minPlayers || roster.some(player => !player.ready)) return false;\n    startVote();\n    return true;\n  }\n\n  function startVote() {",
  'add start-vote readiness gate');
server = replaceOnce(server, '      createPlayer(socket, username);',
  "      if (game.phase !== 'lobby') return socket.emit('joinRejected', { message: 'A ronda já começou. Aguarda pelo próximo lobby.' });\n      createPlayer(socket, username);\n      const joinedPlayer = players.get(socket.id);\n      if (joinedPlayer) joinedPlayer.ready = false;\n      broadcastState();",
  'close joining after lobby');
server = replaceOnce(server, "    socket.on('vote', payload => {",
  "    socket.on('ready', payload => {\n      const player = players.get(socket.id);\n      if (!player) return socket.emit('readyRejected', { message: 'Entra no servidor antes de marcar pronto.' });\n      if (game.phase !== 'lobby') return socket.emit('readyRejected', { message: 'O lobby já fechou. Aguarda pela próxima ronda.' });\n      const ready = typeof payload === 'boolean' ? payload : payload && payload.ready;\n      if (typeof ready !== 'boolean') return socket.emit('readyRejected', { message: 'Estado de pronto inválido.' });\n      player.ready = ready;\n      socket.emit('readySaved', { ready });\n      broadcastState();\n      maybeStartVote();\n    });\n\n    socket.on('vote', payload => {",
  'ready event handler');
const disconnectStart = server.indexOf("socket.on('disconnect'");
const disconnectEnd = server.indexOf("\\n    });", disconnectStart);
if (disconnectStart < 0 || disconnectEnd < 0) throw new Error('Could not locate disconnect handler');
const disconnectBlock = server.slice(disconnectStart, disconnectEnd);
server = server.slice(0, disconnectStart) + replaceOnce(
  disconnectBlock,
  '      else broadcastState();',
  "      else { broadcastState(); if (game.phase === 'lobby') maybeStartVote(); }",
  'recheck readiness after disconnect'
) + server.slice(disconnectEnd);
write('server.js', server);

let client = read('public/client.js');
const lobbyFunction = client.indexOf('function updateLobbyUI(data) {');
const totalStart = client.indexOf('  const total = data.players?.length || 0;', lobbyFunction);
const functionEnd = client.indexOf('\n}', totalStart);
if (lobbyFunction < 0 || totalStart < 0 || functionEnd < 0) throw new Error('Could not locate lobby count UI.');
const lobbyCopy = [
  '  const total = data.players?.length || 0;',
  '  const minimum = data.minPlayers || 2;',
  '  const readyCount = (data.players || []).filter(player => player.ready).length;',
  "  $('lobby-count').textContent = String(total).padStart(2, '0') + '/' + String(minimum).padStart(2, '0');",
  "  $('lobby-copy').textContent = total < minimum",
  "    ? 'Faltam ' + (minimum - total) + ' operadores para formar a equipa.'",
  "    : readyCount < total",
  "      ? 'A aguardar ' + (total - readyCount) + ' operadores por marcar PRONTO.'",
  "      : 'Toda a equipa está pronta. A votação vai abrir.';"
].join('\n');
client = client.slice(0, totalStart) + lobbyCopy + client.slice(functionEnd);
client = replaceOnce(client,
  "    const name = document.createElement('strong'); name.textContent = player.name;\n    card.append(led, name); list.append(card);",
  "    const name = document.createElement('strong'); name.textContent = player.name;\n    const readyLabel = document.createElement('small');\n    readyLabel.className = 'lobby-player-ready';\n    readyLabel.textContent = player.ready ? 'PRONTO' : 'A PREPARAR';\n    readyLabel.classList.toggle('is-ready', Boolean(player.ready));\n    card.append(led, name, readyLabel); list.append(card);",
  'ready status on player cards');
client = replaceOnce(client,
  "  myVotes[kind] = choice;\n  if (stateData) updateVoteUI(stateData);\n  socket.emit('vote', { kind, choice });",
  "  socket.emit('vote', { kind, choice });",
  'avoid optimistic vote state');
const readyHandlers = [
  'function updateReadyPanel(data = stateData) {',
  '  if (!data) return;',
  '  const roster = data.players || [];',
  '  const readyCount = roster.filter(player => player.ready).length;',
  '  const mine = roster.find(player => player.id === playerId);',
  "  const count = $('lobby-ready-count');",
  "  const hint = $('lobby-ready-hint');",
  "  const button = $('lobby-ready');",
  "  if (count) count.textContent = readyCount + '/' + roster.length + ' PRONTOS';",
  '  if (hint) {',
  '    const waiting = Math.max(0, roster.length - readyCount);',
  '    hint.textContent = roster.length < (data.minPlayers || 2)',
  "      ? 'São necessários pelo menos ' + (data.minPlayers || 2) + ' jogadores.'",
  "      : waiting ? 'Faltam ' + waiting + ' operadores para confirmar.' : 'Todos confirmaram. A votação está a abrir.';",
  '  }',
  '  if (button) {',
  "    button.disabled = !mine || data.phase !== 'lobby';",
  "    button.textContent = mine && mine.ready ? 'PRONTO ✓ · RETIRAR' : 'ESTOU PRONTO';",
  "    button.classList.toggle('is-ready', Boolean(mine && mine.ready));",
  '  }',
  '}',
  "socket.on('state', data => { if (data.phase === 'lobby') updateLobbyUI(data); updateReadyPanel(data); });",
  "socket.on('joined', () => { if (stateData) { updateLobbyUI(stateData); updateReadyPanel(stateData); } });",
  "$('lobby-ready')?.addEventListener('click', () => {",
  "  const mine = stateData?.players?.find(player => player.id === playerId);",
  "  if (!mine || phase !== 'lobby' || !socket.connected) return;",
  "  socket.emit('ready', { ready: !mine.ready });",
  '});',
  "socket.on('readySaved', data => showNotice(data.ready ? 'Ficaste pronto. A aguardar a equipa.' : 'Retiraste o teu estado de pronto.'));",
  "socket.on('readyRejected', data => showNotice(data?.message || 'Não foi possível marcar pronto.'));"
].join('\n');
client = replaceOnce(client, "  socket.on('state', onState);",
  "  socket.on('state', onState);\n" + readyHandlers,
  'wire ready UI');
const landscapeClient = [
  'function installMobileLandscapePrompt() {',
  "  const coarse = window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches;",
  '  if (!coarse) return;',
  "  let prompt = document.getElementById('mobile-landscape-prompt');",
  '  if (!prompt) {',
  "    prompt = document.createElement('section');",
  "    prompt.id = 'mobile-landscape-prompt';",
  "    prompt.innerHTML = '<div class=\"landscape-panel\"><span class=\"landscape-mark\">NS//E</span><h2>VIRA O TELEMÓVEL</h2><p>O NIGHTSHIFT foi desenhado para jogar em ecrã inteiro na horizontal.</p><button id=\"mobile-landscape-start\" type=\"button\">ATIVAR ECRÃ INTEIRO ↗</button><small id=\"mobile-landscape-help\">Toca para tentar ecrã inteiro e orientação horizontal.</small></div>';",
  '    document.body.append(prompt);',
  '  }',
  "  const button = document.getElementById('mobile-landscape-start');",
  "  const help = document.getElementById('mobile-landscape-help');",
  "  const update = () => prompt.classList.toggle('visible', window.innerHeight > window.innerWidth);",
  '  if (button && !button.dataset.bound) {',
  "    button.dataset.bound = '1';",
  "    button.addEventListener('click', async () => {",
  '      let fullScreen = false;',
  '      let locked = false;',
  '      try {',
  '        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {',
  "          await document.documentElement.requestFullscreen({ navigationUI: 'hide' });",
  '          fullScreen = true;',
  '        } else fullScreen = Boolean(document.fullscreenElement);',
  '      } catch (_) {}',
  '      try {',
  "        if (screen.orientation && typeof screen.orientation.lock === 'function') {",
  "          await screen.orientation.lock('landscape');",
  '          locked = true;',
  '        }',
  '      } catch (_) {}',
  '      if (help) help.textContent = fullScreen && locked',
  "        ? 'Ecrã inteiro e horizontal ativados.'",
  "        : 'Este navegador não permite bloquear tudo automaticamente. Roda o telemóvel para horizontal.';",
  '      window.setTimeout(update, 350);',
  '    });',
  '  }',
  "  window.addEventListener('resize', update, { passive: true });",
  "  window.addEventListener('orientationchange', () => window.setTimeout(update, 250), { passive: true });",
  '  update();',
  '}',
  'installMobileLandscapePrompt();'
].join('\n');
client += '\n' + landscapeClient;
write('public/client.js', client);


const htmlProbe = read('public/index.html');
const lobbyPos = htmlProbe.indexOf('lobby-players');
console.log('HTML_LOBBY_SNIP\\n' + htmlProbe.slice(Math.max(0, lobbyPos - 600), Math.min(htmlProbe.length, lobbyPos + 1100)));

let html = read('public/index.html');
html = replaceOnce(html,
  '      <div id="lobby-players" class="lobby-players"></div>',
  '      <div id="lobby-players" class="lobby-players"></div>\n      <div class="lobby-ready-panel"><div class="lobby-ready-copy"><strong id="lobby-ready-count">0/0 PRONTOS</strong><small id="lobby-ready-hint">Todos os operadores têm de marcar PRONTO.</small></div><button id="lobby-ready" class="ready-button" type="button" disabled>ESTOU PRONTO</button></div>',
  'insert ready control');
write('public/index.html', html);

const cssAdditions = [
  '',
  '/* Shared lobby readiness */',
  '.lobby-ready-panel{display:flex;align-items:center;justify-content:space-between;gap:14px;width:min(760px,100%);margin:18px auto 10px;padding:14px 16px;border:1px solid rgba(131,193,205,.27);background:rgba(7,15,20,.78)}',
  '.lobby-ready-copy{display:flex;flex-direction:column;gap:5px;min-width:0}',
  "#lobby-ready-count{font:800 20px 'Barlow Condensed',sans-serif;letter-spacing:1px;color:#dfeaec}",
  "#lobby-ready-hint{font:10px 'Share Tech Mono',monospace;color:#91a5aa}",
  ".ready-button{min-height:44px;padding:0 20px;border:1px solid #d46b55;background:#d46b55;color:#fff;font:800 16px 'Barlow Condensed',sans-serif;letter-spacing:1px;white-space:nowrap}",
  '.ready-button:disabled{opacity:.45}',
  '.ready-button.is-ready{background:#183c32;border-color:#76c49b;color:#b9f1d2}',
  ".lobby-player-ready{margin-left:auto;color:#d58d79;font:10px 'Share Tech Mono',monospace;letter-spacing:1px}",
  '.lobby-player-ready.is-ready{color:#80d2a3}',
  '',
  '#mobile-landscape-prompt{display:none;position:fixed;inset:0;z-index:10000;align-items:center;justify-content:center;padding:22px;background:#05080df5;color:#edf3f4;text-align:center}',
  '#mobile-landscape-prompt.visible{display:flex}',
  '.landscape-panel{width:min(440px,100%);display:flex;flex-direction:column;align-items:center;gap:12px}',
  ".landscape-mark{font:900 24px 'Barlow Condensed',sans-serif;letter-spacing:3px;color:#d46b55}",
  ".landscape-panel h2{margin:0;font:900 clamp(34px,8vw,54px)/.95 'Barlow Condensed',sans-serif}",
  ".landscape-panel p{max-width:330px;margin:0;color:#aab8bc;font:12px 'Share Tech Mono',monospace;line-height:1.6}",
  "#mobile-landscape-start{margin-top:8px;min-height:48px;padding:0 22px;background:#d46b55;border:0;color:white;font:800 17px 'Barlow Condensed',sans-serif;letter-spacing:1px}",
  "#mobile-landscape-help{max-width:320px;color:#83959c;font:10px 'Share Tech Mono',monospace;line-height:1.5}",
  '@media (hover:none) and (pointer:coarse) and (orientation:landscape){',
  '  html,body{width:100%;height:100%;height:100dvh;max-height:100dvh;overflow:hidden}',
  '  #game{height:100dvh}',
  '  .screen{inset:0;max-height:100dvh;overflow-x:hidden;overflow-y:auto;padding:clamp(8px,2.1vh,18px) clamp(14px,3vw,30px);overscroll-behavior:contain}',
  '  .brand{font-size:clamp(16px,3vh,22px)}',
  '  .overlay-header{max-width:100%;margin:0 auto clamp(6px,1.8vh,14px);gap:10px}',
  '  .overlay-header h2{font-size:clamp(26px,5.6vh,46px);line-height:.95}',
  '  .overlay-header .eyebrow{font-size:clamp(8px,1.5vh,10px)}',
  '  .countdown strong{font-size:clamp(25px,5vh,38px)}',
  '  .vote-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(10px,2vw,24px);width:100%;max-width:1100px;margin:0 auto}',
  '  .vote-column{min-width:0}',
  '  .vote-column h3{margin:4px 0 7px;font-size:clamp(8px,1.5vh,10px)}',
  '  .vote-option{min-height:0;padding:clamp(6px,1.5vh,11px) clamp(8px,1.3vw,15px);margin:5px 0}',
  '  .vote-option strong{font-size:clamp(17px,3.2vh,23px)}',
  '  .vote-option small,.vote-option em{font-size:clamp(8px,1.35vh,10px)}',
  '  .vote-bottom{margin-top:8px;font-size:8px}',
  '  .lobby-content{width:min(760px,100%);margin:clamp(4px,2vh,16px) auto}',
  '  .lobby-ready-panel{margin:clamp(7px,1.5vh,13px) auto;padding:clamp(7px,1.5vh,12px) 12px}',
  '  #lobby-ready-count{font-size:clamp(16px,3.2vh,21px)}',
  '  #lobby-ready-hint{font-size:clamp(8px,1.4vh,10px)}',
  '  .ready-button{min-height:clamp(36px,7vh,46px);font-size:clamp(14px,2.8vh,17px)}',
  '  #mobile-controls{position:fixed;inset:0;z-index:20;pointer-events:none}',
  '  #joystick-zone{left:max(8px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));width:clamp(96px,20vh,138px);height:clamp(96px,20vh,138px)}',
  '  #joystick-base{left:10px;bottom:4px;width:clamp(88px,18vh,122px);height:clamp(88px,18vh,122px)}',
  '  #joystick-knob{width:clamp(38px,7.5vh,48px);height:clamp(38px,7.5vh,48px)}',
  '  #look-zone{position:absolute;right:0;top:calc(env(safe-area-inset-top) + 60px);bottom:calc(env(safe-area-inset-bottom) + 82px);width:52%;touch-action:none}',
  '  .mobile-actions{right:max(10px,env(safe-area-inset-right));bottom:max(10px,env(safe-area-inset-bottom));gap:7px;z-index:22}',
  '  .mobile-actions button{width:clamp(43px,8.5vh,57px);height:clamp(43px,8.5vh,57px);font-size:clamp(10px,1.8vh,12px)}',
  '  .mobile-actions #mobile-use{position:fixed!important;right:calc(env(safe-area-inset-right) + 21vw);bottom:calc(env(safe-area-inset-bottom) + 23vh);z-index:24;width:clamp(52px,10vh,66px);height:clamp(52px,10vh,66px);font-size:clamp(14px,2.5vh,19px);border-color:#d46b55;background:rgba(76,31,26,.76)}',
  '  #chat-toggle{display:block!important;position:fixed!important;right:calc(env(safe-area-inset-right) + 10px)!important;top:calc(env(safe-area-inset-top) + 9px)!important;bottom:auto!important;z-index:31;padding:7px 11px}',
  '  #chat-box{position:fixed!important;right:calc(env(safe-area-inset-right) + 10px)!important;top:calc(env(safe-area-inset-top) + 43px)!important;bottom:auto!important;width:min(225px,34vw);max-height:35dvh;overflow-y:auto;z-index:30}',
  '  #chat-messages{height:min(78px,17dvh);padding:6px}',
  '  #chat-form input{padding:6px;font-size:10px}',
  '  .connection-status{top:calc(env(safe-area-inset-top) + 8px);left:calc(env(safe-area-inset-left) + 10px);right:auto;font-size:8px}',
  '  .control-help{display:none}',
  '}',
  '@media (hover:none) and (pointer:coarse) and (orientation:portrait){#mobile-landscape-prompt.visible{display:flex}}'
].join('\n');
write('public/style.css', read('public/style.css') + cssAdditions);

// Update integration test: the third connected human must also be ready.
let testSource = read('test/game.test.js');
const oldTest = "test('second authenticated human opens voting and map/mode votes are recorded', async () => {";
const startAt = testSource.indexOf(oldTest);
if (startAt < 0) {
  if (!testSource.includes("test('all lobby humans must be ready before voting starts")) throw new Error('Could not locate existing voting integration test.');
} else {
  const endAt = testSource.indexOf('\n});', startAt);
  if (endAt < 0) throw new Error('Could not locate the end of the voting integration test.');
  const newTest = [
    "test('all lobby humans must be ready before voting starts, including three-player lobbies', async () => {",
    "  const first = await newClient('Operador_A');",
    "  const second = await newClient('Operador_B');",
    "  const third = await newClient('Operador_C');",
    '',
    "  assert.equal(instance.players.size, 3);",
    "  assert.equal(instance.game.phase, 'lobby');",
    '',
    "  const firstReady = waitFor(first, 'readySaved');",
    "  first.emit('ready', { ready: true });",
    "  await firstReady;",
    "  assert.equal(instance.game.phase, 'lobby');",
    '',
    "  const secondReady = waitFor(second, 'readySaved');",
    "  second.emit('ready', { ready: true });",
    "  await secondReady;",
    "  assert.equal(instance.game.phase, 'lobby');",
    '',
    "  const thirdReady = waitFor(third, 'readySaved');",
    "  third.emit('ready', { ready: true });",
    "  await thirdReady;",
    "  assert.equal(instance.game.phase, 'vote');",
    "  assert.equal([...instance.players.values()].filter(player => player.ready).length, 3);",
    '',
    "  const firstVote = waitFor(first, 'voteSaved');",
    "  first.emit('vote', { kind: 'map', choice: 'metro' });",
    "  assert.equal((await firstVote).choice, 'metro');",
    '',
    "  const thirdVote = waitFor(third, 'voteSaved');",
    "  third.emit('vote', { kind: 'mode', choice: 'tag' });",
    "  assert.equal((await thirdVote).choice, 'tag');",
    "  assert.equal(instance.game.votes.map[first.id], 'metro');",
    "  assert.equal(instance.game.votes.mode[third.id], 'tag');",
    '});'
  ].join('\n');
  testSource = testSource.slice(0, startAt) + newTest + testSource.slice(endAt + 4);
}
write('test/game.test.js', testSource);

console.log('NIGHTSHIFT mobile landscape + all-ready voting patch applied.');
