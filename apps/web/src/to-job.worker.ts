import { parentPort } from 'node:worker_threads';
import type { IndexedJob } from '@applypilot/crawler/src/types.ts';
import { toJob } from './to-job.ts';

parentPort!.on('message', ({ raws, day }: { raws: IndexedJob[]; day: string }) => parentPort!.postMessage(raws.map((r) => toJob(r, day))));
