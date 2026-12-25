import { parentPort } from 'node:worker_threads';
import { readWords } from './own-words.ts';

parentPort!.on('message', (some: Parameters<typeof readWords>[0]) => parentPort!.postMessage(readWords(some)));
