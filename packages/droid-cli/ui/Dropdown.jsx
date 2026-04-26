import React from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';

const COMMANDS = [
  { label: '  /help          Show available commands', value: '/help' },
  { label: '  /clear         Clear chat history', value: '/clear' },
  { label: '  /status        Show auth & usage info', value: '/status' },
  { label: '  /model         Open model picker', value: '/model' },
  { label: '  /models        List all AI models', value: '/models' },
  { label: '  /tools         List all loaded tools', value: '/tools' },
  { label: '  /telegram      Connect Telegram bot', value: '/telegram' },
  { label: '  /mcp           Show MCP server status', value: '/mcp' },
  { label: '  /notify        Send a test notification', value: '/notify' },
  { label: '  /login         Sign in with Puter', value: '/login' },
  { label: '  /logout        Sign out', value: '/logout' },
  { label: '  /voice         Toggle voice mode (Termux)', value: '/voice' },
  { label: '  /exit          Quit Droid CLI', value: '/exit' },
];

export default function Dropdown({ onSelect, query }) {
  const filtered = COMMANDS.filter(cmd =>
    cmd.value.toLowerCase().startsWith(`/${query.toLowerCase()}`)
  );

  if (filtered.length === 0) {
    return <Text color="gray" dimColor>No matching commands</Text>;
  }

  return (
    <Box flexDirection="column">
      <Text bold color="cyan"> Commands</Text>
      <SelectInput
        items={filtered}
        onSelect={onSelect}
        indicatorComponent={({ isSelected }) => (
          <Text color="cyan">{isSelected ? ' ❯ ' : '   '}</Text>
        )}
        itemComponent={({ isSelected, label }) => (
          <Text color={isSelected ? 'cyan' : 'white'} bold={isSelected}>
            {label}
          </Text>
        )}
      />
    </Box>
  );
}
