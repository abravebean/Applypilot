import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FileStore } from '@applypilot/crawler/src/store.ts';
import type { Seed } from '@applypilot/crawler/src/types.ts';
import { describe, expect, it } from 'vitest';
import { boardOfCompany, boardPage, dropWrong, logoUrl, shrink, sniff } from '../scripts/fetch-logos.ts';
import { packLogos, readLogos } from '../src/logo-pack.ts';
import { logoBadge } from '../src/render.ts';

describe('company logos', () => {
  it('reads the board page of systems that show a logo, and no others', () => {
    const at = (ats: Seed['ats'], slug: string, more: Partial<Seed> = {}, job?: string) => boardPage({ ats, slug, ...more }, job);
    expect(at('greenhouse', 'oakline')).toBe('https://job-boards.greenhouse.io/oakline');
    expect(at('lever', 'oakline')).toBe('https://jobs.lever.co/oakline');
    expect(at('ashby', 'oakline')).toBe('https://jobs.ashbyhq.com/oakline');
    expect(at('bamboohr', 'oakline')).toBe('https://oakline.bamboohr.com/careers/company-info');
    expect(at('personio', 'oakline', { host: 'oakline.jobs.personio.com' })).toBe('https://oakline.jobs.personio.com/');
    expect(at('site', 'careers.oakline.example', {}, 'https://careers.oakline.example/job/1')).toBe('https://careers.oakline.example/job/1');
    expect(at('oracle', 'oakline', {}, 'javascript:alert(1)')).toBeNull();
    expect(at('workday', 'oakline/jobs')).toBeNull();
  });

  it('looks for a logo on one board per company with a job on the site', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'logos-'));
    mkdirSync(join(dir, 'boards'));
    const job = (board: string, company: string, more: object = {}) => ({ id: `${board}:1`, board, company, title: 'Cook', url: 'https://example.com/1', locations: ['Reno, NV'], description: '', firstSeen: '2026-12-20', lastSeen: '2026-12-26', postedAt: '2026-12-20', firstSeenIsNew: true, ...more });
    const save = (key: string, jobs: object[]) => writeFileSync(join(dir, 'boards', `${key.replace(':', '_')}.json`), JSON.stringify({ key, seed: { ats: key.split(':')[0], slug: key.split(':')[1] }, jobs }));
    save('ashby:oakline', [job('ashby:oakline', 'Oakline')]);
    save('greenhouse:oakline2', [job('greenhouse:oakline2', 'Oakline')]);
    save('lever:gone', [job('lever:gone', 'Gone Inc', { lastSeen: '2026-11-01' })]);
    save('jazzhr:elm', [job('jazzhr:elm', 'Elm'), job('jazzhr:elm', 'Elm')]);
    save('workday:birch', [job('workday:birch', 'Birch')]);
    const found = await boardOfCompany(new FileStore(dir), '2026-12-26');
    // Two jobs each; Oakline's are on two boards.
    expect([...found].map(([c, b]) => [c, b.board]).sort((a, b) => a[0]!.localeCompare(b[0]!))).toEqual([['Elm', 'jazzhr:elm'], ['Oakline', 'ashby:oakline']]);
  });

  it("finds the company's logo, never the job board's own", () => {
    const lever = '<img alt="Lever logo" src="/img/lever-logo.svg"><img alt="Palantir Technologies logo" src="https://cdn.example/p.png">';
    expect(logoUrl(lever, 'https://jobs.lever.co/palantir')).toBe('https://cdn.example/p.png');
    expect(logoUrl('<img src="https://cdn.example/a.jpg?1" alt="Astranis Logo">', 'https://job-boards.greenhouse.io/astranis')).toBe('https://cdn.example/a.jpg?1');
    expect(logoUrl('{"logoSquareImageUrl":"https://app.ashbyhq.com/api/images/x.png"}', 'https://jobs.ashbyhq.com/ramp', 'ashby')).toBe('https://app.ashbyhq.com/api/images/x.png');
    expect(logoUrl('<img alt="Team photo" src="https://cdn.example/t.jpg">', 'https://jobs.lever.co/x')).toBeNull();
    expect(logoUrl('<img alt="Acme logo" src="http://insecure.example/a.png">', 'https://jobs.lever.co/x')).toBeNull();
  });

  it('knows where each system keeps the logo', () => {
    const find = (ats: Seed['ats'], html: string, page: string) => logoUrl(html, page, ats);
    expect(find('bamboohr', '{"result":{"name":"Oakline","logoUrl":"https:\\/\\/images4.bamboohr.com\\/1\\/logos\\/cropped.jpg?v=45"}}', 'https://oakline.bamboohr.com/careers/company-info')).toBe('https://images4.bamboohr.com/1/logos/cropped.jpg?v=45');
    expect(find('paylocity', '<img src="/x/Chrome-Browser.png" alt="Google Chrome logo"><script>{"LogoUrl":"/Recruiting/Jobs/GetLogoFileById?logoFileStoreId=5&moduleId=2"}</script>', 'https://recruiting.paylocity.com/recruiting/jobs/All/1')).toBe('https://recruiting.paylocity.com/Recruiting/Jobs/GetLogoFileById?logoFileStoreId=5&moduleId=2');
    expect(find('hireology', '<img alt="Oakline" class="x" src="/api/branding-logo/7f8d"/>', 'https://careers.hireology.com/oakline')).toBe('https://careers.hireology.com/api/branding-logo/7f8d');
    expect(find('recruitee', '<img class="custom-css-style-navigation-logo-image" alt="Oakline" src="https://careers.recruiteecdn.com/a.png"/>', 'https://oakline.recruitee.com/')).toBe('https://careers.recruiteecdn.com/a.png');
    expect(find('teamtailor', '<img alt="a logo" src="https://images.teamtailor-cdn.com/user_picture/1.png"><img src="https://images.teamtailor-cdn.com/images/logotype-v3/2/original.png" />', 'https://oakline.teamtailor.com/')).toBe('https://images.teamtailor-cdn.com/images/logotype-v3/2/original.png');
    expect(find('personio', '<img src="https://assets.cdn.personio.de/logos/1/social/a.jpg" alt="Oakline" class="Header_logoImage__x"/>', 'https://oakline.jobs.personio.de/')).toBe('https://assets.cdn.personio.de/logos/1/social/a.jpg');
    expect(find('breezy', '<img src="https://breezy-gallery.b-cdn.net/1/Oakline Logo.PNG" alt="Oakline"/>', 'https://oakline.breezy.hr/')).toBe('https://breezy-gallery.b-cdn.net/1/Oakline%20Logo.PNG');
    expect(find('breezy', '<img src="/team.png" alt="Team"/><img src="https://breezy-gallery.b-cdn.net/1/van.png"/>', 'https://oakline.breezy.hr/')).toBeNull();
    expect(find('jazzhr', '<img alt="JazzHr logo" src="/img/jazz.png"/><img src="//s3.amazonaws.com/resumator/1/logos/a.jpg" alt="brand logo"/>', 'https://oakline.applytojob.com/apply')).toBe('https://s3.amazonaws.com/resumator/1/logos/a.jpg');
    expect(find('oracle', '<meta property="og:image" content="https://oakline.example/team-photo.png"/>', 'https://x.oraclecloud.com/')).toBeNull();
    expect(find('bamboohr', '{"logoUrl":null}', 'https://oakline.bamboohr.com/')).toBeNull();
    expect(find('paylocity', '{"LogoUrl":"/GetLogoFileById\\q"}', 'https://recruiting.paylocity.com/')).toBeNull(); // broken text
  });

  it("takes no social sign, award or customer's logo from an employer's own page", () => {
    const find = (html: string) => logoUrl(html, 'https://careers.oakline.example/job/1', 'site');
    const own = '<img class="nav" src="/img/oakline.png" alt="Oakline logo">';
    for (const other of [
      '<img src="/img/f.png" alt="Facebook logo">',
      '<img src="/img/a1.png" alt="Award logo" class="award-logo cm">',
      '<img src="/img/x/Best-Places-To-Work-2024.png" alt="logo">',
      '<img src="/img/b.png" alt="Logo" class="customer-logo">',
      '<img src="/img/TSR_Top_100.png" alt="logo">',
    ]) {
      expect(find(other), other).toBeNull();
      expect(find(other + own), other).toBe('https://careers.oakline.example/img/oakline.png');
    }
    // On a job system's page the label is the employer's name, whatever it is.
    expect(logoUrl('<img src="https://cdn.example/b.png" alt="Badge Homes logo">', 'https://jobs.lever.co/badge', 'lever')).toBe('https://cdn.example/b.png');
  });

  it('drops the saved pictures that are something else, once or for good', () => {
    const known = {
      SoFi: { file: 'a.webp', checked: '2026-12-20' },
      Twilio: { file: 'b.webp', checked: '2026-12-20' },
      Gusto: { file: 'c.webp', checked: '2026-12-20' },
      Toast: { file: 'd.webp', checked: '2026-12-29' },
    };
    expect(dropWrong(known)).toEqual(['a.webp', 'b.webp']);
    expect(known).toEqual({ Twilio: { file: null, checked: '2026-12-20' }, Gusto: known.Gusto, Toast: known.Toast });
  });

  it.runIf(spawnSync('convert', ['-version']).status === 0)('makes a logo small, and leaves out one that is only white', () => {
    const png = (...draw: string[]) => spawnSync('convert', ['-size', '300x300', 'xc:none', ...draw, 'png:-']).stdout;
    const small = shrink(png('-fill', 'navy', '-draw', 'circle 150,150 150,40'))!;
    expect(sniff(small)).toBe('webp');
    expect(small.length).toBeLessThan(3000);
    expect(shrink(png('-fill', 'white', '-draw', 'circle 150,150 150,40'))).toBeNull();
    expect(shrink(Buffer.from('not a picture'))).toBeNull();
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
