/**
 * Puter Auth — Seamless authentication for Droid CLI
 *
 * Uses the official Puter.js v2 Node.js initialization:
 *   - init(token)        → creates an authenticated puter instance
 *   - getAuthToken()     → opens browser for one-click login, returns token
 *
 * Token persistence:
 *   1. PUTER_AUTH_TOKEN env variable (highest priority)
 *   2. ~/.droid/auth.json saved token
 *   3. getAuthToken() browser login (fallback)
 */

import { createRequire } from 'module';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';

const require_ = createRequire(import.meta.url);
const { init, getAuthToken } = require_('@heyputer/puter.js/src/init.cjs');

const DROID_DIR = path.join(os.homedir(), '.droid');
const AUTH_FILE = path.join(DROID_DIR, 'auth.json');

// ─── Token Storage ───────────────────────────────────────────

export function loadToken() {
  // 1. Check env variable first
  if (process.env.PUTER_AUTH_TOKEN) {
    return process.env.PUTER_AUTH_TOKEN;
  }
  // 2. Check saved file
  try {
    if (fs.existsSync(AUTH_FILE)) {
      const data = fs.readJsonSync(AUTH_FILE);
      return data.token || null;
    }
  } catch { /* corrupted file */ }
  return null;
}

export function saveToken(token) {
  fs.ensureDirSync(DROID_DIR);
  fs.writeJsonSync(AUTH_FILE, {
    token,
    savedAt: new Date().toISOString(),
  }, { spaces: 2 });
}

export function clearToken() {
  try { fs.existsSync(AUTH_FILE) && fs.removeSync(AUTH_FILE); } catch {}
}

export function isLoggedIn() {
  return !!loadToken();
}

// ─── Initialize Puter ────────────────────────────────────────

/**
 * Create a Puter instance.
 * - With saved token → instant authenticated session
 * - Without token → triggers browser login automatically (one-time setup)
 */
export function initPuter() {
  const token = loadToken();

  if (token) {
    const puter = init(token);
    return { puter, hasToken: true };
  }

  return { puter: null, hasToken: false };
}

/**
 * Auto-authenticate: opens browser, gets token, saves it.
 * Called once on first launch when no token exists.
 */
export async function autoAuth() {
  try {
    const token = await getAuthToken();
    if (token) {
      saveToken(token);
      const puter = init(token);
      return { puter, hasToken: true };
    }
  } catch {}
  return { puter: null, hasToken: false };
}

// ─── Browser Login Flow ──────────────────────────────────────

/**
 * Opens browser for Puter login and returns the auth token.
 * This is the official getAuthToken() from Puter.js v2.
 * It starts a local HTTP server, opens the browser, and waits for callback.
 */
export async function browserLogin() {
  const token = await getAuthToken();
  if (token) {
    saveToken(token);
  }
  return token;
}

/**
 * Open Puter dashboard in the default browser.
 * Works on Termux (Android), iSH (iOS), macOS, and Windows.
 */
export function openPuterDashboard() {
  const url = 'https://puter.com';
  try {
    const cp = require('child_process');
    if (process.env.PREFIX?.includes('com.termux') || process.env.TERMUX_VERSION) {
      cp.execSync(`am start -a android.intent.action.VIEW -d "${url}"`, { timeout: 5000 });
    } else if (process.platform === 'darwin') {
      cp.execSync(`open "${url}"`, { timeout: 5000 });
    } else if (process.platform === 'win32') {
      cp.execSync(`start "" "${url}"`, { timeout: 5000, shell: true });
    } else {
      cp.execSync(`xdg-open "${url}" 2>/dev/null || true`, { timeout: 5000 });
    }
  } catch {
    // Best effort — user can open manually
  }
}

/**
 * Login with a manually provided token (paste flow).
 * Validates the token by making a test API call.
 */
export async function loginWithToken(token) {
  if (!token || token.trim().length < 10) return false;

  const cleanToken = token.trim();

  try {
    const puter = init(cleanToken);
    const result = await puter.ai.chat('test');

    // Check if we got a real response (not an auth error)
    const text = typeof result === 'string' ? result :
      result?.message?.content || result?.text || '';

    if (text && !text.includes('token_missing') && !text.includes('Missing authentication')) {
      saveToken(cleanToken);
      return true;
    }
  } catch { /* invalid token */ }

  return false;
}
