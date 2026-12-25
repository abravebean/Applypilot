import { Worker } from 'node:worker_threads';

/**
 * Hands the parts of one job to worker threads, a part at a time, and gives the answers back in the parts' order.
 * `ask` makes a part's message only when a worker is free for it, so only a few parts are copied at once.
 */
export async function inWorkers<Q, A>(file: URL, parts: number, threads: number, ask: (part: number) => Q): Promise<A[]> {
  const answers: A[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(threads, parts) }, async () => {
      const worker = new Worker(file);
      try {
        while (next < parts) {
          const n = next++;
          answers[n] = await new Promise<A>((done, failed) => {
            worker.once('message', done).once('error', failed);
            worker.postMessage(ask(n));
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
