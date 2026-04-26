/**
 * Puter Cloud Storage Tools — Free cloud file storage via Puter.
 *
 * The AI agent can read/write files to Puter's cloud, separate
 * from the local filesystem. Great for backups, sharing, and
 * cross-device sync.
 */

import { initPuter } from './auth.js';

export const puterStorageTools = [
  {
    name: 'cloud_write',
    description: 'Write/upload a file to Puter cloud storage. Creates parent dirs automatically.',
    parameters: {
      path: { type: 'string', description: 'Cloud file path (e.g. /documents/notes.txt)' },
      content: { type: 'string', description: 'Text content to write' },
    },
    async execute({ path: cloudPath, content }) {
      const { puter } = initPuter();
      try {
        await puter.fs.write(cloudPath, content);
        return `✅ Written to cloud: ${cloudPath}`;
      } catch (e) {
        return `Error writing to cloud: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_read',
    description: 'Read a file from Puter cloud storage.',
    parameters: {
      path: { type: 'string', description: 'Cloud file path to read' },
    },
    async execute({ path: cloudPath }) {
      const { puter } = initPuter();
      try {
        const content = await puter.fs.read(cloudPath);
        const text = typeof content === 'string' ? content :
          (content instanceof Blob ? await content.text() :
          Buffer.isBuffer(content) ? content.toString('utf-8') :
          JSON.stringify(content));
        return text.length > 8000
          ? text.slice(0, 8000) + `\n\n[Truncated — ${text.length} chars total]`
          : text;
      } catch (e) {
        return `Error reading from cloud: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_list',
    description: 'List files and folders in a Puter cloud directory.',
    parameters: {
      path: { type: 'string', description: 'Cloud directory path (default: /)' },
    },
    async execute({ path: cloudPath = '/' }) {
      const { puter } = initPuter();
      try {
        const items = await puter.fs.readdir(cloudPath);
        if (!items || items.length === 0) return 'Directory is empty.';

        return items.map(item => {
          const icon = item.is_dir ? '📁' : '📄';
          const size = item.size ? ` (${formatBytes(item.size)})` : '';
          return `${icon} ${item.name}${size}`;
        }).join('\n');
      } catch (e) {
        return `Error listing cloud directory: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_mkdir',
    description: 'Create a directory in Puter cloud storage.',
    parameters: {
      path: { type: 'string', description: 'Cloud directory path to create' },
    },
    async execute({ path: cloudPath }) {
      const { puter } = initPuter();
      try {
        await puter.fs.mkdir(cloudPath);
        return `✅ Directory created: ${cloudPath}`;
      } catch (e) {
        return `Error creating directory: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_delete',
    description: 'Delete a file or directory from Puter cloud storage. Use with caution!',
    parameters: {
      path: { type: 'string', description: 'Cloud path to delete' },
    },
    async execute({ path: cloudPath }) {
      const { puter } = initPuter();
      try {
        await puter.fs.delete(cloudPath);
        return `✅ Deleted from cloud: ${cloudPath}`;
      } catch (e) {
        return `Error deleting from cloud: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_stat',
    description: 'Get metadata (size, modified date) for a cloud file.',
    parameters: {
      path: { type: 'string', description: 'Cloud file path' },
    },
    async execute({ path: cloudPath }) {
      const { puter } = initPuter();
      try {
        const stat = await puter.fs.stat(cloudPath);
        return [
          `📄 ${stat.name || cloudPath}`,
          `   Type: ${stat.is_dir ? 'Directory' : 'File'}`,
          stat.size ? `   Size: ${formatBytes(stat.size)}` : null,
          stat.modified ? `   Modified: ${new Date(stat.modified).toLocaleString()}` : null,
          stat.created ? `   Created: ${new Date(stat.created).toLocaleString()}` : null,
        ].filter(Boolean).join('\n');
      } catch (e) {
        return `Error getting stat: ${e.message}`;
      }
    },
  },

  {
    name: 'cloud_share_link',
    description: 'Get a public read URL for a cloud file (for sharing).',
    parameters: {
      path: { type: 'string', description: 'Cloud file path' },
    },
    async execute({ path: cloudPath }) {
      const { puter } = initPuter();
      try {
        const url = await puter.fs.getReadURL(cloudPath);
        return `🔗 Public URL: ${url}`;
      } catch (e) {
        return `Error getting share link: ${e.message}`;
      }
    },
  },
];

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
