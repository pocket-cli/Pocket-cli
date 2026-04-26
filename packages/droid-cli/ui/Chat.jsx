import React, { useState, useEffect, useRef } from 'react';
import { Box, Text, Newline } from 'ink';
import TextInput from 'ink-text-input';
import Spinner from 'ink-spinner';
import Dropdown from './Dropdown.jsx';
import { AgentEngine, CURATED_MODELS } from '../tools/agent-engine.js';

// Singleton agent engine — persists across re-renders
const agent = new AgentEngine();

// ─── Helpers ──────────────────────────────────────────────────
function extractText(response) {
  if (typeof response === 'string') return response;
  if (response?.message?.content) return response.message.content;
  if (response?.message) return String(response.message);
  if (response?.text) return response.text;
  if (response?.content) return String(response.content);
  try { return JSON.stringify(response, null, 2); } catch { return String(response); }
}

function timestamp() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
}

// ─── Message Bubble ───────────────────────────────────────────
function MessageBubble({ msg }) {
  const isUser = msg.role === 'user';
  const isTool = msg.role === 'tool';
  const isSystem = msg.role === 'system';
  const isTelegram = msg.role === 'telegram';

  const labelColor = isUser ? 'blue' : isTool ? 'yellow' : isSystem ? 'magenta' : isTelegram ? '#7289DA' : 'green';
  const label = isUser ? '  You' : isTool ? '  🔧 Tool' : isSystem ? '  ⚙ System' : isTelegram ? '  📨 Telegram' : '  🤖 Droid';
  const borderColor = isUser ? 'blue' : isTool ? 'yellow' : isSystem ? 'magenta' : isTelegram ? '#7289DA' : 'green';

  return (
    <Box flexDirection="column" marginY={0} paddingLeft={1}>
      <Box>
        <Text bold color={labelColor}>{label}</Text>
        <Text color="gray"> {msg.time || ''}</Text>
      </Box>
      <Box paddingLeft={2} borderStyle="single" borderColor={borderColor} borderLeft={true} borderRight={false} borderTop={false} borderBottom={false} paddingRight={1}>
        <Text wrap="wrap">{msg.content}</Text>
      </Box>
    </Box>
  );
}

// ─── Status Indicator ─────────────────────────────────────────
function StatusBar({ status, toolCount, mcpCount, model, telegramStatus }) {
  return (
    <Box paddingX={1} justifyContent="space-between">
      <Box>
        <Text color="green">● </Text>
        <Text color="gray">{status}</Text>
      </Box>
      <Box>
        <Text color="cyan">{toolCount} tools</Text>
        <Text color="gray"> │ </Text>
        <Text color="magenta">{mcpCount} MCP</Text>
        <Text color="gray"> │ </Text>
        <Text color="yellow">{model}</Text>
        {telegramStatus && (
          <>
            <Text color="gray"> │ </Text>
            <Text color="#7289DA">📨 TG</Text>
          </>
        )}
      </Box>
    </Box>
  );
}

// ─── Main Chat ────────────────────────────────────────────────
export default function Chat({ onOpenModelPicker }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [statusText, setStatusText] = useState('Initializing...');
  const [toolCount, setToolCount] = useState(0);
  const [mcpCount, setMcpCount] = useState(0);
  const [thinkingLabel, setThinkingLabel] = useState('');
  const [pendingLogin, setPendingLogin] = useState(false);
  const [pendingTelegram, setPendingTelegram] = useState(false);
  const [currentModel, setCurrentModel] = useState('gpt-5-nano');
  const [telegramConnected, setTelegramConnected] = useState(false);

  // Initialize the agent engine on mount
  useEffect(() => {
    (async () => {
      try {
        const result = await agent.initialize();
        setToolCount(result.toolCount);
        setMcpCount(result.mcpConnections);
        setCurrentModel(result.selectedModel || 'gpt-5-nano');
        setTelegramConnected(result.telegramConnected || false);
        setStatusText('Ready');
        const modelHint = `Model: ${result.selectedModel || 'gpt-5-nano'}`;
        const telegramHint = result.telegramConnected ? ' • 📨 Telegram connected' : '';
        const authHint = result.authenticated ? ' • 🔑 Logged in' : '';
        setMessages([{
          role: 'system',
          content: `✓ ${result.toolCount} tools loaded • ${result.mcpConnections} MCP${authHint}${telegramHint}\n${modelHint}\nType a message or use / for commands.`,
          time: timestamp(),
        }]);
      } catch (err) {
        setStatusText('Ready');
        setMessages([{
          role: 'system',
          content: `Droid CLI started. Some features may be limited: ${err.message || ''}\nType a message to start chatting.`,
          time: timestamp(),
        }]);
      }
    })();
  }, []);

  const handleSubmit = async (value) => {
    if (!value.trim() || isProcessing) return;

    // Handle pending login — treat input as a token
    if (pendingLogin) {
      setPendingLogin(false);
      setInput('');
      setIsProcessing(true);
      setMessages(prev => [...prev, { role: 'user', content: '••••••••' + value.slice(-4), time: timestamp() }]);
      try {
        const success = await agent.login(value.trim());
        if (success) {
          setStatusText('Ready');
          setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: '✓ Token verified! You are now logged in.' }]);
        } else {
          setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: '✗ Invalid token. Try /login again or check your token.' }]);
        }
      } catch (err) {
        setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: `✗ Login error: ${err.message}` }]);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    // Handle pending Telegram token
    if (pendingTelegram) {
      setPendingTelegram(false);
      setInput('');
      setIsProcessing(true);
      setMessages(prev => [...prev, { role: 'user', content: '••••••••' + value.slice(-4), time: timestamp() }]);
      try {
        const onLocalUpdate = (update) => {
          if (update.type === 'telegram_in') {
            setMessages(prev => [...prev, { role: 'telegram', content: update.content, time: timestamp() }]);
          } else if (update.type === 'telegram_out') {
            setMessages(prev => [...prev, { role: 'telegram', content: update.content, time: timestamp() }]);
          }
        };
        await agent.connectTelegram(value.trim(), onLocalUpdate);
        const botInfo = agent.telegramBot.getInfo();
        setTelegramConnected(true);
        setMessages(prev => [...prev, {
          role: 'system', time: timestamp(),
          content: `✓ Telegram connected! Bot: @${botInfo?.username || 'unknown'}\n\nMessages from Telegram will appear here and the agent will respond automatically.`,
        }]);
      } catch (err) {
        setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: `✗ Telegram error: ${err.message}` }]);
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    if (value.startsWith('/')) {
      handleSlashCommand(value);
      return;
    }

    const userMsg = { role: 'user', content: value, time: timestamp() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsProcessing(true);
    setThinkingLabel('Thinking...');

    try {
      const response = await agent.run(value, (update) => {
        if (update.type === 'thinking') {
          setThinkingLabel('Thinking...');
        } else if (update.type === 'tool_call') {
          setThinkingLabel(update.content);
          setMessages(prev => [...prev, { role: 'tool', content: update.content, time: timestamp() }]);
        } else if (update.type === 'tool_result') {
          setMessages(prev => [...prev, { role: 'tool', content: update.content, time: timestamp() }]);
        }
      });

      const text = extractText(response);
      setMessages(prev => [...prev, { role: 'assistant', content: text, time: timestamp() }]);
    } catch (error) {
      setMessages(prev => [...prev, { role: 'assistant', content: `[Error: ${error.message || String(error)}]`, time: timestamp() }]);
    } finally {
      setIsProcessing(false);
      setThinkingLabel('');
    }
  };

  const handleSlashCommand = async (cmd) => {
    const parts = cmd.trim().split(/\s+/);
    const command = parts[0].toLowerCase();
    const subcommand = parts[1]?.toLowerCase() || '';

    if (command === '/clear') {
      agent.clearHistory();
      setMessages([{ role: 'system', content: 'Chat history cleared.', time: timestamp() }]);

    } else if (command === '/exit') {
      process.exit(0);

    } else if (command === '/login') {
      agent.openLoginPage();
      setMessages(prev => [...prev, {
        role: 'system', time: timestamp(),
        content: '🌐 Opening puter.com in your browser...\n\nTo get your API token:\n  1. Sign up or log in at puter.com\n  2. Open DevTools (F12) → Console\n  3. Type: puter.auth.getToken()\n  4. Copy the token\n  5. Paste it here and press Enter\n\nOr set env: PUTER_AUTH_TOKEN=your_token',
      }]);
      setPendingLogin(true);

    } else if (command === '/logout') {
      agent.logout();
      setStatusText('Ready (login required)');
      setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: 'Logged out. Run /login to sign in again.' }]);

    // ─── Model Commands ──────────────────────────────
    } else if (command === '/model') {
      if (subcommand && subcommand !== 'show') {
        // Direct model set: /model gpt-4.1
        const modelId = parts.slice(1).join(' ');
        agent.setModel(modelId);
        setCurrentModel(modelId);
        setMessages(prev => [...prev, {
          role: 'system', time: timestamp(),
          content: `✓ Model switched to: ${modelId}`,
        }]);
      } else {
        // Open model picker
        const allModels = await agent.listModels();
        onOpenModelPicker({
          currentModel: agent.getModel(),
          allModels: allModels.length > 0 ? allModels : CURATED_MODELS,
          onSelect: (modelId) => {
            agent.setModel(modelId);
            setCurrentModel(modelId);
            setMessages(prev => [...prev, {
              role: 'system', time: timestamp(),
              content: `✓ Model switched to: ${modelId}`,
            }]);
          },
        });
      }

    } else if (command === '/models') {
      setIsProcessing(true);
      try {
        const models = await agent.listModels();
        if (Array.isArray(models) && models.length > 0) {
          const formatted = models.slice(0, 40).map(m => {
            const id = m.id || m.name || m;
            const provider = m.provider ? ` (${m.provider})` : '';
            const label = m.label ? ` — ${m.label}` : '';
            const current = id === currentModel ? ' ✓' : '';
            return `  • ${id}${provider}${label}${current}`;
          }).join('\n');
          const total = models.length;
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: `Available models (${total} total):\n${formatted}${total > 40 ? '\n  ... and more' : ''}\n\nUse /model <name> to switch.`,
          }]);
        } else {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: 'Could not fetch models. Login required or API error.',
          }]);
        }
      } finally {
        setIsProcessing(false);
      }

    // ─── Telegram Commands ───────────────────────────
    } else if (command === '/telegram') {
      if (subcommand === 'disconnect' || subcommand === 'stop') {
        agent.disconnectTelegram();
        setTelegramConnected(false);
        setMessages(prev => [...prev, {
          role: 'system', time: timestamp(),
          content: 'Telegram bot disconnected.',
        }]);
      } else if (subcommand === 'status') {
        const info = agent.telegramBot.getInfo();
        if (info) {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: `📨 Telegram Bot Status:\n  Bot: @${info.username}\n  Running: ${info.isRunning ? 'Yes' : 'No'}\n  Allowed chats: ${info.allowedChats}`,
          }]);
        } else {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: 'Telegram bot is not connected. Use /telegram to connect.',
          }]);
        }
      } else {
        // Connect flow
        setMessages(prev => [...prev, {
          role: 'system', time: timestamp(),
          content: '📨 Connect to Telegram\n\n  1. Open Telegram and message @BotFather\n  2. Send /newbot and follow the prompts\n  3. Copy the bot token\n  4. Paste it here and press Enter\n\nYour bot token looks like: 123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11',
        }]);
        setPendingTelegram(true);
      }

    // ─── Notification Commands ───────────────────────
    } else if (command === '/notify') {
      const title = parts[1] || 'Droid CLI';
      const body = parts.slice(2).join(' ') || 'Test notification';
      const results = await agent.notificationManager.notify(title, body, { vibrate: true });
      setMessages(prev => [...prev, {
        role: 'system', time: timestamp(),
        content: `Notification sent via: ${results.map(r => r.channel).join(', ')}`,
      }]);

    // ─── MCP Commands ────────────────────────────────
    } else if (command === '/mcp') {
      if (subcommand === 'add') {
        const name = parts[2];
        const mcpCommand = parts[3];
        const args = parts.slice(4);
        if (!name || !mcpCommand) {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: 'Usage: /mcp add <name> <command> [args...]\nExample: /mcp add supabase npx -y @anthropic-ai/mcp-server-supabase',
          }]);
        } else {
          try {
            await agent.mcpManager.addServer(name, mcpCommand, args);
            const newCount = agent.mcpManager.connections.size;
            setMcpCount(newCount);
            setMessages(prev => [...prev, {
              role: 'system', time: timestamp(),
              content: `✓ MCP server "${name}" added and connected. Total: ${newCount} servers.`,
            }]);
          } catch (err) {
            setMessages(prev => [...prev, {
              role: 'system', time: timestamp(),
              content: `✗ Failed to add MCP server: ${err.message}`,
            }]);
          }
        }
      } else if (subcommand === 'remove') {
        const name = parts[2];
        if (!name) {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: 'Usage: /mcp remove <name>',
          }]);
        } else {
          agent.mcpManager.removeServer(name);
          setMcpCount(agent.mcpManager.connections.size);
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: `✓ MCP server "${name}" removed.`,
          }]);
        }
      } else if (subcommand === 'reconnect') {
        setIsProcessing(true);
        try {
          agent.mcpManager.disconnectAll();
          const result = await agent.mcpManager.loadAndConnect();
          setMcpCount(result.connected);
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: `✓ Reconnected ${result.connected} MCP servers with ${result.tools} total tools.`,
          }]);
        } catch (err) {
          setMessages(prev => [...prev, {
            role: 'system', time: timestamp(),
            content: `✗ MCP reconnect error: ${err.message}`,
          }]);
        } finally {
          setIsProcessing(false);
        }
      } else {
        // Default: show status
        const count = agent.mcpManager.connections.size;
        const names = [...agent.mcpManager.connections.keys()].join(', ') || 'None';
        const status = agent.mcpManager.getStatus ? agent.mcpManager.getStatus() : null;
        let statusLines = `MCP Servers (${count}): ${names}`;
        if (status) {
          for (const [name, info] of Object.entries(status)) {
            statusLines += `\n  • ${name}: ${info.tools} tools, ${info.connected ? '✓ connected' : '✗ disconnected'}`;
          }
        }
        statusLines += '\n\nCommands:\n  /mcp add <name> <command> [args]\n  /mcp remove <name>\n  /mcp reconnect';
        setMessages(prev => [...prev, {
          role: 'system', time: timestamp(),
          content: statusLines,
        }]);
      }

    } else if (command === '/help') {
      setMessages(prev => [...prev, {
        role: 'system',
        time: timestamp(),
        content: `Available commands:

  📝 Chat
    /clear     — Clear chat history
    /help      — Show this message
    /exit      — Quit Droid CLI

  🔐 Auth
    /login     — Sign in with Puter account
    /logout    — Sign out
    /status    — Show auth & usage info

  🧠 AI Model
    /model     — Open model picker (interactive)
    /model <id> — Switch to a specific model
    /models    — List all available models

  📨 Telegram
    /telegram           — Connect Telegram bot
    /telegram status    — Show bot status
    /telegram disconnect — Disconnect bot

  🔌 MCP Servers
    /mcp              — Show MCP status
    /mcp add <n> <cmd> — Add & connect MCP server
    /mcp remove <name> — Remove MCP server
    /mcp reconnect     — Reconnect all servers

  🔧 Tools
    /tools     — List available tools
    /notify    — Send a test notification
    /voice     — Toggle voice mode (Termux)`,
      }]);
    } else if (command === '/tools') {
      const toolList = agent.tools.map(t => `  • ${t.name}`).join('\n');
      setMessages(prev => [...prev, {
        role: 'system',
        time: timestamp(),
        content: `Loaded tools (${agent.tools.length}):\n${toolList}`,
      }]);
    } else if (command === '/status') {
      setIsProcessing(true);
      try {
        const lines = [
          `Auth: ${agent.authenticated ? '✓ Logged in' : '✗ Not logged in'}`,
          `Model: ${currentModel}`,
          `Telegram: ${telegramConnected ? '✓ Connected' : '✗ Not connected'}`,
          `Tools: ${agent.tools.length} loaded`,
          `  📁 File tools: 5`,
          `  📱 Android tools: 8`,
          `  🎨 AI tools: 5 (img gen, vision, TTS, STT, models)`,
          `  ☁️  Cloud storage: 7`,
          `  🔑 KV store: 5`,
          `  🔌 MCP tools: ${Math.max(0, agent.tools.length - 30)}`,
          `History: ${agent.conversationHistory.length} messages`,
        ];
        if (agent.authenticated && agent.puter) {
          try {
            const user = await agent.puter.auth.getUser();
            if (user?.username) lines.splice(1, 0, `User: ${user.username} (${user.email || ''})`);
          } catch {}
        }
        const notifStatus = agent.notificationManager.getStatus();
        lines.push(`Notifications: ${notifStatus.hasTermux ? '📱 Termux' : ''}${notifStatus.hasTelegram ? ' 📨 Telegram' : ''}${!notifStatus.hasTermux && !notifStatus.hasTelegram ? 'Console only' : ''}`);
        setMessages(prev => [...prev, { role: 'system', time: timestamp(), content: lines.join('\n') }]);
      } finally {
        setIsProcessing(false);
      }
    } else {
      setMessages(prev => [...prev, { role: 'system', content: `Unknown command: ${cmd}. Type /help for available commands.`, time: timestamp() }]);
    }
    setInput('');
    setShowDropdown(false);
  };

  const handleInputChange = (value) => {
    setInput(value);
    setShowDropdown(value.startsWith('/'));
  };

  return (
    <Box flexDirection="column" flexGrow={1}>
      {/* ─── Status Bar ──────────────────────────────── */}
      <StatusBar
        status={statusText}
        toolCount={toolCount}
        mcpCount={mcpCount}
        model={currentModel}
        telegramStatus={telegramConnected}
      />

      {/* ─── Divider ─────────────────────────────────── */}
      <Box paddingX={1}>
        <Text color="gray">{'─'.repeat(60)}</Text>
      </Box>

      {/* ─── Messages ────────────────────────────────── */}
      <Box flexDirection="column" flexGrow={1} overflowY="hidden" paddingY={1}>
        {messages.map((msg, i) => (
          <MessageBubble key={i} msg={msg} />
        ))}

        {isProcessing && (
          <Box paddingLeft={3} marginY={0}>
            <Text color="cyan"><Spinner type="dots" /></Text>
            <Text color="gray"> {thinkingLabel}</Text>
          </Box>
        )}
      </Box>

      {/* ─── Slash Command Dropdown ──────────────────── */}
      {showDropdown && (
        <Box borderStyle="round" borderColor="cyan" paddingX={1} marginBottom={0} marginX={1}>
          <Dropdown onSelect={(item) => handleSlashCommand(item.value)} query={input.slice(1)} />
        </Box>
      )}

      {/* ─── Input Bar ───────────────────────────────── */}
      <Box borderStyle="round" borderColor={pendingLogin || pendingTelegram ? 'yellow' : isProcessing ? 'gray' : 'cyan'} paddingX={1} marginX={1}>
        <Text bold color={pendingLogin || pendingTelegram ? 'yellow' : isProcessing ? 'gray' : 'cyan'}>{'❯ '}</Text>
        <TextInput
          value={input}
          onChange={handleInputChange}
          onSubmit={handleSubmit}
          placeholder={
            pendingLogin ? 'Paste your Puter token here...' :
            pendingTelegram ? 'Paste your Telegram bot token here...' :
            isProcessing ? 'Processing...' :
            'Ask anything or type / for commands...'
          }
        />
      </Box>
    </Box>
  );
}
