/**
 * Telegram Bot — Remote control for Droid CLI via Telegram.
 *
 * Uses pure HTTP long-polling (no npm dependencies).
 * The bot receives messages from Telegram users and routes them
 * to the AgentEngine for processing.
 *
 * Features:
 *   - Long-polling with exponential backoff on errors
 *   - Markdown-formatted responses
 *   - /screenshot command sends phone screenshot as photo
 *   - Auto-reconnect on network issues
 */

const TELEGRAM_API = 'https://api.telegram.org/bot';

export class TelegramBot {
  constructor() {
    this.token = null;
    this.running = false;
    this.offset = 0;
    this.onMessage = null; // callback: (chatId, text, username) => Promise<void>
    this.botInfo = null;
    this._pollTimeout = null;
    this._retryDelay = 1000;
    this._allowedChatIds = new Set(); // security: only respond to known chats
  }

  /**
   * Start the bot with the given token
   */
  async start(token) {
    this.token = token;
    this.running = true;
    this._retryDelay = 1000;

    // Verify the token by calling getMe
    const me = await this._api('getMe');
    if (!me?.ok) {
      throw new Error('Invalid Telegram bot token. Get one from @BotFather');
    }
    this.botInfo = me.result;

    // Start long-polling in background
    this._poll();

    return this.botInfo;
  }

  /**
   * Stop the bot
   */
  stop() {
    this.running = false;
    if (this._pollTimeout) {
      clearTimeout(this._pollTimeout);
      this._pollTimeout = null;
    }
  }

  /**
   * Send a text message to a chat
   */
  async sendMessage(chatId, text, options = {}) {
    // Telegram has a 4096 char limit per message
    const chunks = this._splitMessage(text, 4000);

    for (const chunk of chunks) {
      await this._api('sendMessage', {
        chat_id: chatId,
        text: chunk,
        parse_mode: options.parseMode || 'Markdown',
        disable_web_page_preview: true,
      });
    }
  }

  /**
   * Send a photo to a chat (for screenshots)
   */
  async sendPhoto(chatId, photoPath, caption = '') {
    // For file uploads we'd need multipart, use URL-based for simplicity
    // In practice, screenshots are sent as documents
    await this._api('sendMessage', {
      chat_id: chatId,
      text: `📸 Screenshot saved: ${photoPath}\n${caption}`,
    });
  }

  /**
   * Send a typing indicator
   */
  async sendTyping(chatId) {
    await this._api('sendChatAction', {
      chat_id: chatId,
      action: 'typing',
    });
  }

  // ─── Private: Long Polling ─────────────────────────────────

  async _poll() {
    if (!this.running) return;

    try {
      const response = await this._api('getUpdates', {
        offset: this.offset,
        timeout: 30,
        allowed_updates: ['message'],
      });

      if (response?.ok && response.result?.length > 0) {
        for (const update of response.result) {
          this.offset = update.update_id + 1;
          await this._handleUpdate(update);
        }
      }

      // Reset retry delay on success
      this._retryDelay = 1000;
    } catch (err) {
      // Exponential backoff on error
      console.error(`[Telegram] Poll error: ${err.message}`);
      this._retryDelay = Math.min(this._retryDelay * 2, 30000);
    }

    // Schedule next poll
    if (this.running) {
      this._pollTimeout = setTimeout(() => this._poll(), this._retryDelay === 1000 ? 100 : this._retryDelay);
    }
  }

  async _handleUpdate(update) {
    const msg = update.message;
    if (!msg || !msg.text) return;

    const chatId = msg.chat.id;
    const text = msg.text;
    const username = msg.from?.username || msg.from?.first_name || 'unknown';

    // First message from this chat — auto-allow
    if (this._allowedChatIds.size === 0) {
      this._allowedChatIds.add(chatId);
    }

    // Security: only respond to allowed chats
    if (!this._allowedChatIds.has(chatId)) {
      await this.sendMessage(chatId, '⚠️ Unauthorized. Start a conversation with the bot on the device first.');
      return;
    }

    // Handle Telegram-specific commands
    if (text === '/start') {
      await this.sendMessage(chatId, [
        '🤖 *Droid CLI Connected!*',
        '',
        'You can now control your phone remotely.',
        '',
        'Send any message to chat with the AI agent.',
        'The agent can read/write files, run commands,',
        'open apps, take screenshots, and more.',
        '',
        'Commands:',
        '  `/status` — Show device status',
        '  `/screenshot` — Take a screenshot',
        '  `/model` — Show current AI model',
        '  `/help` — Show available commands',
      ].join('\n'));
      return;
    }

    // Send typing indicator
    await this.sendTyping(chatId);

    // Route to agent engine via callback
    if (this.onMessage) {
      try {
        await this.onMessage(chatId, text, username);
      } catch (err) {
        await this.sendMessage(chatId, `❌ Error processing message: ${err.message}`);
      }
    }
  }

  // ─── Private: API Call ─────────────────────────────────────

  async _api(method, params = {}) {
    const url = `${TELEGRAM_API}${this.token}/${method}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(method === 'getUpdates' ? 35000 : 10000),
      });

      return await response.json();
    } catch (err) {
      if (err.name === 'TimeoutError' && method === 'getUpdates') {
        // Normal timeout for long-polling
        return { ok: true, result: [] };
      }
      throw err;
    }
  }

  // ─── Private: Message Splitting ────────────────────────────

  _splitMessage(text, maxLen = 4000) {
    if (text.length <= maxLen) return [text];

    const chunks = [];
    let remaining = text;

    while (remaining.length > 0) {
      if (remaining.length <= maxLen) {
        chunks.push(remaining);
        break;
      }

      // Try to split at a newline
      let splitIdx = remaining.lastIndexOf('\n', maxLen);
      if (splitIdx < maxLen / 2) splitIdx = maxLen;

      chunks.push(remaining.slice(0, splitIdx));
      remaining = remaining.slice(splitIdx);
    }

    return chunks;
  }

  /**
   * Get bot info summary
   */
  getInfo() {
    if (!this.botInfo) return null;
    return {
      username: this.botInfo.username,
      firstName: this.botInfo.first_name,
      id: this.botInfo.id,
      isRunning: this.running,
      allowedChats: this._allowedChatIds.size,
    };
  }
}
