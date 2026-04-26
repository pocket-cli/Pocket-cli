import React, { useState, useMemo } from 'react';
import { Box, Text, useInput } from 'ink';
import { CURATED_MODELS } from '../tools/agent-engine.js';

/**
 * ModelPicker — Full-screen categorized model selector.
 *
 * Features:
 *   - Grouped by category (Reasoning, Fast, Coding, Open Source)
 *   - Arrow key navigation
 *   - Enter to select, Escape to cancel
 *   - Shows current model highlighted
 */
export default function ModelPicker({ currentModel, onSelect, onCancel, allModels }) {
  // Deduplicate by ID for curated list
  const models = useMemo(() => {
    const seen = new Set();
    const list = (allModels && allModels.length > 0) ? allModels : CURATED_MODELS;
    return list.filter(m => {
      const id = m.id || m.name || m;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [allModels]);

  const [selectedIdx, setSelectedIdx] = useState(() => {
    const idx = models.findIndex(m => (m.id || m.name || m) === currentModel);
    return idx >= 0 ? idx : 0;
  });

  useInput((input, key) => {
    if (key.upArrow) {
      setSelectedIdx(prev => (prev > 0 ? prev - 1 : models.length - 1));
    } else if (key.downArrow) {
      setSelectedIdx(prev => (prev < models.length - 1 ? prev + 1 : 0));
    } else if (key.return) {
      const model = models[selectedIdx];
      onSelect(model.id || model.name || model);
    } else if (key.escape || input === 'q') {
      onCancel();
    }
  });

  // Group models by category
  const categories = useMemo(() => {
    const cats = new Map();
    let flatIdx = 0;
    for (const model of models) {
      const cat = model.category || '📦 Other';
      if (!cats.has(cat)) cats.set(cat, []);
      cats.get(cat).push({ ...model, _flatIdx: flatIdx++ });
    }
    return cats;
  }, [models]);

  return (
    <Box flexDirection="column" paddingX={1}>
      {/* Header */}
      <Box borderStyle="round" borderColor="cyan" paddingX={2} marginBottom={1} justifyContent="center">
        <Text bold color="cyan">🧠 Select AI Model</Text>
        <Text color="gray">  │  ↑↓ navigate  Enter select  Esc cancel</Text>
      </Box>

      {/* Current Model */}
      <Box paddingX={2} marginBottom={1}>
        <Text color="gray">Current: </Text>
        <Text bold color="green">{currentModel}</Text>
      </Box>

      {/* Model Categories */}
      {[...categories.entries()].map(([catName, catModels]) => (
        <Box key={catName} flexDirection="column" marginBottom={1}>
          <Box paddingX={1}>
            <Text bold color="yellow">{catName}</Text>
          </Box>
          {catModels.map((model) => {
            const isSelected = model._flatIdx === selectedIdx;
            const isCurrent = (model.id || model.name) === currentModel;
            const id = model.id || model.name || String(model);
            const provider = model.provider || '';
            const label = model.label || id;

            return (
              <Box key={`${catName}-${id}`} paddingX={2}>
                <Text color={isSelected ? 'cyan' : 'white'}>
                  {isSelected ? ' ❯ ' : '   '}
                </Text>
                <Text bold={isSelected} color={isSelected ? 'cyan' : isCurrent ? 'green' : 'white'}>
                  {label}
                </Text>
                {provider && (
                  <Text color="gray"> ({provider})</Text>
                )}
                {isCurrent && (
                  <Text color="green"> ✓</Text>
                )}
              </Box>
            );
          })}
        </Box>
      ))}

      {/* Footer hint */}
      <Box paddingX={2} marginTop={1}>
        <Text color="gray" dimColor>Use /models all to see 500+ available models from Puter</Text>
      </Box>
    </Box>
  );
}
