'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = __dirname;
const parts = Array.from({ length: 6 }, (_, index) =>
  `nightshift-source-${String(index + 1).padStart(2, '0')}.b64`
);
const encoded = parts.map(name =>
  fs.readFileSync(path.join(root, name), 'utf8').replace(/\\s+/g, '')
).join('');
const archive = zlib.gunzipSync(Buffer.from(encoded, 'base64'));
let offset = 0;
let written = 0;
let pendingPath = '';

while (offset + 512 <= archive.length) {
  const header = archive.subarray(offset, offset + 512);
  if (header.every(byte => byte === 0)) break;

  const name = header.subarray(0, 100).toString('utf8').replace(/\\0.*$/s, '');
  const prefix = header.subarray(345, 500).toString('utf8').replace(/\\0.*$/s, '');
  const relative = pendingPath || (prefix ? `${prefix}/${name}` : name);
  pendingPath = '';

  const sizeText = header.subarray(124, 136).toString('ascii').replace(/\\0.*$/s, '').trim();
  const size = Number.parseInt(sizeText || '0', 8);
  const type = header[156];
  if (!Number.isSafeInteger(size) || size < 0) {
    throw new Error(`Invalid archive entry size: ${relative}`);
  }

  const dataStart = offset + 512;
  const entryData = archive.subarray(dataStart, dataStart + size);

  if (type === 120 || type === 103) {
    const pax = entryData.toString('utf8');
    const pathMatch = pax.match(/(?:^|\\n)path=([^\\n]+)/);
    if (pathMatch) pendingPath = pathMatch[1];
  } else if (type !== 53 && type !== 50 && name) {
    const target = path.resolve(root, relative);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new Error(`Unsafe archive path: ${relative}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entryData);
    written += 1;
  }

  offset = dataStart + Math.ceil(size / 512) * 512;
}

if (!written) throw new Error('No source files were found in the archive.');
console.log(`NIGHTSHIFT source extracted (${written} files).`);
