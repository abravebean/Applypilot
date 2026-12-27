import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import { describe, expect, it } from 'vitest';
import { boardOfCompany, boardPage, logoUrl, sniff } from '../scripts/fetch-logos.ts';
import { packLogos, readLogos } from '../src/logo-pack.ts';
import { logoBadge } from '../src/render.ts';

describe('company logos', () => {
  it('reads the board page of systems that show a logo, and no others', () => {
    expect(boardPage('greenhouse:astranis')).toBe('https://job-boards.greenhouse.io/astranis');
    expect(boardPage('lever:palantir')).toBe('https://jobs.lever.co/palantir');
    expect(boardPage('ashby:ramp')).toBe('https://jobs.ashbyhq.com/ramp');
    expect(boardPage('workday:acme')).toBeNull();
  });

  it('looks for a logo on one board per company with a job on the site', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'logos-'));
    mkdirSync(join(dir, 'boards'));
    const job = (board: string, company: string, more: object = {}) => ({ id: `${board}:1`, board, company, title: 'Cook', locations: ['Reno, NV'], description: '', firstSeen: '2026-12-20', lastSeen: '2026-12-26', postedAt: '2026-12-20', firstSeenIsNew: true, ...more });
    const save = (key: string, jobs: object[]) => writeFileSync(join(dir, 'boards', `${key.replace(':', '_')}.json`), JSON.stringify({ key, jobs }));
    save('ashby:oakline', [job('ashby:oakline', 'Oakline')]);
    save('greenhouse:oakline2', [job('greenhouse:oakline2', 'Oakline')]);
    save('lever:gone', [job('lever:gone', 'Gone Inc', { lastSeen: '2026-11-01' })]);
    save('workday:birch', [job('workday:birch', 'Birch')]);
    expect([...(await boardOfCompany(new FileStore(dir), '2026-12-26'))]).toEqual([['Oakline', 'ashby:oakline']]);
  });

  it("finds the company's logo, never the job board's own", () => {
    const lever = '<img alt="Lever logo" src="/img/lever-logo.svg"><img alt="Palantir Technologies logo" src="https://cdn.example/p.png">';
    expect(logoUrl(lever, 'https://jobs.lever.co/palantir')).toBe('https://cdn.example/p.png');
    expect(logoUrl('<img src="https://cdn.example/a.jpg?1" alt="Astranis Logo">', 'https://job-boards.greenhouse.io/astranis')).toBe('https://cdn.example/a.jpg?1');
    expect(logoUrl('{"logoSquareImageUrl":"https://app.ashbyhq.com/api/images/x.png"}', 'https://jobs.ashbyhq.com/ramp')).toBe('https://app.ashbyhq.com/api/images/x.png');
    expect(logoUrl('<img alt="Team photo" src="https://cdn.example/t.jpg">', 'https://jobs.lever.co/x')).toBeNull();
    expect(logoUrl('<img alt="Acme logo" src="http://insecure.example/a.png">', 'https://jobs.lever.co/x')).toBeNull();
  });

  it('keeps every logo in one file, and reads each back', () => {
    const files = [['a.png', Uint8Array.of(1, 2, 3)], ['é.png', Uint8Array.of()], ['b.png', Uint8Array.of(9)]] as const;
    const back = readLogos(packLogos(files) as Uint8Array<ArrayBuffer>);
    expect([...back].map(([n, b]) => [n, [...b]])).toEqual([['a.png', [1, 2, 3]], ['é.png', []], ['b.png', [9]]]);
  });

  it('tells image types from their bytes', () => {
    expect(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('png');
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(sniff(Buffer.from('<svg onload="x()">'))).toBeUndefined();
  });

  it('shows the logo on plain lists but never on rows ranked by the resume', () => {
    const j = { company: 'Astranis', logo: '0123456789abcdef.png' };
    expect(logoBadge(j, '/')).toContain('<img src="/logos/0123456789abcdef.png"');
    expect(logoBadge(j, '/', false)).not.toContain('<img');
    expect(logoBadge(j, '/', false)).toContain('data-logo="0123456789abcdef.png"'); // for fillLogos
    expect(logoBadge({ company: 'Acme Corp' }, '/')).toContain('>AC<');
  });
});
