/**
 * Builds Nook and packages dist/ into release/nook-<version>.zip for the
 * Chrome Web Store. The archive has manifest.json at its root (not inside a
 * subfolder), which is required by the Web Store upload form.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(resolve(root, 'public/manifest.json'), 'utf8'));

if (pkg.version !== manifest.version) {
  console.error(`Version mismatch: package.json is ${pkg.version} but public/manifest.json is ${manifest.version}.`);
  process.exit(1);
}

console.log(`Building Nook v${pkg.version}…`);
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });

const dist = resolve(root, 'dist');
const required = [
  'manifest.json',
  'background.js',
  'newtab.html',
  'blocked.html',
  'offscreen.html',
  'icons/icon128.png',
  'assets/sqlite3.wasm',
  'assets/sqlite3-opfs-async-proxy.js',
];
const missing = required.filter((file) => !existsSync(resolve(dist, file)));
if (missing.length) {
  console.error(`Build is missing required files: ${missing.join(', ')}`);
  process.exit(1);
}

const builtManifest = JSON.parse(readFileSync(resolve(dist, 'manifest.json'), 'utf8'));
if (builtManifest.version !== pkg.version) {
  console.error(`Built manifest version ${builtManifest.version} does not match ${pkg.version}.`);
  process.exit(1);
}

const releaseDir = resolve(root, 'release');
mkdirSync(releaseDir, { recursive: true });
const zipPath = resolve(releaseDir, `nook-${pkg.version}.zip`);
if (existsSync(zipPath)) rmSync(zipPath);

console.log('Creating Chrome Web Store archive…');
execFileSync('zip', ['-r', '-q', zipPath, '.', '-x', '*.DS_Store', '-x', '__MACOSX/*'], {
  cwd: dist,
  stdio: 'inherit',
});

const bytes = statSync(zipPath).size;
const sha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
console.log('');
console.log(`Release ready: release/nook-${pkg.version}.zip`);
console.log(`Size: ${(bytes / 1024 / 1024).toFixed(2)} MB`);
console.log(`SHA-256: ${sha256}`);
console.log('Upload this ZIP at https://chrome.google.com/webstore/devconsole');
