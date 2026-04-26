/**
 * Puter Key-Value Store Tools — Persistent cloud KV storage.
 *
 * The AI agent can save/retrieve data across sessions using
 * Puter's free key-value store. Great for:
 *   - Saving user preferences
 *   - Storing API keys securely
 *   - Bookmarks and notes
 *   - Session memory across conversations
 */

import { initPuter } from './auth.js';

export const puterKvTools = [
  {
    name: 'kv_set',
    description: 'Store a key-value pair in Puter cloud KV store. Data persists across sessions.',
    parameters: {
      key: { type: 'string', description: 'The key name (e.g. "user_preferences", "api_key_openai")' },
      value: { type: 'string', description: 'The value to store (text, JSON string, etc.)' },
    },
    async execute({ key, value }) {
      const { puter } = initPuter();
      try {
        await puter.kv.set(key, value);
        return `✅ Stored: "${key}" = "${value.length > 50 ? value.slice(0, 50) + '...' : value}"`;
      } catch (e) {
        return `Error storing KV: ${e.message}`;
      }
    },
  },

  {
    name: 'kv_get',
    description: 'Retrieve a value from Puter cloud KV store by key.',
    parameters: {
      key: { type: 'string', description: 'The key to retrieve' },
    },
    async execute({ key }) {
      const { puter } = initPuter();
      try {
        const value = await puter.kv.get(key);
        if (value === null || value === undefined) return `Key "${key}" not found.`;
        return `"${key}" = ${typeof value === 'string' ? value : JSON.stringify(value)}`;
      } catch (e) {
        return `Error reading KV: ${e.message}`;
      }
    },
  },

  {
    name: 'kv_delete',
    description: 'Delete a key from Puter cloud KV store.',
    parameters: {
      key: { type: 'string', description: 'The key to delete' },
    },
    async execute({ key }) {
      const { puter } = initPuter();
      try {
        await puter.kv.del(key);
        return `✅ Deleted key: "${key}"`;
      } catch (e) {
        return `Error deleting KV: ${e.message}`;
      }
    },
  },

  {
    name: 'kv_list',
    description: 'List all keys in the Puter cloud KV store.',
    parameters: {},
    async execute() {
      const { puter } = initPuter();
      try {
        const keys = await puter.kv.list();
        if (!keys || keys.length === 0) return 'KV store is empty.';

        if (Array.isArray(keys)) {
          // Some responses return [{key, value}], others just key strings
          const formatted = keys.map(item => {
            if (typeof item === 'string') return `  🔑 ${item}`;
            const k = item.key || item.name || String(item);
            const v = item.value ? ` = ${String(item.value).slice(0, 40)}` : '';
            return `  🔑 ${k}${v}`;
          }).join('\n');
          return `KV Store (${keys.length} keys):\n${formatted}`;
        }
        return JSON.stringify(keys, null, 2);
      } catch (e) {
        return `Error listing KV: ${e.message}`;
      }
    },
  },

  {
    name: 'kv_increment',
    description: 'Increment a numeric value in the KV store (useful for counters).',
    parameters: {
      key: { type: 'string', description: 'The key to increment' },
      amount: { type: 'number', description: 'Amount to increment by (default: 1)' },
    },
    async execute({ key, amount = 1 }) {
      const { puter } = initPuter();
      try {
        const newVal = await puter.kv.incr(key, amount);
        return `✅ "${key}" incremented → ${newVal}`;
      } catch (e) {
        return `Error incrementing KV: ${e.message}`;
      }
    },
  },
];
