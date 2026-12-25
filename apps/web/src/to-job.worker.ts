import { parentPort } from 'node:worker_threads';
import { readBatch } from './to-job.ts';

parentPort!.on('message', (m: Parameters<typeof readBatch>) => parentPort!.postMessage(readBatch(...m)));
