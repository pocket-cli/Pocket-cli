/**
 * Android Tools — Deep OS integration for Termux.
 *
 * Activity Manager (am):  Launch apps, open URLs, search YouTube, etc.
 * Termux-API:             Clipboard, notifications, TTS, speech-to-text.
 * ADB Computer Use:       Screenshot, tap, type, swipe via wireless ADB.
 *
 * All tools are opt-in: user must approve each action before execution.
 */

import { execSync, exec } from 'child_process';

// ─── Helpers ────────────────────────────────────────────────
function isTermux() {
  return process.env.PREFIX?.includes('com.termux') || process.env.TERMUX_VERSION;
}

function shell(cmd, timeout = 10000) {
  try {
    return execSync(cmd, { encoding: 'utf-8', timeout }).trim();
  } catch (e) {
    return `Error: ${e.message}`;
  }
}

// ─── Activity Manager Tools ─────────────────────────────────
export const androidTools = [
  {
    name: 'open_app',
    description: 'Open an Android app by package name or launch an intent. Examples: open YouTube, open browser with URL, search Google.',
    parameters: {
      action: { type: 'string', description: 'Intent action, e.g. android.intent.action.VIEW' },
      data: { type: 'string', description: 'Intent data URI, e.g. https://google.com or vnd.youtube://results?search_query=AI' },
      package_name: { type: 'string', description: 'Optional: specific package, e.g. com.google.android.youtube' },
    },
    async execute({ action = 'android.intent.action.VIEW', data, package_name }) {
      if (!isTermux()) return 'Error: This tool only works in Termux on Android.';
      let cmd = `am start -a ${action}`;
      if (data) cmd += ` -d "${data}"`;
      if (package_name) cmd += ` -n ${package_name}`;
      return shell(cmd);
    },
  },

  {
    name: 'open_url',
    description: 'Open a URL in the default browser.',
    parameters: { url: { type: 'string', description: 'The URL to open' } },
    async execute({ url }) {
      if (!isTermux()) return 'Error: This tool only works in Termux on Android.';
      return shell(`am start -a android.intent.action.VIEW -d "${url}"`);
    },
  },

  {
    name: 'search_youtube',
    description: 'Search YouTube for a query by opening the YouTube app.',
    parameters: { query: { type: 'string', description: 'Search query' } },
    async execute({ query }) {
      if (!isTermux()) return 'Error: This tool only works in Termux on Android.';
      const encoded = encodeURIComponent(query);
      return shell(`am start -a android.intent.action.VIEW -d "vnd.youtube://results?search_query=${encoded}"`);
    },
  },

  // ─── Termux-API Tools ──────────────────────────────────────
  {
    name: 'clipboard_get',
    description: 'Read the current Android clipboard contents.',
    parameters: {},
    async execute() {
      if (!isTermux()) return 'Error: Requires Termux + termux-api.';
      return shell('termux-clipboard-get');
    },
  },

  {
    name: 'clipboard_set',
    description: 'Set the Android clipboard to the given text.',
    parameters: { text: { type: 'string', description: 'Text to copy to clipboard' } },
    async execute({ text }) {
      if (!isTermux()) return 'Error: Requires Termux + termux-api.';
      return shell(`termux-clipboard-set "${text.replace(/"/g, '\\"')}"`);
    },
  },

  {
    name: 'send_notification',
    description: 'Send an Android push notification.',
    parameters: {
      title: { type: 'string', description: 'Notification title' },
      content: { type: 'string', description: 'Notification body' },
    },
    async execute({ title, content }) {
      if (!isTermux()) return 'Error: Requires Termux + termux-api.';
      return shell(`termux-notification --title "${title}" --content "${content}"`);
    },
  },

  {
    name: 'speak',
    description: 'Speak text aloud using Android TTS.',
    parameters: { text: { type: 'string', description: 'Text to speak' } },
    async execute({ text }) {
      if (!isTermux()) return 'Error: Requires Termux + termux-api.';
      return shell(`termux-tts-speak "${text.replace(/"/g, '\\"')}"`);
    },
  },

  {
    name: 'listen',
    description: 'Listen for speech and return transcribed text (voice input).',
    parameters: {},
    async execute() {
      if (!isTermux()) return 'Error: Requires Termux + termux-api.';
      return shell('termux-speech-to-text', 15000);
    },
  },

  // ─── ADB Computer Use Tools ────────────────────────────────
  {
    name: 'take_screenshot',
    description: 'Take a screenshot of the Android screen. Returns the file path of the saved image.',
    parameters: {},
    async execute() {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      const outPath = '/data/data/com.termux/files/home/droid-screenshot.png';
      shell(`adb shell screencap -p > ${outPath}`);
      return `Screenshot saved to ${outPath}`;
    },
  },

  {
    name: 'tap_screen',
    description: 'Tap at a specific X, Y coordinate on the Android screen.',
    parameters: {
      x: { type: 'number', description: 'X coordinate' },
      y: { type: 'number', description: 'Y coordinate' },
    },
    async execute({ x, y }) {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      return shell(`adb shell input tap ${x} ${y}`);
    },
  },

  {
    name: 'type_on_screen',
    description: 'Type text into the currently focused input field on the Android screen.',
    parameters: { text: { type: 'string', description: 'Text to type' } },
    async execute({ text }) {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      const escaped = text.replace(/ /g, '%s').replace(/"/g, '\\"');
      return shell(`adb shell input text "${escaped}"`);
    },
  },

  {
    name: 'swipe_screen',
    description: 'Swipe on the Android screen from (x1,y1) to (x2,y2).',
    parameters: {
      x1: { type: 'number' }, y1: { type: 'number' },
      x2: { type: 'number' }, y2: { type: 'number' },
      duration: { type: 'number', description: 'Duration in ms (default 300)' },
    },
    async execute({ x1, y1, x2, y2, duration = 300 }) {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      return shell(`adb shell input swipe ${x1} ${y1} ${x2} ${y2} ${duration}`);
    },
  },

  {
    name: 'press_key',
    description: 'Press an Android key. Common codes: 3=Home, 4=Back, 24=VolumeUp, 25=VolumeDown, 66=Enter, 82=Menu.',
    parameters: { keycode: { type: 'number', description: 'Android keycode number' } },
    async execute({ keycode }) {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      return shell(`adb shell input keyevent ${keycode}`);
    },
  },

  {
    name: 'get_screen_layout',
    description: 'Dump the current UI XML layout from the screen. Useful for understanding what is on the screen.',
    parameters: {},
    async execute() {
      if (!isTermux()) return 'Error: Requires Termux with ADB access.';
      const xml = shell('adb shell uiautomator dump /dev/tty', 15000);
      return xml.length > 6000 ? xml.slice(0, 6000) + '\n[Truncated]' : xml;
    },
  },
];
