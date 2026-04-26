import React, { useState } from 'react';
import { Box, Text } from 'ink';
import Chat from './Chat.jsx';
import ModelPicker from './ModelPicker.jsx';

const VERSION = '2.0.0';

export default function App() {
  const [view, setView] = useState('chat'); // 'chat' | 'model-picker'
  const [modelPickerData, setModelPickerData] = useState(null);

  const openModelPicker = (data) => {
    setModelPickerData(data);
    setView('model-picker');
  };

  const closeModelPicker = () => {
    setView('chat');
    setModelPickerData(null);
  };

  if (view === 'model-picker' && modelPickerData) {
    return (
      <Box flexDirection="column" width="100%" height="100%">
        <ModelPicker
          currentModel={modelPickerData.currentModel}
          allModels={modelPickerData.allModels}
          onSelect={(modelId) => {
            if (modelPickerData.onSelect) modelPickerData.onSelect(modelId);
            closeModelPicker();
          }}
          onCancel={closeModelPicker}
        />
      </Box>
    );
  }

  return (
    <Box flexDirection="column" width="100%" height="100%">
      {/* ─── Header ─────────────────────────────────── */}
      <Box
        borderStyle="round"
        borderColor="cyan"
        paddingX={2}
        justifyContent="space-between"
        marginX={1}
      >
        <Box>
          <Text bold color="cyan">🤖 Droid CLI </Text>
          <Text color="gray">v{VERSION}</Text>
        </Box>
        <Box>
          <Text color="gray">Powered by </Text>
          <Text bold color="magenta">Puter AI</Text>
        </Box>
      </Box>

      {/* ─── Chat Area ──────────────────────────────── */}
      <Chat onOpenModelPicker={openModelPicker} />

      {/* ─── Footer ─────────────────────────────────── */}
      <Box paddingX={2} justifyContent="center">
        <Text color="gray" dimColor>Type /help for commands • /model to switch AI • /exit to quit</Text>
      </Box>
    </Box>
  );
}
