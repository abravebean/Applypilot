import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LedgerEntry, LedgerStore } from '@applypilot/core/apply/ledger.ts';

/**
 * The application ledger as one JSON file per application, written atomically (temp file + rename), so a crash
 * mid-write leaves the previous state rather than a half-written one.
 */
export class FileLedger implements LedgerStore {
  private readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true });
  }

  private path(id: string): string {
    if (!/^app_[0-9a-f]+$/.test(id)) throw new Error(`Not an application id: ${id}`);
    return join(this.dir, `${id}.json`);
  }

  async get(id: string): Promise<LedgerEntry | null> {
    try {
      return JSON.parse(readFileSync(this.path(id), 'utf8')) as LedgerEntry;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err; // a corrupt entry must stop the run, not read as "never applied"
    }
  }

  async put(entry: LedgerEntry): Promise<void> {
    const path = this.path(entry.applicationId);
    const tmp = `${path}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(entry, null, 2)}\n`);
    renameSync(tmp, path);
  }

  all(): LedgerEntry[] {
    return readdirSync(this.dir)
      .filter((f) => /^app_[0-9a-f]+\.json$/.test(f))
      .map((f) => JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as LedgerEntry);
  }
}
