'use strict';
const fs = require('node:fs');
const path = require('node:path');

const clientPath = path.join(__dirname, 'public', 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');
const debugTargets = {
  'server.js': ['const game', 'function stateView', 'function enterLobby', 'function startRound', "socket.on('join'", "socket.on('vote'", "socket.on('disconnect'", 'setInterval('],
  'public/client.js': ['function onState', 'function updateVoteUI', 'function renderLobby', 'function updateLobby', "socket.on('voteSaved'", "socket.emit('vote'", "socket.emit('join'", 'function setupMobile'],
  'public/index.html': ['id="lobby-screen"', 'id="vote-screen"', 'id="mobile-controls"'],
};
for (const [relative, anchors] of Object.entries(debugTargets)) {
  const value = fs.readFileSync(path.join(__dirname, relative), 'utf8');
  for (const anchor of anchors) {
    const index = value.indexOf(anchor);
    if (index >= 0) {
      const excerpt = value.slice(Math.max(0, index - 130), Math.min(value.length, index + 130));
      console.log('DBG ' + relative + ' ' + anchor + ' @' + index + ': ' + excerpt);
    }
  }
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
  console.log('Client hotfix already applied.');
} else if (source.includes(oldBlock)) {
  fs.writeFileSync(clientPath, source.replace(oldBlock, newBlock));
  console.log('Client hotfix applied: keyboard movement is disabled while typing.');
} else {
  throw new Error('Could not locate the keyboard handler; refusing to alter the client.');
}
