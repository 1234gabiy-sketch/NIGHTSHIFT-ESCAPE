'use strict';
const fs = require('node:fs');
const path = require('node:path');

const clientPath = path.join(__dirname, 'public', 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');
const serverText = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
const clientText = fs.readFileSync(clientPath, 'utf8');
const htmlText = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const testSource = fs.readFileSync(path.join(__dirname, 'test', 'game.test.js'), 'utf8');
console.log('TEST_SOURCE_BEGIN\\n' + testSource + '\\nTEST_SOURCE_END');
const styleText = fs.readFileSync(path.join(__dirname, 'public', 'style.css'), 'utf8');
for (const selector of ['#mobile-controls', '#chat-box', '#chat-toggle', '.mobile-actions', '#joystick-zone', '#look-zone', '#vote-screen']) {
  const pos = styleText.indexOf(selector);
  if (pos >= 0) console.log('CSS_SELECTOR ' + selector + '\\n' + styleText.slice(pos, pos + 500));
}
const probes = [
  ['server.enterLobby', serverText, 'function enterLobby'],
  ['server.startRound', serverText, 'function startRound'],
  ['server.voteHandler', serverText, "socket.on('vote'"],
  ['server.disconnect', serverText, "socket.on('disconnect'"],
  ['server.tick', serverText, 'const tick'],
  ['client.onState', clientText, 'function onState'],
  ['client.voteUI', clientText, 'function updateVoteUI'],
  ['client.lobbyUI', clientText, 'function updateLobbyUI'],
  ['client.voteHandler', clientText, "socket.on('voteSaved'"],
  ['client.mobileSetup', clientText, "getElementById('mobile-use')"],
  ['html.lobby', htmlText, 'id="lobby-screen"'],
  ['html.mobile', htmlText, 'id="mobile-controls"']
];
for (const [label, body, anchor] of probes) {
  const pos = body.indexOf(anchor);
  if (pos >= 0) console.log('INSPECT ' + label + ' @' + pos + ' ' + body.slice(Math.max(0, pos - 100), Math.min(body.length, pos + 1100)));
}

const oldBlock = [
  "document.addEventListener('keydown', event => {",
  "    if (event.code === 'Enter' && document.activeElement === $('chat-input')) return;",
  "    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();"
].join('\\n');
const newBlock = [
  "document.addEventListener('keydown', event => {",
  "    const target = event.target;",
  "    const editingText = target instanceof HTMLInputElement ||",
  "      target instanceof HTMLTextAreaElement || target?.isContentEditable;",
  "    if (editingText) return;",
  "    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();"
].join('\\n');

if (source.includes(newBlock)) {
  console.log('Keyboard input fix already applied.');
} else if (source.includes(oldBlock)) {
  fs.writeFileSync(clientPath, source.replace(oldBlock, newBlock));
  console.log('Keyboard input fix applied.');
} else {
  console.log('Keyboard input fix skipped: handler differs from expected version.');
}
