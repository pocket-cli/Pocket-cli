#!/usr/bin/env node
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsxFile = path.join(__dirname, 'index.jsx');

// Use local tsx to run the jsx file
const result = spawnSync('npx', ['tsx', jsxFile, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
  shell: true
});

process.exit(result.status || 0);
