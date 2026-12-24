import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const svg = resolve(root, 'public/logo.svg');
mkdirSync(resolve(root, 'public/icons'), { recursive: true });
for (const size of [16, 32, 48, 128, 256]) {
  await sharp(svg, { density: 384 }).resize(size, size).png().toFile(resolve(root, `public/icons/icon${size}.png`));
}
// A flat, rounded mask mark for tiny browser UI.
await sharp(svg, { density: 384 }).resize(128, 128).png().toFile(resolve(root, 'public/icons/icon128.png'));
console.log('icons written');
