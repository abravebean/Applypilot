import { parentPort } from 'node:worker_threads';
import { FileStore, readBoards } from './store.ts';

parentPort!.on('message', async ({ dir, today, names }: { dir: string; today: string; names: string[] }) => parentPort!.postMessage(await readBoards(new FileStore(dir), today, names)));
