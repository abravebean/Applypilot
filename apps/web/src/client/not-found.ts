/** A job's own page is gone once the job closes. Its address still names the job, and /job/ says what became of it. */
import { SITE_JOB_ID } from '../packs.ts';

const at = /^(.*\/)j\/([^/]+)\/?$/.exec(location.pathname);
if (at && SITE_JOB_ID.test(at[2]!)) location.replace(`${at[1]}job/?id=${at[2]}`);
