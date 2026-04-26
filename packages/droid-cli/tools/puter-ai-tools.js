/**
 * Puter AI Tools — Extended AI capabilities beyond chat.
 *
 * txt2img     → Generate images from text prompts
 * img2txt     → Describe/analyze images using AI vision
 * txt2speech  → Convert text to spoken audio
 * speech2txt  → Transcribe audio to text
 * list_models → List available AI models
 */

import { initPuter } from './auth.js';
import fs from 'fs-extra';
import path from 'path';
import os from 'os';

const DROID_DIR = path.join(os.homedir(), '.droid');

export const puterAiTools = [
  {
    name: 'generate_image',
    description: 'Generate an image from a text prompt using AI (txt2img). Returns the saved file path.',
    parameters: {
      prompt: { type: 'string', description: 'Description of the image to generate' },
      filename: { type: 'string', description: 'Output filename (e.g. robot.png). Saved to ~/.droid/images/' },
    },
    async execute({ prompt, filename = 'generated.png' }) {
      const { puter } = initPuter();
      try {
        const result = await puter.ai.txt2img(prompt);
        // Result is typically a Blob or base64 data
        const outDir = path.join(DROID_DIR, 'images');
        await fs.ensureDir(outDir);
        const outPath = path.join(outDir, filename);

        if (result instanceof Blob || result?.arrayBuffer) {
          const buffer = Buffer.from(await result.arrayBuffer());
          await fs.writeFile(outPath, buffer);
        } else if (typeof result === 'string' && result.startsWith('data:')) {
          // base64 data URI
          const base64 = result.split(',')[1];
          await fs.writeFile(outPath, Buffer.from(base64, 'base64'));
        } else if (Buffer.isBuffer(result)) {
          await fs.writeFile(outPath, result);
        } else {
          return `Image generated but could not save. Raw type: ${typeof result}`;
        }

        return `✅ Image saved to ${outPath}`;
      } catch (e) {
        return `Error generating image: ${e.message}`;
      }
    },
  },

  {
    name: 'analyze_image',
    description: 'Analyze/describe an image using AI vision (img2txt). Provide a local file path.',
    parameters: {
      path: { type: 'string', description: 'Path to the image file to analyze' },
      question: { type: 'string', description: 'Optional question about the image (default: "Describe this image")' },
    },
    async execute({ path: imagePath, question = 'Describe this image in detail.' }) {
      const { puter } = initPuter();
      const resolved = path.resolve(imagePath);
      if (!await fs.pathExists(resolved)) return `Error: File not found — ${resolved}`;

      try {
        const imageBuffer = await fs.readFile(resolved);
        const base64 = imageBuffer.toString('base64');
        const mimeType = resolved.endsWith('.png') ? 'image/png' : 'image/jpeg';
        const dataUri = `data:${mimeType};base64,${base64}`;

        const result = await puter.ai.img2txt(dataUri, question);
        return typeof result === 'string' ? result : (result?.text || result?.message?.content || JSON.stringify(result));
      } catch (e) {
        return `Error analyzing image: ${e.message}`;
      }
    },
  },

  {
    name: 'text_to_speech',
    description: 'Convert text to spoken audio using Puter AI TTS. Saves an audio file.',
    parameters: {
      text: { type: 'string', description: 'Text to speak' },
      filename: { type: 'string', description: 'Output filename (e.g. speech.mp3)' },
    },
    async execute({ text, filename = 'speech.mp3' }) {
      const { puter } = initPuter();
      try {
        const result = await puter.ai.txt2speech(text);
        const outDir = path.join(DROID_DIR, 'audio');
        await fs.ensureDir(outDir);
        const outPath = path.join(outDir, filename);

        if (result instanceof Blob || result?.arrayBuffer) {
          const buffer = Buffer.from(await result.arrayBuffer());
          await fs.writeFile(outPath, buffer);
        } else if (Buffer.isBuffer(result)) {
          await fs.writeFile(outPath, result);
        } else {
          return `Audio generated but could not determine format. Type: ${typeof result}`;
        }

        return `✅ Audio saved to ${outPath}`;
      } catch (e) {
        return `Error in text-to-speech: ${e.message}`;
      }
    },
  },

  {
    name: 'speech_to_text',
    description: 'Transcribe an audio file to text using AI.',
    parameters: {
      path: { type: 'string', description: 'Path to audio file (mp3, wav, etc.)' },
    },
    async execute({ path: audioPath }) {
      const { puter } = initPuter();
      const resolved = path.resolve(audioPath);
      if (!await fs.pathExists(resolved)) return `Error: File not found — ${resolved}`;

      try {
        const audioBuffer = await fs.readFile(resolved);
        const result = await puter.ai.speech2txt(audioBuffer);
        return typeof result === 'string' ? result : (result?.text || JSON.stringify(result));
      } catch (e) {
        return `Error transcribing audio: ${e.message}`;
      }
    },
  },

  {
    name: 'list_ai_models',
    description: 'List all available AI models from Puter. Shows model names and providers.',
    parameters: {},
    async execute() {
      const { puter } = initPuter();
      try {
        const models = await puter.ai.listModels();
        if (Array.isArray(models)) {
          const formatted = models.slice(0, 30).map(m => {
            const name = m.id || m.name || m;
            const provider = m.provider || '';
            return `  • ${name}${provider ? ` (${provider})` : ''}`;
          }).join('\n');
          return `Available models (${models.length} total):\n${formatted}${models.length > 30 ? '\n  ... and more' : ''}`;
        }
        return JSON.stringify(models, null, 2);
      } catch (e) {
        return `Error listing models: ${e.message}`;
      }
    },
  },
];
