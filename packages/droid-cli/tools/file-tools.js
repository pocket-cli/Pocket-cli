/**
 * File Tools — Read, write, search, and list files on the device.
 * These tools are injected into the AI agent's tool context so it
 * can interact with the local filesystem on behalf of the user.
 */

import fs from 'fs-extra';
import path from 'path';
import { execSync } from 'child_process';

export const fileTools = [
  {
    name: 'read_file',
    description: 'Read the contents of a file at the given path. Returns the file text.',
    parameters: { path: { type: 'string', description: 'Absolute or relative file path' } },
    async execute({ path: filePath }) {
      const resolved = path.resolve(filePath);
      if (!await fs.pathExists(resolved)) return `Error: File not found — ${resolved}`;
      const content = await fs.readFile(resolved, 'utf-8');
      return content.length > 8000
        ? content.slice(0, 8000) + `\n\n[Truncated — ${content.length} chars total]`
        : content;
    },
  },

  {
    name: 'write_file',
    description: 'Write content to a file. Creates parent directories if needed.',
    parameters: {
      path: { type: 'string', description: 'File path' },
      content: { type: 'string', description: 'Content to write' },
    },
    async execute({ path: filePath, content }) {
      const resolved = path.resolve(filePath);
      await fs.ensureDir(path.dirname(resolved));
      await fs.writeFile(resolved, content, 'utf-8');
      return `File written successfully — ${resolved}`;
    },
  },

  {
    name: 'list_directory',
    description: 'List files and folders inside a directory.',
    parameters: { path: { type: 'string', description: 'Directory path' } },
    async execute({ path: dirPath }) {
      const resolved = path.resolve(dirPath || '.');
      if (!await fs.pathExists(resolved)) return `Error: Directory not found — ${resolved}`;
      const entries = await fs.readdir(resolved, { withFileTypes: true });
      return entries
        .map(e => `${e.isDirectory() ? '📁' : '📄'} ${e.name}`)
        .join('\n');
    },
  },

  {
    name: 'search_files',
    description: 'Search for a text pattern across files in a directory (recursive grep).',
    parameters: {
      pattern: { type: 'string', description: 'Search pattern (string or regex)' },
      directory: { type: 'string', description: 'Root directory to search' },
    },
    async execute({ pattern, directory }) {
      const dir = path.resolve(directory || '.');
      try {
        // Use grep on Termux / iSH, findstr on Windows
        const isWindows = process.platform === 'win32';
        const cmd = isWindows
          ? `findstr /S /I /N "${pattern}" "${dir}\\*"`
          : `grep -rn "${pattern}" "${dir}" --include="*" 2>/dev/null | head -50`;
        const result = execSync(cmd, { encoding: 'utf-8', timeout: 10000 });
        return result || 'No matches found.';
      } catch {
        return 'No matches found.';
      }
    },
  },

  {
    name: 'run_command',
    description: 'Execute a shell command and return stdout. Use with caution.',
    parameters: { command: { type: 'string', description: 'Shell command to run' } },
    async execute({ command }) {
      try {
        const result = execSync(command, { encoding: 'utf-8', timeout: 30000, maxBuffer: 1024 * 512 });
        return result.length > 5000
          ? result.slice(0, 5000) + '\n\n[Truncated]'
          : result || '(command completed with no output)';
      } catch (error) {
        return `Command failed: ${error.message}`;
      }
    },
  },
];
