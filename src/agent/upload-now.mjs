import {fileURLToPath} from 'node:url';

// Use the same config and checkpoints as the installed workstation agent.
process.argv = [process.execPath, fileURLToPath(new URL('./src/worker.mjs', import.meta.url)),
  fileURLToPath(new URL('./worker.json', import.meta.url)), '--once'];
await import('./src/worker.mjs');
