import { parentPort } from 'node:worker_threads';
import { readBoards } from './read-crawl.ts';

parentPort!.on('message', (m: Parameters<typeof readBoards>) => parentPort!.postMessage(readBoards(...m)));
