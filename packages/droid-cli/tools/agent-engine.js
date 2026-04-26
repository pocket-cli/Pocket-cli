/**
 * Agent Engine — The brain of Droid CLI.
 *
 * Uses a ReAct (Reason + Act) loop to give the Puter.js AI model
 * the ability to call local tools (file ops, Android controls, MCP).
 *
 * The loop:
 *   1. Send the user message + tool descriptions to Puter AI.
 *   2. The AI responds with either a final answer or a tool call (JSON block).
 *   3. If a tool call is detected, execute it and feed the result back.
 *   4. Repeat until the AI gives a final answer (max 10 iterations).
 */

import { fileTools } from './file-tools.js';
import { androidTools } from './android-tools.js';
import { puterAiTools } from './puter-ai-tools.js';
import { puterStorageTools } from './puter-storage-tools.js';
import { puterKvTools } from './puter-kv-tools.js';
import { McpManager } from './mcp-client.js';
import { TelegramBot } from './telegram-bot.js';
import { NotificationManager } from './notification-manager.js';
import { initPuter, autoAuth, loadToken, clearToken, loginWithToken, browserLogin } from './auth.js';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';

const MAX_ITERATIONS = 10;
const DROID_DIR = path.join(os.homedir(), '.droid');
const CONFIG_FILE = path.join(DROID_DIR, 'config.json');

// ─── Curated Model List ─────────────────────────────────────
export const CURATED_MODELS = [
  // 🧠 Reasoning
  { id: 'claude-sonnet-4-20250514', provider: 'Anthropic', category: '🧠 Reasoning', label: 'Claude Sonnet 4' },
  { id: 'gpt-4.1', provider: 'OpenAI', category: '🧠 Reasoning', label: 'GPT-4.1' },
  { id: 'gemini-2.5-pro', provider: 'Google', category: '🧠 Reasoning', label: 'Gemini 2.5 Pro' },
  { id: 'deepseek-r1', provider: 'DeepSeek', category: '🧠 Reasoning', label: 'DeepSeek R1' },
  { id: 'grok-3', provider: 'xAI', category: '🧠 Reasoning', label: 'Grok 3' },

  // ⚡ Fast
  { id: 'gpt-5-nano', provider: 'OpenAI', category: '⚡ Fast', label: 'GPT-5 Nano (Default)' },
  { id: 'claude-3-5-haiku-20241022', provider: 'Anthropic', category: '⚡ Fast', label: 'Claude 3.5 Haiku' },
  { id: 'gemini-2.0-flash', provider: 'Google', category: '⚡ Fast', label: 'Gemini 2.0 Flash' },
  { id: 'grok-3-mini', provider: 'xAI', category: '⚡ Fast', label: 'Grok 3 Mini' },
  { id: 'mistral-small-latest', provider: 'Mistral', category: '⚡ Fast', label: 'Mistral Small' },

  // 💻 Coding
  { id: 'claude-sonnet-4-20250514', provider: 'Anthropic', category: '💻 Coding', label: 'Claude Sonnet 4' },
  { id: 'deepseek-chat', provider: 'DeepSeek', category: '💻 Coding', label: 'DeepSeek Chat' },
  { id: 'qwen-coder-plus-latest', provider: 'Qwen', category: '💻 Coding', label: 'Qwen Coder Plus' },
  { id: 'codestral-latest', provider: 'Mistral', category: '💻 Coding', label: 'Codestral' },

  // 🆓 Open Source
  { id: 'llama-4-maverick', provider: 'Meta', category: '🆓 Open Source', label: 'Llama 4 Maverick' },
  { id: 'mistral-large-latest', provider: 'Mistral', category: '🆓 Open Source', label: 'Mistral Large' },
  { id: 'gemma-3-27b-it', provider: 'Google', category: '🆓 Open Source', label: 'Gemma 3 27B' },
];

// ─── Config Persistence ─────────────────────────────────────
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) return fs.readJsonSync(CONFIG_FILE);
  } catch { /* corrupted */ }
  return {};
}

function saveConfig(updates) {
  fs.ensureDirSync(DROID_DIR);
  const config = loadConfig();
  fs.writeJsonSync(CONFIG_FILE, { ...config, ...updates }, { spaces: 2 });
}

// Build the system prompt that teaches the AI how to use tools
function buildSystemPrompt(tools) {
  const toolDocs = tools.map(t => {
    const params = Object.entries(t.parameters || {})
      .map(([k, v]) => `    "${k}": "${v.description || v.type || 'string'}"`)
      .join(',\n');
    return `- **${t.name}**: ${t.description}\n  Parameters:\n  {\n${params}\n  }`;
  }).join('\n\n');

  return `You are Droid CLI, a powerful AI coding agent running on a mobile device (Termux / iOS terminal).
You can interact with the device, read/write files, run commands, connect to external services via MCP,
generate images, analyze photos, use text-to-speech, and access cloud storage and a persistent key-value store.

## Available Tools
When you need to use a tool, output a JSON block wrapped in \`\`\`tool markers like this:

\`\`\`tool
{
  "tool": "tool_name",
  "args": {
    "param1": "value1"
  }
}
\`\`\`

After the tool result is returned, continue your reasoning and either call another tool or give your final answer.

If you do NOT need a tool, just respond normally with text.

## Tool Catalog
${toolDocs}

## Rules
- ALWAYS ask the user for confirmation before running destructive commands (delete, overwrite).
- When using Android tools, explain what you are about to do first.
- Be concise and helpful.
`;
}

// Parse a tool call from the AI response text
function parseToolCall(text) {
  const toolBlockRegex = /```tool\s*\n([\s\S]*?)\n```/;
  const match = text.match(toolBlockRegex);
  if (!match) return null;

  try {
    const parsed = JSON.parse(match[1]);
    return { tool: parsed.tool, args: parsed.args || {} };
  } catch {
    return null;
  }
}

export class AgentEngine {
  constructor() {
    this.mcpManager = new McpManager();
    this.telegramBot = new TelegramBot();
    this.notificationManager = new NotificationManager();
    this.tools = [];
    this.conversationHistory = [];
    this.systemPrompt = '';
    this.isInitialized = false;
    this.puter = null;
    this.authenticated = false;

    // Model selection — load from config or default
    const config = loadConfig();
    this.selectedModel = config.selectedModel || 'gpt-5-nano';
    this.telegramConnected = false;
  }

  async initialize() {
    // ── Initialize Puter with token ─────────────────
    let { puter, hasToken } = initPuter();
    
    // No saved token → auto-authenticate via browser (one-time)
    if (!hasToken) {
      const autoResult = await autoAuth();
      puter = autoResult.puter;
      hasToken = autoResult.hasToken;
    }
    
    this.puter = puter;
    this.authenticated = hasToken;

    // ── Collect all built-in tools ──────────────────
    this.tools = [
      ...fileTools,
      ...androidTools,
      ...puterAiTools,
      ...puterStorageTools,
      ...puterKvTools,
    ];

    // ── Try to connect MCP servers ──────────────────
    try {
      const mcpResult = await this.mcpManager.loadAndConnect();
      if (mcpResult.connected > 0) {
        const mcpToolDefs = this.mcpManager.getToolDefinitions();
        this.tools = [...this.tools, ...mcpToolDefs];
      }
    } catch {
      // MCP connection is optional — proceed without it
    }

    // ── Auto-connect Telegram if token saved ────────
    const config = loadConfig();
    if (config.telegramToken) {
      try {
        await this.connectTelegram(config.telegramToken, null, true);
      } catch {
        // Silent fail for auto-reconnect
      }
    }

    this.systemPrompt = buildSystemPrompt(this.tools);
    this.isInitialized = true;

    return {
      toolCount: this.tools.length,
      mcpConnections: this.mcpManager.connections.size,
      authenticated: this.authenticated,
      selectedModel: this.selectedModel,
      telegramConnected: this.telegramConnected,
    };
  }

  // ─── Model Management ──────────────────────────────────────

  /**
   * Set the active AI model
   */
  setModel(modelId) {
    this.selectedModel = modelId;
    saveConfig({ selectedModel: modelId });
    return modelId;
  }

  /**
   * Get the current model
   */
  getModel() {
    return this.selectedModel;
  }

  /**
   * List all available models from Puter
   */
  async listModels() {
    if (!this.authenticated || !this.puter) {
      return CURATED_MODELS; // Return curated list when not authenticated
    }
    try {
      const models = await this.puter.ai.listModels();
      return Array.isArray(models) ? models : CURATED_MODELS;
    } catch {
      return CURATED_MODELS;
    }
  }

  // ─── Telegram Bot ──────────────────────────────────────────

  /**
   * Connect to Telegram with a bot token
   */
  async connectTelegram(token, onLocalUpdate = null, silent = false) {
    this.telegramBot.onMessage = async (chatId, text, username) => {
      if (onLocalUpdate) {
        onLocalUpdate({
          type: 'telegram_in',
          content: `📨 [Telegram @${username}]: ${text}`,
        });
      }

      // Route to the same agent engine
      try {
        const response = await this.run(text, (update) => {
          // Optionally relay tool updates to local TUI
          if (onLocalUpdate) onLocalUpdate(update);
        });
        await this.telegramBot.sendMessage(chatId, response);

        if (onLocalUpdate) {
          onLocalUpdate({
            type: 'telegram_out',
            content: `📤 [Telegram] Response sent`,
          });
        }
      } catch (err) {
        await this.telegramBot.sendMessage(chatId, `❌ Error: ${err.message}`);
      }
    };

    await this.telegramBot.start(token);
    this.telegramConnected = true;

    if (!silent) {
      saveConfig({ telegramToken: token });
    }

    return true;
  }

  /**
   * Disconnect Telegram bot
   */
  disconnectTelegram() {
    this.telegramBot.stop();
    this.telegramConnected = false;
    const config = loadConfig();
    delete config.telegramToken;
    fs.ensureDirSync(DROID_DIR);
    fs.writeJsonSync(CONFIG_FILE, config, { spaces: 2 });
  }

  // ─── Auth ──────────────────────────────────────────────────

  /**
   * Login with a provided token
   */
  async login(token) {
    const success = await loginWithToken(token);
    if (success) {
      const { puter } = initPuter();
      this.puter = puter;
      this.authenticated = true;
    }
    return success;
  }

  /**
   * Login via browser — opens puter.com, waits for auth callback
   */
  async openLoginPage() {
    const token = await browserLogin();
    if (token) {
      const { puter } = initPuter();
      this.puter = puter;
      this.authenticated = true;
      return true;
    }
    return false;
  }

  /**
   * Logout — clear saved token
   */
  logout() {
    clearToken();
    this.authenticated = false;
  }

  // ─── Tool Execution ────────────────────────────────────────

  // Find and execute a tool by name
  async executeTool(name, args) {
    const allBuiltIn = [
      ...fileTools,
      ...androidTools,
      ...puterAiTools,
      ...puterStorageTools,
      ...puterKvTools,
    ];
    const builtIn = allBuiltIn.find(t => t.name === name);
    if (builtIn) return builtIn.execute(args);

    if (name.includes('__')) {
      return this.mcpManager.callTool(name, args);
    }

    return `Error: Unknown tool "${name}"`;
  }

  // ─── ReAct Agent Loop ──────────────────────────────────────

  /**
   * Run the ReAct loop
   */
  async run(userMessage, onUpdate = () => {}) {
    if (!this.isInitialized) await this.initialize();

    if (!this.puter) {
      return 'Puter is not connected. Run /login to authenticate via browser.';
    }

    this.conversationHistory.push({ role: 'user', content: userMessage });

    let iterations = 0;

    while (iterations < MAX_ITERATIONS) {
      iterations++;

      const fullPrompt = [
        this.systemPrompt,
        '',
        '## Conversation',
        ...this.conversationHistory.map(m => `**${m.role}:** ${m.content}`),
      ].join('\n');

      onUpdate({ type: 'thinking', content: 'Thinking...' });

      let aiResponse;
      try {
        const result = await this.puter.ai.chat(fullPrompt, {
          model: this.selectedModel,
        });
        // Extract text from Puter response
        if (typeof result === 'string') aiResponse = result;
        else if (result?.message?.content) aiResponse = result.message.content;
        else if (result?.message && result?.code === 'token_missing') {
          this.authenticated = false;
          return '[Token expired] Use /login to re-authenticate.';
        }
        else if (result?.message) aiResponse = String(result.message);
        else if (result?.text) aiResponse = result.text;
        else if (result?.content) aiResponse = String(result.content);
        else aiResponse = JSON.stringify(result);
      } catch (error) {
        const msg = error.message || String(error);
        const errMsg = `[AI Error: ${msg}]`;
        this.conversationHistory.push({ role: 'assistant', content: errMsg });
        return errMsg;
      }

      const toolCall = parseToolCall(aiResponse);

      if (!toolCall) {
        this.conversationHistory.push({ role: 'assistant', content: aiResponse });
        return aiResponse;
      }

      onUpdate({ type: 'tool_call', content: `🔧 Calling tool: ${toolCall.tool}` });

      const toolResult = await this.executeTool(toolCall.tool, toolCall.args);

      onUpdate({ type: 'tool_result', content: `✅ ${toolCall.tool} completed` });

      this.conversationHistory.push({ role: 'assistant', content: aiResponse });
      this.conversationHistory.push({
        role: 'user',
        content: `[Tool Result for ${toolCall.tool}]:\n${toolResult}`,
      });
    }

    const timeoutMsg = '[Agent reached max iterations without a final answer]';
    this.conversationHistory.push({ role: 'assistant', content: timeoutMsg });
    return timeoutMsg;
  }

  clearHistory() {
    this.conversationHistory = [];
  }
}
