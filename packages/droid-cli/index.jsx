#!/usr/bin/env node

import React from 'react';
import { render } from 'ink';
import App from './ui/App.jsx';

// Droid CLI Entry Point
const enterAltScreenCommand = '\x1b[?1049h';
const leaveAltScreenCommand = '\x1b[?1049l';

function cleanup() {
  process.stdout.write(leaveAltScreenCommand);
}

// Check if stdin supports raw mode (real TTY vs piped)
const isInteractive = process.stdin.isTTY;

if (!isInteractive) {
  console.log(`
  ╭─────────────────────────────────────────────╮
  │  🤖 Droid CLI v1.0.0                        │
  │                                             │
  │  Droid CLI requires an interactive terminal. │
  │  Run it directly in your shell:             │
  │                                             │
  │    $ npx droid-cli                          │
  │    $ droid                                  │
  │                                             │
  │  Supported terminals:                       │
  │    • Termux (Android)                       │
  │    • iSH / a-Shell (iOS)                    │
  │    • Any TTY (Linux, macOS, Windows)        │
  ╰─────────────────────────────────────────────╯
  `);
  process.exit(0);
}

// Enter alternate screen for full-screen experience
process.stdout.write(enterAltScreenCommand);

const { waitUntilExit } = render(<App />);

waitUntilExit().then(() => {
  cleanup();
  process.exit(0);
});

// Handle forceful exits
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });
process.on('uncaughtException', (err) => {
  cleanup();
  console.error('Droid CLI crashed:', err.message);
  process.exit(1);
});
