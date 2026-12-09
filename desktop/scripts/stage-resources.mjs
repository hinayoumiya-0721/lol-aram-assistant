// Prepares the read-only files bundled next to the packaged .exe (resources/):
//   staging/backend   -> compiled backend + production-only node_modules
//   staging/frontend  -> built web UI
// Run after `npm run build` at the project root.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktopDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(desktopDir, '..');
const staging = path.join(desktopDir, 'staging');

function copyDir(from, to, skip = () => false) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    if (skip(entry.name)) continue;
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, dst, skip);
    else fs.copyFileSync(src, dst);
  }
}

function requireFile(p, hint) {
  if (!fs.existsSync(p)) {
    console.error(`Missing ${p}. ${hint}`);
    process.exit(1);
  }
}

requireFile(path.join(root, 'backend', 'dist', 'index.js'), 'Run `npm run build` at the project root first.');
requireFile(path.join(root, 'frontend', 'dist', 'index.html'), 'Run `npm run build` at the project root first.');

fs.rmSync(staging, { recursive: true, force: true });

// Backend: compiled JS (minus tests and source maps) + package manifest, then production deps only.
const backendOut = path.join(staging, 'backend');
copyDir(path.join(root, 'backend', 'dist'), path.join(backendOut, 'dist'), (name) =>
  name === '__tests__' || name.endsWith('.map') || name.endsWith('.d.ts'),
);
for (const f of ['package.json', 'package-lock.json']) {
  fs.copyFileSync(path.join(root, 'backend', f), path.join(backendOut, f));
}
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: backendOut, stdio: 'inherit' });

// Frontend: static build served by the backend.
copyDir(path.join(root, 'frontend', 'dist'), path.join(staging, 'frontend'));

console.log(`Staged resources in ${staging}`);
