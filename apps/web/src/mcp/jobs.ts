/**
 * The site's own files, read by the add-on for Claude on the person's computer: the same job list every visitor
 * downloads, so what someone searches for is worked out there and never reaches the site.
 */
import { readCities, cityOfZip, type CityFile, type Spot } from '../near.ts';
import { decodeIndex, fetchAgain, fromPack, LIST_FILES, packOf, readColumns, type Job } from '../shared.ts';
import { wholeJob } from '../same-text.ts';
import type { TypicalPay } from '../typical-pay.ts';

/** What a job's own file adds to its row (build.ts `jobFile`). */
export interface FullJob extends Job {
  textOf?: string;
  locations?: string[];
  description: string;
  url: string;
  form?: string;
  /** Its job system is offline right now. */
  down?: boolean;
  lastSeen?: string;
  typical?: TypicalPay;
}
export interface JobList {
  day: string;
  jobs: Job[];
  /** Every city a listed job names. */
  places: ReadonlySet<string>;
}

const MINUTE = 60_000;
/** How long the list is trusted before asking whether a newer one is out (the boards are read about twice a day). */
export const LOOK_AGAIN = 30 * MINUTE;
/** The list takes some 700 MB of memory: it is let go when nobody has asked for this long. */
export const LET_GO = 10 * MINUTE;

export class JobSource {
  private list: JobList | null = null;
  private version = '';
  private lookedAt = 0;
  private reading: Promise<JobList> | null = null;
  private idle: NodeJS.Timeout | undefined;
  private readonly small = new Map<string, Promise<CityFile>>();
  private spots: Map<string, Spot> | null = null;
  readonly base: string;
  private readonly now: () => number;

  /** `base` ends in a slash. */
  constructor(base: string, now: () => number = Date.now) {
    this.base = base;
    this.now = now;
  }

  private async get(file: string, v: string): Promise<Response> {
    const res = await fetchAgain(`${this.base}${file}${v && `?v=${v}`}`, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new Error(`${file} answered ${res.status}`);
    return res;
  }

  /** The version of the data the site has now, or '' when it doesn't say. */
  private async currentVersion(): Promise<string> {
    const stats = (await (await this.get('data/stats.json', '')).json()) as { data?: unknown };
    return typeof stats.data === 'string' && /^[0-9a-f]+$/.test(stats.data) ? stats.data : '';
  }

  /** Every open job in the US or remote. Many questions at once wait for one download. */
  jobs(): Promise<JobList> {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => (this.list = null), LET_GO);
    this.idle.unref();
    if (this.list && this.now() - this.lookedAt < LOOK_AGAIN) return Promise.resolve(this.list);
    this.reading ??= this.read().finally(() => (this.reading = null));
    return this.reading;
  }

  private async read(): Promise<JobList> {
    const had = this.list;
    try {
      const version = await this.currentVersion();
      if (!had || !version || version !== this.version) {
        const files = await Promise.all(LIST_FILES.map(async (f) => readColumns(await this.get(f, version))));
        // Installed copies outlive the site's code: say so rather than show jobs read wrongly.
        if (files.some((f) => f.v !== 2)) throw new Error('This add-on is out of date.');
        const byId = new Map(files.flatMap((f) => decodeIndex(f)).map((j) => [j.id, j]));
        this.list = { day: files[0]!.day, jobs: [...byId.values()], places: new Set(files.flatMap((f) => f.places)) };
        this.version = version;
      }
    } catch (e) {
      if (!had) throw e; // an older list is better than none, and its day is in every answer
      this.list = had;
    }
    this.lookedAt = this.now();
    return this.list!;
  }

  private file(name: string): Promise<CityFile> {
    let file = this.small.get(name);
    if (!file) {
      file = this.get(name, this.version).then((r) => r.json() as Promise<CityFile>);
      this.small.set(name, file);
      file.catch(() => this.small.delete(name));
    }
    return file;
  }
  /** Where US cities are, for distances. */
  async cities(): Promise<Map<string, Spot>> {
    return (this.spots ??= readCities(await this.file('data/cities.js')));
  }
  /** "75201" → "Dallas, TX"; '' for a ZIP code that isn't used. */
  async cityOf(zip: string): Promise<string> {
    const at = cityOfZip(await this.file('data/zips.js'), zip);
    return at ? `${at[0]}, ${at[1]}` : '';
  }

  /** One job with its full text, or null when it is no longer listed. Asks for a file a few dozen jobs share. */
  async job(id: string): Promise<FullJob | null> {
    const read = async (id: string, v: string) => {
      const res = await fetchAgain(`${this.base}${packOf(id)}${v && `?v=${v}`}`, { signal: AbortSignal.timeout(30_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`the job's file answered ${res.status}`);
      return fromPack<FullJob>(res, id);
    };
    // A copy kept on the way can be older than the list: ask for this version before calling a job closed.
    const newest = () => this.version || String(this.now());
    return wholeJob((await read(id, '')) ?? (await read(id, newest())), (other, fresh) => read(other, fresh ? newest() : ''));
  }
}
