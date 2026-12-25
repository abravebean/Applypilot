import { chmodSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * What the runner saves (screenshots of filled forms, the values typed, the record of applications) is for the person
 * only: new files are closed to other accounts on the computer, and so is the folder earlier runs wrote to.
 * Only ever narrows. Windows has no such modes.
 */
export function ownerOnly(home = join(homedir(), '.applypilot')): void {
  if (process.platform === 'win32') return;
  process.umask(0o077);
  try {
    const mode = statSync(home).mode & 0o777;
    if (mode & 0o077) chmodSync(home, mode & 0o700);
  } catch {
    // Not there yet, or not ours to change.
  }
}
