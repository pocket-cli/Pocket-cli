/**
 * MCP Client Engine — Connects to external MCP servers defined in mcp_config.json.
 *
 * This allows Droid CLI to dynamically extend its tools by connecting to
 * any MCP-compatible server (Google Workspace, GitHub, Supabase, etc.)
 * using the standard Model Context Protocol over stdio or SSE.
 *
 * Management commands:
 *   - addServer(name, command, args, env) — adds a server to config and connects
 *   - removeServer(name) — disconnects and removes from config
 *   - getStatus() — returns per-server health info
 *   - reconnect(name) — reconnects a failed server
 */

import { spawn } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';
import { EventEmitter } from 'events';

const CONFIG_FILENAME = 'mcp_config.json';
const DROID_DIR = path.join(os.homedir(), '.droid');

/**
 * Discover the mcp_config.json by walking up from CWD, then checking ~/.droid/
 */
async function findConfig() {
  // Check CWD first
  const cwdPath = path.join(process.cwd(), CONFIG_FILENAME);
  if (await fs.pathExists(cwdPath)) return cwdPath;

  // Check ~/.droid/
  const homePath = path.join(DROID_DIR, CONFIG_FILENAME);
  if (await fs.pathExists(homePath)) return homePath;

  return null;
}

/**
 * Get or create the config file path (always in ~/.droid/ for management commands)
 */
function getConfigPath() {
  return path.join(DROID_DIR, CONFIG_FILENAME);
}

/**
 * A single MCP server connection over stdio (JSON-RPC 2.0).
 */
class McpConnection extends EventEmitter {
  constructor(name, command, args = [], env = {}) {
    super();
    this.name = name;
    this.command = command;
    this.args = args;
    this.env = env;
    this.process = null;
    this.tools = [];
    this._buffer = '';
    this._requestId = 0;
    this._pending = new Map();
    this.connected = false;
  }

  async connect() {
    this.process = spawn(this.command, this.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...this.env },
    });

    this.process.stdout.on('data', (data) => this._onData(data.toString()));
    this.process.stderr.on('data', (data) => {
      // MCP servers often log to stderr — ignore unless debugging
    });
    this.process.on('close', (code) => {
      this.connected = false;
      this.emit('close', code);
    });
    this.process.on('error', (err) => {
      this.connected = false;
      this.emit('error', err);
    });

    // Initialize the MCP handshake
    await this._send('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'droid-cli', version: '2.0.0' },
    });

    // Send initialized notification
    this._sendNotification('notifications/initialized', {});

    // Discover tools
    const result = await this._send('tools/list', {});
    this.tools = result?.tools || [];
    this.connected = true;
    return this.tools;
  }

  async callTool(toolName, args) {
    const result = await this._send('tools/call', { name: toolName, arguments: args });
    // Extract text content from the MCP response
    if (result?.content) {
      return result.content
        .filter(c => c.type === 'text')
        .map(c => c.text)
        .join('\n');
    }
    return JSON.stringify(result);
  }

  _send(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++this._requestId;
      const msg = JSON.stringify({ jsonrpc: '2.0', id, method, params });
      this._pending.set(id, { resolve, reject });

      // Add timeout for requests
      const timeout = setTimeout(() => {
        if (this._pending.has(id)) {
          this._pending.delete(id);
          reject(new Error(`MCP request timed out: ${method}`));
        }
      }, 15000);

      this._pending.set(id, { resolve: (val) => { clearTimeout(timeout); resolve(val); }, reject: (err) => { clearTimeout(timeout); reject(err); } });
      this.process.stdin.write(msg + '\n');
    });
  }

  _sendNotification(method, params) {
    const msg = JSON.stringify({ jsonrpc: '2.0', method, params });
    this.process.stdin.write(msg + '\n');
  }

  _onData(raw) {
    this._buffer += raw;
    const lines = this._buffer.split('\n');
    this._buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed.id && this._pending.has(parsed.id)) {
          const { resolve, reject } = this._pending.get(parsed.id);
          this._pending.delete(parsed.id);
          if (parsed.error) reject(new Error(parsed.error.message));
          else resolve(parsed.result);
        }
      } catch {
        // Non-JSON line, skip
      }
    }
  }

  disconnect() {
    if (this.process) {
      this.process.kill();
      this.process = null;
    }
    this.connected = false;
  }
}

/**
 * McpManager — Reads config, connects to all servers, aggregates tools.
 */
export class McpManager {
  constructor() {
    this.connections = new Map();
    this.allTools = [];
  }

  async loadAndConnect() {
    const configPath = await findConfig();
    if (!configPath) {
      return { connected: 0, tools: 0 };
    }

    const config = await fs.readJson(configPath);
    const servers = config.mcpServers || config.servers || {};
    let totalTools = 0;

    for (const [name, serverConfig] of Object.entries(servers)) {
      try {
        // Pre-flight check: verify the command exists
        const cmdExists = await this._checkCommand(serverConfig.command);
        if (!cmdExists) {
          continue; // Skip servers with missing commands
        }

        const conn = new McpConnection(
          name,
          serverConfig.command,
          serverConfig.args || [],
          serverConfig.env || {},
        );
        const tools = await conn.connect();
        this.connections.set(name, conn);

        // Namespace tools with server name to avoid collisions
        for (const tool of tools) {
          this.allTools.push({
            ...tool,
            _server: name,
            _connection: conn,
            name: `${name}__${tool.name}`,
          });
        }
        totalTools += tools.length;
      } catch (err) {
        // Silently skip servers that fail to connect
      }
    }

    return { connected: this.connections.size, tools: totalTools };
  }

  // ─── Management Commands ────────────────────────────────────

  /**
   * Add a new MCP server to config and connect to it
   */
  async addServer(name, command, args = [], env = {}) {
    // Update config file
    const configPath = getConfigPath();
    let config = {};
    try {
      if (await fs.pathExists(configPath)) {
        config = await fs.readJson(configPath);
      }
    } catch { /* new file */ }

    if (!config.mcpServers) config.mcpServers = {};
    config.mcpServers[name] = { command, args, env };

    await fs.ensureDir(DROID_DIR);
    await fs.writeJson(configPath, config, { spaces: 2 });

    // Connect to the new server
    const conn = new McpConnection(name, command, args, env);
    const tools = await conn.connect();
    this.connections.set(name, conn);

    // Add tools
    for (const tool of tools) {
      this.allTools.push({
        ...tool,
        _server: name,
        _connection: conn,
        name: `${name}__${tool.name}`,
      });
    }

    return { tools: tools.length };
  }

  /**
   * Remove an MCP server — disconnect and remove from config
   */
  async removeServer(name) {
    // Disconnect
    const conn = this.connections.get(name);
    if (conn) {
      conn.disconnect();
      this.connections.delete(name);
    }

    // Remove tools
    this.allTools = this.allTools.filter(t => t._server !== name);

    // Update config file
    const configPath = getConfigPath();
    try {
      if (await fs.pathExists(configPath)) {
        const config = await fs.readJson(configPath);
        if (config.mcpServers) {
          delete config.mcpServers[name];
          await fs.writeJson(configPath, config, { spaces: 2 });
        }
      }
    } catch { /* ignore */ }
  }

  /**
   * Reconnect a specific server
   */
  async reconnectServer(name) {
    const conn = this.connections.get(name);
    if (conn) {
      conn.disconnect();
      this.connections.delete(name);
      this.allTools = this.allTools.filter(t => t._server !== name);

      // Re-read config and reconnect
      const configPath = await findConfig();
      if (configPath) {
        const config = await fs.readJson(configPath);
        const servers = config.mcpServers || config.servers || {};
        const serverConfig = servers[name];
        if (serverConfig) {
          const newConn = new McpConnection(
            name,
            serverConfig.command,
            serverConfig.args || [],
            serverConfig.env || {},
          );
          const tools = await newConn.connect();
          this.connections.set(name, newConn);
          for (const tool of tools) {
            this.allTools.push({
              ...tool,
              _server: name,
              _connection: newConn,
              name: `${name}__${tool.name}`,
            });
          }
          return { tools: tools.length };
        }
      }
    }
    throw new Error(`Server "${name}" not found`);
  }

  /**
   * Get per-server status info
   */
  getStatus() {
    const status = {};
    for (const [name, conn] of this.connections.entries()) {
      status[name] = {
        connected: conn.connected,
        tools: conn.tools.length,
        command: conn.command,
      };
    }
    return status;
  }

  async callTool(namespacedName, args) {
    const tool = this.allTools.find(t => t.name === namespacedName);
    if (!tool) return `Error: Tool "${namespacedName}" not found.`;
    const realName = namespacedName.split('__').slice(1).join('__');
    return tool._connection.callTool(realName, args);
  }

  getToolDefinitions() {
    return this.allTools.map(t => ({
      name: t.name,
      description: `[MCP: ${t._server}] ${t.description || ''}`,
      parameters: t.inputSchema?.properties || {},
    }));
  }

  disconnectAll() {
    for (const conn of this.connections.values()) {
      conn.disconnect();
    }
    this.connections.clear();
    this.allTools = [];
  }

  // ─── Private: Pre-flight check ──────────────────────────────

  async _checkCommand(command) {
    // Check if the command is available (npx, node, etc.)
    if (['npx', 'node', 'python', 'python3', 'deno', 'bun'].includes(command)) {
      return true; // Common commands, assume available
    }
    try {
      const { execSync } = await import('child_process');
      const checkCmd = process.platform === 'win32' ? `where ${command}` : `which ${command}`;
      execSync(checkCmd, { encoding: 'utf-8', timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }
}
