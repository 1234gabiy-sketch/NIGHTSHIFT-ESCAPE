'use strict';
const fs = require('node:fs');
const path = require('node:path');

const clientPath = path.join(__dirname, 'public', 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');

const oldBlock = String.raw\`document.addEventListener('keydown', event => {
    if (event.code === 'Enter' && document.activeElement === $('chat-input')) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();\`;
const newBlock = String.raw\`document.addEventListener('keydown', event => {
    const target = event.target;
    const editingText = target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement || target?.isContentEditable;
    if (editingText) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();\`;

if (source.includes(newBlock)) {
  console.log('Client hotfix already applied.');
} else if (source.includes(oldBlock)) {
  fs.writeFileSync(clientPath, source.replace(oldBlock, newBlock));
  console.log('Client hotfix applied: keyboard movement is disabled while typing.');
} else {
  throw new Error('Could not locate the keyboard handler; refusing to alter the client.');
}
