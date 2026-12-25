import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import type { RunLogRow } from '@applypilot/core/apply/run-log.ts';
import { ownerOnly } from './owner-only.ts';
import { approverKeyPath, defaultApprovalsDir, generateApproverKey, signApproval, writeToken } from './approvals.ts';

/**
 * Kevin's approval step, run by hand in a terminal on his own computer.
 *
 *   node src/approve-cli.ts keygen                       one time: makes the passphrase-protected key
 *   node src/approve-cli.ts <batch folder | log.jsonl>   shows each dry run that is ready, asks y/N, signs
 *
 * It only works in an interactive terminal and asks for the passphrase every time, so a script, cron job or
 * agent can't approve anything: there is no flag or environment variable that skips the prompt.
 */

function requireTerminal(): void {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Approvals need you at an interactive terminal (no pipes, no scripts). Run this yourself.');
  }
}

/** Reads a line without echoing it. */
async function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  let value = '';
  try {
    return await new Promise<string>((resolve, reject) => {
      const onData = (buf: Buffer) => {
        for (const ch of buf.toString('utf8')) {
          if (ch === '\r' || ch === '\n') {
            stdin.off('data', onData);
            process.stdout.write('\n');
            return resolve(value);
          }
          if (ch === '\u0003') {
            stdin.off('data', onData);
            return reject(new Error('Cancelled'));
          }
          if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
          else value += ch;
        }
      };
      stdin.on('data', onData);
    });
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
  }
}

function readRows(target: string): RunLogRow[] {
  const file = existsSync(target) && statSync(target).isDirectory() ? join(target, 'log.jsonl') : target;
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as RunLogRow);
}

function show(row: RunLogRow): void {
  console.log(`\n${row.company} · ${row.title}`);
  console.log(`  ${row.url}`);
  console.log(`  screenshot: ${row.evidence.screenshot ?? '(none)'}`);
  for (const f of row.fields) console.log(`  ${f.label}${f.required ? ' *' : ''}\n      = ${f.value.replace(/\n/g, '\n        ')}   [${f.why}]`);
  for (const t of row.tone) console.log(`  ~ ${t}`);
}

async function main(): Promise<void> {
  ownerOnly();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { hours: { type: 'string', default: '24' }, out: { type: 'string', default: defaultApprovalsDir() } },
  });
  requireTerminal();
  if (positionals[0] === 'keygen') {
    const a = await askHidden('New approval passphrase (12+ characters): ');
    const b = await askHidden('Same passphrase again: ');
    if (a !== b) throw new Error('Passphrases did not match');
    const k = generateApproverKey(a);
    console.log(`Private key: ${k.keyPath} (encrypted; never copy it into the repo)\nPublic key:  ${k.pubPath}\n${k.publicKey}`);
    return;
  }
  if (!positionals.length) throw new Error('Usage: approve-cli.ts keygen | approve-cli.ts <batch folder or log.jsonl>...');
  if (!existsSync(approverKeyPath())) throw new Error(`No approver key at ${approverKeyPath()}. Run "approve-cli.ts keygen" first.`);
  const hours = Number(values.hours);
  const ready = positionals.flatMap(readRows).filter((r) => r.mode === 'dry' && r.outcome === 'ready' && r.evidence.valuesHash);
  if (!ready.length) {
    console.log('Nothing to approve: no dry runs in those logs finished with every required question answered.');
    return;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const chosen: RunLogRow[] = [];
  for (const row of ready) {
    show(row);
    if ((await rl.question('  Submit exactly this? Type "yes" to approve: ')).trim().toLowerCase() === 'yes') chosen.push(row);
  }
  rl.close();
  if (!chosen.length) return void console.log('Nothing approved.');
  const passphrase = await askHidden(`Passphrase to approve ${chosen.length} application(s) for ${hours}h: `);
  for (const row of chosen) {
    const token = signApproval({ applicationId: row.applicationId, valuesHash: row.evidence.valuesHash!, ttlHours: hours, passphrase });
    console.log(`approved  ${row.company} · ${row.title}  → ${writeToken(values.out, row.applicationId, token)}`);
  }
  console.log('\nA real run (node src/cli.ts apply ...) now submits only these, and only if the form fills exactly the same values.');
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
