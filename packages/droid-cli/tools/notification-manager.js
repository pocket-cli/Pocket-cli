/**
 * Notification Manager — Unified notification system for Droid CLI.
 *
 * Supports:
 *   - Android push notifications via Termux API (termux-notification)
 *   - Telegram push notifications via connected bot
 *   - Background task completion alerts
 *   - Scheduled reminders
 */

import { execSync } from 'child_process';

function isTermux() {
  return process.env.PREFIX?.includes('com.termux') || process.env.TERMUX_VERSION;
}

function shell(cmd, timeout = 5000) {
  try {
    return execSync(cmd, { encoding: 'utf-8', timeout }).trim();
  } catch (e) {
    return `Error: ${e.message}`;
  }
}

export class NotificationManager {
  constructor() {
    this._notificationId = 0;
    this._telegramBot = null;
    this._telegramChatId = null;
    this._watchers = new Map(); // taskId -> watcher
  }

  /**
   * Link a Telegram bot for push notifications
   */
  setTelegramBot(bot, chatId) {
    this._telegramBot = bot;
    this._telegramChatId = chatId;
  }

  /**
   * Send a notification — auto-detects the best channel
   */
  async notify(title, body, options = {}) {
    const results = [];

    // 1. Try Termux notification (Android)
    if (isTermux()) {
      const id = options.id || `droid-${++this._notificationId}`;
      let cmd = `termux-notification --id "${id}" --title "${this._escape(title)}" --content "${this._escape(body)}"`;

      if (options.priority === 'high') cmd += ' --priority high';
      if (options.vibrate) cmd += ' --vibrate 200,100,200';
      if (options.sound) cmd += ' --sound';
      if (options.ongoing) cmd += ' --ongoing';
      if (options.action) cmd += ` --action "${this._escape(options.action)}"`;
      if (options.button1) cmd += ` --button1 "${this._escape(options.button1.label)}" --button1-action "${this._escape(options.button1.action)}"`;

      const result = shell(cmd);
      results.push({ channel: 'android', id, result });
    }

    // 2. Try Telegram notification
    if (this._telegramBot && this._telegramChatId) {
      try {
        const emoji = options.emoji || '🔔';
        await this._telegramBot.sendMessage(
          this._telegramChatId,
          `${emoji} *${title}*\n\n${body}`
        );
        results.push({ channel: 'telegram', sent: true });
      } catch (err) {
        results.push({ channel: 'telegram', error: err.message });
      }
    }

    // 3. Fallback: console log if no channels available
    if (results.length === 0) {
      results.push({ channel: 'console', message: `[${title}] ${body}` });
    }

    return results;
  }

  /**
   * Dismiss an Android notification by ID
   */
  dismiss(notificationId) {
    if (!isTermux()) return 'Not on Android';
    return shell(`termux-notification-remove "${notificationId}"`);
  }

  /**
   * Watch a background task and notify on completion
   */
  watchTask(taskId, label, checkFn, intervalMs = 3000) {
    const watcher = setInterval(async () => {
      try {
        const result = await checkFn();
        if (result.done) {
          clearInterval(watcher);
          this._watchers.delete(taskId);
          await this.notify(
            `✅ Task Complete: ${label}`,
            result.message || 'The background task has finished.',
            { priority: 'high', vibrate: true, emoji: '✅' }
          );
        }
      } catch {
        // Task check failed, keep watching
      }
    }, intervalMs);

    this._watchers.set(taskId, watcher);
    return taskId;
  }

  /**
   * Stop watching a task
   */
  unwatchTask(taskId) {
    const watcher = this._watchers.get(taskId);
    if (watcher) {
      clearInterval(watcher);
      this._watchers.delete(taskId);
      return true;
    }
    return false;
  }

  /**
   * Schedule a one-time notification
   */
  scheduleNotification(title, body, delayMs, options = {}) {
    const timerId = setTimeout(async () => {
      await this.notify(title, body, { ...options, emoji: '⏰' });
    }, delayMs);

    return { timerId, scheduledFor: new Date(Date.now() + delayMs).toISOString() };
  }

  /**
   * Get active watcher count
   */
  getStatus() {
    return {
      activeWatchers: this._watchers.size,
      hasTelegram: !!(this._telegramBot && this._telegramChatId),
      hasTermux: isTermux(),
    };
  }

  _escape(str) {
    return str.replace(/"/g, '\\"').replace(/\n/g, '\\n');
  }
}
