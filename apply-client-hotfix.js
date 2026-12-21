'use strict';
const fs = require('node:fs');
const path = require('node:path');

const clientPath = path.join(__dirname, 'public', 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');
for (const relative of ['server.js', 'public/index.html', 'public/client.js', 'public/style.css']) {
  const full = path.join(__dirname, relative);
  const value = fs.readFileSync(full, 'utf8');
  for (let offset = 0, index = 0; offset < value.length; offset += 3000, index += 1) {
    console.log('SOURCE_DUMP ' + relative + ' ' + index + '/' + Math.ceil(value.length / 3000) + '\\n' + value.slice(offset, offset + 3000));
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
