'use strict';
const fs = require('node:fs');
const path = require('node:path');

const clientPath = path.join(__dirname, 'public', 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');
const inspection = {
  'server.js': ['function stateView', 'function enterLobby', "socket.on('ready'", "socket.on('vote'", "socket.on('disconnect'", 'setInterval('],
  'public/index.html': ['id="lobby-screen"', 'id="vote-screen"', 'id="mobile-controls"', 'id="chat-box"', 'id="chat-toggle"'],
  'public/client.js': ['function renderVote', 'function renderLobby', 'function updateState', "socket.on('state'", "socket.on('joined'", "socket.on('voteResult'"],
  'public/style.css': ['#mobile-controls', '#joystick-zone', '.mobile-actions', '@media(max-width:720px)', '/* NIGHTSHIFT gameplay']
};
for (const [relative, anchors] of Object.entries(inspection)) {
  const value = fs.readFileSync(path.join(__dirname, relative), 'utf8');
  for (const anchor of anchors) {
    const index = value.indexOf(anchor);
    if (index >= 0) console.log('SOURCE_SNIP ' + relative + ' [' + anchor + ']\\n' + value.slice(Math.max(0, index - 220), Math.min(value.length, index + 900)));
  }
}
const oldBlock = [
  "document.addEventListener('keydown', event => {",
  "    if (event.code === 'Enter' && document.activeElement === $('chat-input')) return;",
  "    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();"
].join('\n');
const newBlock = [
  "document.addEventListener('keydown', event => {",
  "    const target = event.target;",
  "    const editingText = target instanceof HTMLInputElement ||",
  "      target instanceof HTMLTextAreaElement || target?.isContentEditable;",
  "    if (editingText) return;",
  "    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();"
].join('\n');

if (source.includes(newBlock)) {
  console.log('Client hotfix already applied.');
} else if (source.includes(oldBlock)) {
  fs.writeFileSync(clientPath, source.replace(oldBlock, newBlock));
  console.log('Client hotfix applied: keyboard movement is disabled while typing.');
} else {
  throw new Error('Could not locate the keyboard handler; refusing to alter the client.');
}
