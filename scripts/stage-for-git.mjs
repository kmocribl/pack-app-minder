#!/usr/bin/env node
// Copies build output into the layout Cribl expects for "Install from Git":
//   static/   ← frontend (from dist/)
//   default/  ← config + backend (from config/ and backend-build/)
import { cpSync, rmSync, mkdirSync, existsSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();

function clean(dir) {
  if (existsSync(join(root, dir))) rmSync(join(root, dir), { recursive: true });
}

// static/ ← dist/
clean('static');
cpSync(join(root, 'dist'), join(root, 'static'), { recursive: true });

// default/ ← config yml files + backend build + logo
clean('default');
mkdirSync(join(root, 'default'), { recursive: true });

const configFiles = ['policies.yml', 'proxies.yml', 'schedules.yml'];
for (const f of configFiles) {
  const src = join(root, 'config', f);
  if (existsSync(src)) copyFileSync(src, join(root, 'default', f));
}

// backend.yml needs script paths rewritten from .ts to .js (the build bundles to .js)
const backendYml = join(root, 'config', 'backend.yml');
if (existsSync(backendYml)) {
  const content = readFileSync(backendYml, 'utf-8').replace(/\.ts\b/g, '.js');
  writeFileSync(join(root, 'default', 'backend.yml'), content);
}

if (existsSync(join(root, 'backend-build', 'backend'))) {
  cpSync(join(root, 'backend-build', 'backend'), join(root, 'default', 'backend'), { recursive: true });
}

if (existsSync(join(root, 'logo.png'))) {
  copyFileSync(join(root, 'logo.png'), join(root, 'default', 'logo.png'));
}

console.log('Staged static/ and default/ for Git-based install.');
