import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}
function makePng(size, maskable = false) {
  const pixels = Buffer.alloc((size * 4 + 1) * size);
  const scale = size / 512;
  const safe = maskable ? 0.78 : 1;
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1); pixels[row] = 0;
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / scale; const py = (y + 0.5) / scale;
      const pos = row + 1 + x * 4;
      const t = Math.max(0, Math.min(1, py / 512));
      pixels[pos] = Math.round(11 + (106 - 11) * t);
      pixels[pos + 1] = Math.round(15 + (0 - 15) * t);
      pixels[pos + 2] = Math.round(43 + (255 - 43) * t);
      pixels[pos + 3] = 255;

      const cx = (px - 256) / safe + 256; const cy = (py - 256) / safe + 256;
      const outer = ((cx - 234) / 176) ** 2 + ((cy - 256) / 178) ** 2 <= 1 && cx >= 170;
      const stem = cx >= 124 && cx <= 194 && cy >= 78 && cy <= 434;
      const inner = ((cx - 234) / 104) ** 2 + ((cy - 256) / 108) ** 2 < 1 && cx >= 194;
      if ((outer || stem) && !inner) { pixels[pos] = 255; pixels[pos + 1] = 255; pixels[pos + 2] = 255; }
      if (((cx - 385) ** 2 + (cy - 126) ** 2) < 23 ** 2) { pixels[pos] = 0; pixels[pos + 1] = 212; pixels[pos + 2] = 255; }
    }
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

await mkdir('public/icons', { recursive: true });
await Promise.all([
  writeFile('public/icons/dmx-pos-192.png', makePng(192)),
  writeFile('public/icons/dmx-pos-512.png', makePng(512)),
  writeFile('public/icons/dmx-pos-maskable-512.png', makePng(512, true)),
  writeFile('public/apple-touch-icon.png', makePng(180)),
]);
