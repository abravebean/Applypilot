/** What runs when Claude starts the add-on. `__SITE__` is the site it was built for (pack.ts). */
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { JobSource } from './jobs.ts';
import { makeServer } from './server.ts';

declare const __SITE__: string;

const source = new JobSource(__SITE__);
// Standard output belongs to the protocol: problems go to the log.
serveStdio(() => makeServer(source), { onerror: (e) => console.error(e.message) });
