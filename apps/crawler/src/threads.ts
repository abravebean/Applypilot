import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

/**
 * Hands out `count` numbered pieces of work to threads that run `file`, and gives the answers back in the pieces' order.
 * `piece` is asked for only when a thread is free, so only a small part of the data is copied at once.
 */
export async function inThreads<In, Out>(file: URL, count: number, piece: (n: number) => In, threads = availableParallelism()): Promise<Out[]> {
  const answers: Out[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(threads, count) }, async () => {
      const worker = new Worker(file);
      try {
        while (next < count) {
          const n = next++;
          answers[n] = await new Promise<Out>((done, failed) => {
            worker.once('message', done).once('error', failed);
            worker.postMessage(piece(n));
          });
          worker.removeAllListeners('error');
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
  return answers;
}
